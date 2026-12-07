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
import * as cbor from "./cbor.mjs";
import * as wire from "./wire.mjs";
import * as profiles from "./profiles.mjs";

const args = process.argv.slice(2);
const write = args.includes("--write");
const rootAt = args.indexOf("--root");
const root = rootAt >= 0 ? resolve(args[rootAt + 1]) : resolve(dirname(fileURLToPath(import.meta.url)), "..");
const corpus = join(root, "corpus");

const SPECIFICATION_VERSION = "0.4.0";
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
    const faultsOf = (bytes) => wire.contractFaults(wire.plain(wire.read(bytes)));
    if (v.kind === "reject") {
      // A refused document is refused for one rule of section 3.6, and for no other this reference checks.
      const bytes = utf8(canonical(wire.canonicalDocument(v.document)));
      const faults = faultsOf(bytes);
      check(v.id, faults.length === 1 && faults[0] === v.fault, `has the faults ${JSON.stringify(faults)}, not '${v.fault}' alone`);
      return { bytes, extra: {} };
    }
    if (v.kind === "hash") {
      const bytes = utf8(canonical(v.document ? wire.canonicalDocument(v.document) : doc));
      check(v.id, same(documentText(bytes), bytes), "the canonical document does not re-read to itself");
      check(v.id, faultsOf(bytes).length === 0, `is not well-formed: ${faultsOf(bytes).join(", ")}`);
      if (v.document)
        check(v.id, digest(bytes) !== digest(bytesOf("contract/catalogue")), "has the identity of contract/catalogue");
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
    const extra = { method: v.method, schema: v.schema };
    if (v.kind === "reject") {
      const bytes = utf8(v.text);
      check(v.id, method.result.$type !== "nothing", "a method that declares nothing has no reply to refuse");
      refusedAs(v.id, () => wire.decode(doc, method.result, wire.read(bytes)), v.expected);
      return { bytes, extra: { ...extra, expected: v.expected } };
    }
    if (method.result.$type === "nothing") {
      // Section 5.4: no reply document, so the file is empty and there is no value.
      check(v.id, v.value === undefined, "a method that declares nothing encodes no value");
      return { bytes: Buffer.alloc(0), extra };
    }
    const bytes = utf8(canonical(wire.encode(doc, method.result, v.value)));
    const back = wire.decode(doc, method.result, wire.read(bytes));
    check(v.id, same(utf8(canonical(wire.encode(doc, method.result, back))), bytes), "does not round-trip");
    return { bytes, extra: { ...extra, value: v.value } };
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
      else if ("line" in c)
        check(v.id, wire.schemaOfLine(c.line) === c.version, `${JSON.stringify(c.line)} does not state ${c.version ?? "no version"}`);
      else if ("serves" in c) {
        const { encoding, status } = wire.encodingOf(c);
        check(v.id, encoding === c.encoding && status === c.status, `${JSON.stringify(c)} is answered ${encoding ?? status}`);
      } else
        check(
          v.id,
          wire.negotiate(c.spoken, c.served) === c.chosen,
          `${JSON.stringify(c.spoken)} against ${JSON.stringify(c.served)} does not choose ${c.chosen ?? "none"}`,
        );
    return { bytes: utf8(canonical(v.cases)), extra: {} };
  },

  binary(v) {
    const method = wire.methodOf(doc, v.method);
    check(v.id, method?.serves.includes(v.schema), `${v.method} does not serve version ${v.schema}`);
    const ofArguments = v.document === "arguments";
    check(v.id, ofArguments || v.document === "result", "a binary vector is of the arguments or of the result");
    const type = ofArguments ? argumentsType(method) : method.result;
    const [contract, id] = v.method.split(".");
    const http = {
      route: `${contract}/${id}`,
      headers: { "Content-Type": "application/cbor", "Fuaran-Rpc-Schema": String(v.schema) },
    };
    const extra = { document: v.document, method: v.method, schema: v.schema, ...(ofArguments ? { http } : {}) };
    const textOf = (value) =>
      ofArguments ? wire.encodeArguments(doc, method, value) : utf8(canonical(wire.encode(doc, method.result, value)));
    const valueOf = (node) => (ofArguments ? wire.argumentsOf(doc, method, node) : wire.decode(doc, method.result, node));
    // The two directions of section 10.4: the text of a binary document, and the binary document of a text.
    const toText = (bytes) => textOf(valueOf(cbor.lower(doc, type, cbor.readItem(bytes))));
    const toBinary = (text) => cbor.writeItem(cbor.raise(doc, type, wire.read(text)));
    if (v.kind === "round-trip") {
      const json = textOf(v.value);
      const bytes = toBinary(json);
      // A reference that refuses its own writing is a reference failure, said as one.
      const back = refusalOf(() => toText(bytes));
      check(v.id, !back, `the reference reader refuses what the reference writer wrote (${back?.message})`);
      if (back) return { bytes, json, extra: { ...extra, value: v.value } };
      check(v.id, same(toText(bytes), json), "the binary document does not read as its paired text");
      check(v.id, same(toBinary(toText(bytes)), bytes), "does not decode and re-encode to itself");
      const hex = bytes.toString("hex");
      check(v.id, v.pin === undefined || v.pin === hex, `is ${hex}, and the vector pins ${v.pin}`);
      return { bytes, json, extra: { ...extra, value: v.value } };
    }
    const bytes =
      v.hex !== undefined
        ? Buffer.from(v.hex, "hex")
        : v.raw
          ? Buffer.concat(v.raw.map(part))
          : v.probe
            ? probeBinary(v.probe)
            : cbor.writeItem(v.item);
    refusedAs(v.id, () => toText(bytes), v.expected);
    return { bytes, extra: { ...extra, expected: v.expected } };
  },
};

