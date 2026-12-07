// The resident emitter: turns the models of vectors.mjs into the bytes under corpus/ and into
// corpus/manifest.json, and checks every vector against the reference codecs of wire.mjs.
//
//   node tools/emit.mjs            compare what the models give with what is committed; write nothing
//   node tools/emit.mjs --write    write the corpus and the manifest
//   node tools/emit.mjs --root D   work on the tree at D instead of this repository
//
// Node's standard library only. Exit 0 when the corpus is what the models and the text determine.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Float, canonical, digest, floatText, sha256Hex } from "./canonical.mjs";
import { document } from "./contract.mjs";
import { families } from "./vectors.mjs";
import * as wire from "./wire.mjs";

const args = process.argv.slice(2);
const write = args.includes("--write");
const rootAt = args.indexOf("--root");
const root = rootAt >= 0 ? resolve(args[rootAt + 1]) : resolve(dirname(fileURLToPath(import.meta.url)), "..");
const corpus = join(root, "corpus");

const SPECIFICATION_VERSION = "0.1.0";
const MANIFEST_FORMAT = 1;

const doc = wire.canonicalDocument(document);
const utf8 = (s) => Buffer.from(s, "utf8");
const same = (a, b) => Buffer.compare(a, b) === 0;
const failures = [];
const check = (id, ok, what) => {
  if (!ok) failures.push(`${id}: ${what}`);
};

/** The refusal a decode raises, or undefined when it reads the bytes. */
function refusalOf(run) {
  try {
    run();
    return undefined;
  } catch (e) {
    if (e instanceof wire.Refusal) return e;
    throw e;
  }
}

const refusedAs = (id, run, expected) => {
  const r = refusalOf(run);
  const got = r ? `${r.code} at ${JSON.stringify(r.path)}` : "no refusal";
  check(
    id,
    r && r.code === expected.code && JSON.stringify(r.path) === JSON.stringify(expected.path),
    `the reference decoder gives ${got}, the vector expects ${expected.code} at ${JSON.stringify(expected.path)}`,
  );
};

const documentText = (bytes) => utf8(canonical(wire.canonicalDocument(wire.plain(wire.read(bytes)))));
const built = new Map(); // id -> { bytes, vector }
const bytesOf = (id) => built.get(id)?.bytes;

/** The canonical probe document with the wire text of some members replaced: one fault, nothing else. */
const probeText = (change) => {
  const whole = wire.plain(wire.read(bytesOf("request/probe")));
  const members = { ...Object.fromEntries(Object.entries(whole).map(([k, v]) => [k, canonical(v)])), ...change };
  return "{" + Object.keys(members).sort().map((k) => `${JSON.stringify(k)}:${members[k]}`).join(",") + "}";
};

/** One vector's bytes and the manifest members that are its family's own. */
const builders = {
  contract(v) {
    if (v.kind === "hash") {
      const bytes = utf8(canonical(doc));
      check(v.id, same(documentText(bytes), bytes), "the canonical document does not re-read to itself");
      return { bytes, extra: { identity: digest(bytes) } };
    }
    const bytes = utf8(v.text);
    const target = bytesOf(v.canonical);
    check(v.id, target && same(documentText(bytes), target), `does not canonicalise to ${v.canonical}`);
    return { bytes, extra: { canonical: v.canonical, identity: digest(target) } };
  },

  request(v) {
    const method = wire.methodOf(doc, v.method);
    check(v.id, method?.serves.includes(v.schema), `${v.method} does not serve version ${v.schema}`);
    const [contract, id] = v.method.split(".");
    const extra = {
      method: v.method,
      schema: v.schema,
      http: {
        route: `${contract}/${id}`,
        headers: { "Content-Type": "application/json", "Fuaran-Rpc-Schema": String(v.schema) },
      },
    };
    const recode = (bytes) => wire.encodeArguments(doc, method, wire.decodeArguments(doc, method, bytes));
    if (v.kind === "round-trip") {
      const bytes = wire.encodeArguments(doc, method, v.value);
      check(v.id, same(recode(bytes), bytes), "does not decode and re-encode to itself");
      return { bytes, extra: { ...extra, value: v.value } };
    }
    const bytes = utf8(v.text ?? probeText(v.probe));
    if (v.kind === "accept") {
      const target = built.get(v.canonical);
      check(v.id, target?.vector.method === v.method, `${v.canonical} is not a vector of ${v.method}`);
      check(v.id, target && !same(bytes, target.bytes), "is already the canonical text");
      check(v.id, target && same(recode(bytes), target.bytes), `does not read as the value of ${v.canonical}`);
      return { bytes, extra: { ...extra, canonical: v.canonical, value: target?.vector.value } };
    }
    refusedAs(v.id, () => wire.decodeArguments(doc, method, bytes), v.expected);
    return { bytes, extra: { ...extra, expected: v.expected } };
  },

  reply(v) {
    const method = wire.methodOf(doc, v.method);
    check(v.id, method?.serves.includes(v.schema), `${v.method} does not serve version ${v.schema}`);
    const bytes = utf8(canonical(wire.encode(doc, method.result, v.value)));
    const back = wire.decode(doc, method.result, wire.read(bytes));
    check(v.id, same(utf8(canonical(wire.encode(doc, method.result, back))), bytes), "does not round-trip");
    return { bytes, extra: { method: v.method, schema: v.schema, value: v.value } };
  },

  error(v) {
    const recode = (bytes) => wire.encodeError(wire.decodeError(bytes));
    if (v.kind === "round-trip") {
      const bytes = wire.encodeError(v.value);
      check(v.id, same(recode(bytes), bytes), "does not decode and re-encode to itself");
      const status = v.callerOnly ? {} : { status: wire.defaultStatus(v.value) };
      return { bytes, extra: { ...status, value: v.value } };
    }
    const bytes = utf8(v.text);
    if (v.kind === "accept") {
      const target = built.get(v.canonical);
      check(v.id, target && !same(bytes, target.bytes), "is already the canonical text");
      check(v.id, target && same(recode(bytes), target.bytes), `does not read as the value of ${v.canonical}`);
      return { bytes, extra: { canonical: v.canonical, value: target?.vector.value } };
    }
    refusedAs(v.id, () => wire.decodeError(bytes), v.expected);
    return { bytes, extra: { expected: v.expected } };
  },

  negotiation(v) {
    for (const c of v.cases)
      if ("field" in c)
        check(v.id, wire.schemaOf(c.field) === c.version, `'${c.field}' does not state ${c.version ?? "no version"}`);
      else
        check(
          v.id,
          wire.negotiate(c.spoken, c.served) === c.chosen,
          `${JSON.stringify(c.spoken)} against ${JSON.stringify(c.served)} does not choose ${c.chosen ?? "none"}`,
        );
    return { bytes: utf8(canonical(v.cases)), extra: {} };
  },
};