/** A model as canonical text, to compare two models of one value. */
const sameModel = (a, b) => canonical(plainModel(a)) === canonical(plainModel(b));
const plainModel = (v) =>
  v instanceof Float || typeof v !== "object" || v === null
    ? v
    : Array.isArray(v)
      ? v.map(plainModel)
      : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, plainModel(x)]));

/** The round trip and the refusals shared by the three profiles' documents: `codec` writes and reads one. */
function documentVector(v, codec, extra) {
  if (v.kind === "round-trip") {
    const bytes = codec.write(v.value);
    const back = refusalOf(() => codec.read(bytes));
    check(v.id, !back, `the reference reader refuses what the reference writer wrote (${back?.message})`);
    if (!back) {
      check(v.id, same(codec.write(codec.read(bytes)), bytes), "does not decode and re-encode to itself");
    }
    return { bytes, extra: { ...extra, value: v.value } };
  }
  const bytes = utf8(v.text);
  refusedAs(v.id, () => codec.read(bytes), v.expected);
  return { bytes, extra: { ...extra, expected: v.expected } };
}

Object.assign(builders, {
  batch(v) {
    if (v.kind === "table") {
      for (const c of v.cases) {
        const [call] = profiles.readBatch(utf8(canonical({ calls: [c.call] })));
        const got = profiles.answerCall(doc, call);
        const want = "arguments" in c ? { arguments: c.arguments } : { error: c.error };
        check(v.id, sameModel(got, want), `${JSON.stringify(c.call)} is answered ${JSON.stringify(plainModel(got))}`);
      }
      return { bytes: utf8(canonical(v.cases)), extra: {} };
    }
    if (v.document === "batch")
      return documentVector(
        v,
        { write: (m) => profiles.encodeBatch(doc, m), read: (b) => profiles.decodeBatch(doc, b) },
        { document: v.document },
      );
    check(v.id, v.document === "replies", "a batch vector is of a batch or of a batch reply");
    return documentVector(
      v,
      { write: (m) => profiles.encodeReplies(doc, v.methods, m), read: (b) => profiles.decodeReplies(doc, v.methods, b) },
      { document: v.document, methods: v.methods },
    );
  },

  stream(v) {
    const method = wire.methodOf(doc, v.method);
    check(v.id, method?.serves.includes(v.schema), `${v.method} does not serve version ${v.schema}`);
    const shape = v.document === "watch" ? "job" : "stream";
    check(v.id, method?.shape === shape, `${v.method} is not of shape ${shape}`);
    const codec = v.document === "watch" ? profiles.watchOf(doc, method) : profiles.streamOf(doc, method);
    const frames = { write: (m) => codec.write(m), read: (b) => codec.read(b) };
    return documentVector(v, frames, { document: v.document, method: v.method, schema: v.schema });
  },

  job(v) {
    if (v.document === "handle")
      return documentVector(v, { write: profiles.encodeHandle, read: profiles.decodeHandle }, { document: v.document });
    const method = wire.methodOf(doc, v.method);
    check(v.id, method?.shape === "job" && method.serves.includes(v.schema), `${v.method} is no job served at ${v.schema}`);
    return documentVector(
      v,
      { write: (m) => profiles.encodeJob(doc, method, m), read: (b) => profiles.decodeJob(doc, method, b) },
      { document: v.document, method: v.method, schema: v.schema },
    );
  },
});

const argumentsType = (method) => ({ $type: "arguments", fields: method.arguments });

/** A part of a document that exists to be refused: `{ hex }` is bytes as they are, anything else an item. */
const part = (p) => (p?.hex !== undefined ? Buffer.from(p.hex, "hex") : cbor.writeItem(p));

/** The canonical probe document in the binary encoding with some members replaced: one fault, nothing else. */
function probeBinary(change) {
  const type = argumentsType(wire.methodOf(doc, "Catalogue.probe"));
  const whole = cbor.raise(doc, type, wire.read(bytesOf("request/probe")));
  const entries = [...whole].map(([k, item]) => [cbor.writeItem(k), part(k in change ? change[k] : item)]);
  entries.sort((a, b) => Buffer.compare(a[0], b[0]));
  return Buffer.concat([Buffer.from([0xa0 | entries.length]), ...entries.flat()]);
}