/** Which role runs a vector: the side that writes it, the side that reads it, or both. */
function rolesOf(family, v) {
  if (v.roles) return v.roles;
  if (family === "request" && v.kind !== "round-trip") return ["server"];
  if (family === "error" && v.kind !== "round-trip") return ["caller"];
  return ["caller", "server"];
}

const entries = [];
for (const [family, vectors] of Object.entries(families)) {
  for (const v of vectors) {
    check(v.id, v.id.startsWith(family + "/") && /^[a-z]+\/[a-z0-9-]+$/.test(v.id), "an id is <family>/<name>");
    check(v.id, !built.has(v.id), "an id is used once");
    const { bytes, extra } = builders[family](v);
    built.set(v.id, { bytes, vector: v });
    entries.push({
      id: v.id,
      family,
      kind: v.kind,
      profile: "core",
      roles: rolesOf(family, v),
      clause: v.clause,
      file: `${v.id}.json`,
      sha256: sha256Hex(bytes),
      description: v.description,
      ...extra,
    });
  }
}

/** The manifest's own layout: indented, members in the order given, a float in its canonical text. */
function pretty(v, indent = "") {
  const inner = indent + "  ";
  if (v instanceof Float) return floatText(v.n);
  if (Array.isArray(v)) {
    if (v.every((x) => x instanceof Float || typeof x !== "object")) return `[${v.map((x) => pretty(x)).join(", ")}]`;
    return `[\n${v.map((x) => inner + pretty(x, inner)).join(",\n")}\n${indent}]`;
  }
  if (typeof v === "object") {
    const members = Object.entries(v).filter(([, x]) => x !== undefined);
    if (members.length === 0) return "{}";
    return `{\n${members.map(([k, x]) => `${inner}${JSON.stringify(k)}: ${pretty(x, inner)}`).join(",\n")}\n${indent}}`;
  }
  if (typeof v === "number" && !Number.isInteger(v)) throw new Error(`a float in a manifest is a Float: ${v}`);
  return JSON.stringify(v);
}

const manifest = {
  formatVersion: MANIFEST_FORMAT,
  specification: "Fuaran.RPC",
  specificationVersion: SPECIFICATION_VERSION,
  profiles: [{ name: "core", roles: ["caller", "server"] }],
  contract: {
    vector: "contract/catalogue",
    file: "contract/catalogue.json",
    identity: digest(bytesOf("contract/catalogue")),
  },
  vectors: entries,
};
built.set("manifest", { bytes: utf8(pretty(manifest) + "\n") });

let differing = 0;
for (const [id, { bytes }] of built) {
  const path = join(corpus, `${id}.json`);
  if (write) {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, bytes);
  } else if (!existsSync(path)) {
    differing++;
    console.error(`MISSING   corpus/${id}.json`);
  } else if (!same(readFileSync(path), bytes)) {
    differing++;
    console.error(`DIFFERS   corpus/${id}.json is not what its model and the text give`);
  }
}
for (const f of failures) console.error(`REFERENCE ${f}`);

if (failures.length || differing) {
  console.error(`emit: ${failures.length} reference failure(s), ${differing} file(s) not reproduced`);
  process.exit(1);
}
console.log(`emit: ${write ? "wrote" : "reproduced"} ${built.size} file(s) under corpus/`);