/** Which role runs a vector: the side that writes it, the side that reads it, or both. */
function rolesOf(family, v) {
  if (v.roles) return v.roles;
  if (family === "request" && v.kind !== "round-trip") return ["server"];
  if (["error", "reply"].includes(family) && v.kind !== "round-trip") return ["caller"];
  return ["caller", "server"];
}

// Section 10.2 against the examples of RFC 8949, Appendix A: bytes this repository did not compute.
const published = [
  [0n, "00"], [23n, "17"], [24n, "1818"], [100n, "1864"], [1000n, "1903e8"], [1000000n, "1a000f4240"],
  [1000000000000n, "1b000000e8d4a51000"], [18446744073709551615n, "1bffffffffffffffff"], [-1n, "20"],
  [-100n, "3863"], [-1000n, "3903e7"], [-18446744073709551616n, "3bffffffffffffffff"],
  [new cbor.Flt(0), "f90000"], [new cbor.Flt(1), "f93c00"], [new cbor.Flt(1.1), "fb3ff199999999999a"],
  [new cbor.Flt(1.5), "f93e00"], [new cbor.Flt(65504), "f97bff"], [new cbor.Flt(100000), "fa47c35000"],
  [new cbor.Flt(3.4028234663852886e38), "fa7f7fffff"], [new cbor.Flt(1e300), "fb7e37e43c8800759c"],
  [new cbor.Flt(5.960464477539063e-8), "f90001"], [new cbor.Flt(0.00006103515625), "f90400"],
  [new cbor.Flt(-4), "f9c400"], [new cbor.Flt(-4.1), "fbc010666666666666"], [new cbor.Flt(Infinity), "f97c00"],
  [new cbor.Flt(NaN), "f97e00"], [new cbor.Flt(-Infinity), "f9fc00"], [false, "f4"], [true, "f5"],
  ["", "60"], ["IETF", "6449455446"], ["ü", "62c3bc"], ["\u{10151}", "64f0908591"],
  [Buffer.from("01020304", "hex"), "4401020304"], [[1n, [2n, 3n], [4n, 5n]], "8301820203820405"],
  [new Map([["a", 1n], ["b", [2n, 3n]]]), "a26161016162820203"],
];
for (const [item, hex] of published) {
  const id = `RFC 8949 example ${hex}`;
  const written = cbor.writeItem(item);
  check(id, written.toString("hex") === hex, `is written ${written.toString("hex")}`);
  const refusal = refusalOf(() => cbor.readItem(Buffer.from(hex, "hex")));
  check(id, !refusal && same(cbor.writeItem(cbor.readItem(Buffer.from(hex, "hex"))), written), "does not read back to itself");
}

const PROFILE_OF = { binary: "binary", batch: "batching", stream: "streaming", job: "jobs" };
const entries = [];
for (const [family, vectors] of Object.entries(families)) {
  for (const v of vectors) {
    check(v.id, v.id.startsWith(family + "/") && /^[a-z]+\/[a-z0-9-]+$/.test(v.id), "an id is <family>/<name>");
    check(v.id, !built.has(v.id), "an id is used once");
    const { bytes, json, extra } = builders[family](v);
    // A binary document is a `.cbor` file; the canonical text it is paired with is the `.json` file beside it.
    const file = `${v.id}.${{ binary: "cbor", stream: "seq" }[family] ?? "json"}`;
    built.set(v.id, { bytes, vector: v, file });
    if (json) built.set(`${v.id} (text)`, { bytes: json, file: `${v.id}.json` });
    entries.push({
      id: v.id,
      family,
      kind: v.kind,
      profile: v.profile ?? PROFILE_OF[family] ?? "core",
      roles: rolesOf(family, v),
      clause: v.clause,
      file,
      sha256: sha256Hex(bytes),
      description: v.description,
      ...extra,
      ...(json ? { json: { file: `${v.id}.json`, sha256: sha256Hex(json) } } : {}),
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
  profiles: [
    { name: "core", roles: ["caller", "server"] },
    { name: "binary", roles: ["caller", "server"] },
    { name: "batching", roles: ["caller", "server"] },
    { name: "streaming", roles: ["caller", "server"] },
    { name: "jobs", roles: ["caller", "server"] },
  ],
  contract: {
    vector: "contract/catalogue",
    file: "contract/catalogue.json",
    identity: digest(bytesOf("contract/catalogue")),
  },
  vectors: entries,
};
built.set("manifest", { bytes: utf8(pretty(manifest) + "\n"), file: "manifest.json" });

let differing = 0;
for (const { bytes, file } of built.values()) {
  const path = join(corpus, file);
  if (write) {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, bytes);
  } else if (!existsSync(path)) {
    differing++;
    console.error(`MISSING   corpus/${file}`);
  } else if (!same(readFileSync(path), bytes)) {
    differing++;
    console.error(`DIFFERS   corpus/${file} is not what its model and the text give`);
  }
}
for (const f of failures) console.error(`REFERENCE ${f}`);

if (failures.length || differing) {
  console.error(`emit: ${failures.length} reference failure(s), ${differing} file(s) not reproduced`);
  process.exit(1);
}
console.log(`emit: ${write ? "wrote" : "reproduced"} ${built.size} file(s) under corpus/`);
