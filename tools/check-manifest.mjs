// The manifest check: does corpus/manifest.json still describe the tree it sits in, and does the text
// still cite it? It reads the manifest, the corpus and the specification and nothing else of this
// directory but the canonical writer, so it cannot inherit a mistake from the emitter or its models.
//
//   node tools/check-manifest.mjs [--root D]
//
// Node's standard library only. Exit 0 when every check holds; each failure is one line.

import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Float, canonical } from "./canonical.mjs";

const args = process.argv.slice(2);
const rootAt = args.indexOf("--root");
const root = rootAt >= 0 ? resolve(args[rootAt + 1]) : resolve(dirname(fileURLToPath(import.meta.url)), "..");
const corpus = join(root, "corpus");
const SPEC = "spec/fuaran-rpc.md";

const failures = [];
const fail = (what) => failures.push(what);
const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");
const KINDS = ["hash", "round-trip", "accept", "reject", "table"];
const MEMBERS = ["id", "family", "kind", "profile", "roles", "clause", "file", "sha256", "description"];

// --- the specification: its sections, its version, its codes -----------------------------------------

const spec = readFileSync(join(root, SPEC), "utf8");
const sections = new Map(); // "5.3" -> the text under that heading, up to the next heading
{
  let current;
  for (const line of spec.split("\n")) {
    const m = /^#{2,3} (?:Appendix )?([0-9]+(?:\.[0-9]+)?|[A-Z]) /.exec(line);
    if (m) {
      current = m[1];
      if (sections.has(current)) fail(`${SPEC}: section ${current} is headed twice`);
      sections.set(current, "");
    } else if (/^#{1,6} /.test(line)) current = undefined;
    else if (current !== undefined) sections.set(current, sections.get(current) + line + "\n");
  }
}
const specVersion = /^Specification version: `([^`]+)`/m.exec(spec)?.[1];
if (!specVersion) fail(`${SPEC}: states no "Specification version"`);
const codes = [...(sections.get("A") ?? "").matchAll(/^\| `([A-Za-z]+)` \|/gm)].map((m) => m[1]);
if (codes.length === 0) fail(`${SPEC}: Appendix A lists no code`);

// --- the manifest ------------------------------------------------------------------------------------

const manifest = JSON.parse(readFileSync(join(corpus, "manifest.json"), "utf8"));
if (manifest.formatVersion !== 1) fail(`manifest: formatVersion is ${manifest.formatVersion}, this check reads 1`);
if (manifest.specificationVersion !== specVersion)
  fail(`manifest: specificationVersion ${manifest.specificationVersion} is not the text's ${specVersion}`);
const profiles = new Map((manifest.profiles ?? []).map((p) => [p.name, p.roles]));
for (const name of profiles.keys())
  if (!(sections.get("8.2") ?? "").includes("`" + name + "`") && !(sections.get("8.3") ?? "").includes("`" + name + "`"))
    fail(`manifest: profile '${name}' is named by neither section 8.2 nor 8.3`);

const vectors = manifest.vectors ?? [];
const byId = new Map();
for (const v of vectors) {
  if (byId.has(v.id)) fail(`${v.id}: enumerated twice`);
  byId.set(v.id, v);
}
const families = new Set(vectors.map((v) => v.family));

/** A document in the canonical text of section 2, by the general rule alone: no type is consulted. */
const generic = (v) =>
  typeof v === "number"
    ? Number.isInteger(v) && Math.abs(v) <= 2147483647
      ? v
      : new Float(v)
    : Array.isArray(v)
      ? v.map(generic)
      : v !== null && typeof v === "object"
        ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, generic(x)]))
        : v;

for (const v of vectors) {
  const at = v.id ?? "(a vector without an id)";
  for (const m of MEMBERS) if (v[m] === undefined) fail(`${at}: has no '${m}'`);
  // A binary document is a `.cbor` file, and a round-trip one is paired with the text beside it; a stream is a
  // `.seq` file of frames; every other vector is a `.json` file (section 8.4).
  const binary = v.family === "binary";
  const frames = v.family === "stream";
  const extension = binary ? "cbor" : frames ? "seq" : "json";
  if (v.file !== `${v.id}.${extension}`) fail(`${at}: its file is not <id>.${extension}`);
  const paired = binary && v.kind === "round-trip";
  if (paired !== (v.json !== undefined)) fail(`${at}: a binary round-trip vector, and no other, carries 'json'`);
  if (v.json && v.json.file !== `${v.id}.json`) fail(`${at}: its paired text is not <id>.json`);
  const documents = { binary: ["arguments", "result"], batch: ["batch", "replies"], stream: ["stream", "watch"], job: ["job", "handle"] };
  if (documents[v.family] && !(v.kind === "table" ? v.document === undefined : documents[v.family].includes(v.document)))
    fail(`${at}: its 'document' is not one of ${documents[v.family].join(", ")}`);
  if ((v.document === "replies") !== (Array.isArray(v.methods) && v.methods.length > 0))
    fail(`${at}: a batch reply vector, and no other, names the 'methods' it answers`);
  if (v.family !== String(v.id).split("/")[0]) fail(`${at}: its family is not the first part of its id`);
  if (!KINDS.includes(v.kind)) fail(`${at}: '${v.kind}' is no kind of section 8.6`);
  const roles = profiles.get(v.profile);
  if (!roles) fail(`${at}: profile '${v.profile}' is not one the manifest declares`);
  else if (!Array.isArray(v.roles) || v.roles.length === 0 || !v.roles.every((r) => roles.includes(r)))
    fail(`${at}: its roles are not roles of profile '${v.profile}'`);

  // The text cites it, in the clause it names.
  const section = sections.get(String(v.clause));
  if (section === undefined) fail(`${at}: clause ${v.clause} is no section of ${SPEC}`);
  else if (!section.includes("`" + v.id + "`")) fail(`${at}: section ${v.clause} of ${SPEC} does not cite it`);

  // Each file is there and is the bytes the manifest describes. A text file holds no carriage return, and
  // the text of a hash, round-trip or table vector is canonical; a binary file is bytes and nothing is asked
  // of them here but their digest.
  const texts = binary ? (v.json ? [v.json] : []) : [{ file: v.file, sha256: v.sha256 }];
  const files = binary ? [{ file: v.file, sha256: v.sha256 }, ...texts] : texts;
  let bytes;
  for (const f of files) {
    const path = join(corpus, String(f.file));
    if (!existsSync(path)) {
      fail(`${at}: corpus/${f.file} is missing`);
      continue;
    }
    const read = readFileSync(path);
    if (f.file === v.file) bytes = read;
    if (sha256(read) !== f.sha256) fail(`${at}: corpus/${f.file} does not have the digest the manifest records`);
    if (!texts.includes(f)) continue;
    if (read.includes(0x0d)) fail(`${at}: corpus/${f.file} holds a carriage return, which a checkout may rewrite`);
    // The reply of a method that declares nothing is no document: an empty file with no value (section 8.4).
    const noDocument = v.family === "reply" && v.kind === "round-trip" && v.value === undefined;
    if (noDocument && read.length !== 0) fail(`${at}: a reply with no value is not an empty file`);
    if (["hash", "round-trip", "table"].includes(v.kind) && !noDocument) {
      // A stream is frames: 1E, a canonical text, 0A (section 12.3). Every other text is one canonical text.
      const parts = frames ? read.toString("utf8").split("\u001e") : [read.toString("utf8")];
      if (frames && (parts.shift() !== "" || !parts.every((p) => p.endsWith("\n"))))
        fail(`${at}: corpus/${f.file} is not a sequence of frames`);
      for (const part of frames ? parts.map((p) => p.slice(0, -1)) : parts) {
        let text;
        try {
          text = canonical(generic(JSON.parse(part)));
        } catch (e) {
          fail(`${at}: corpus/${f.file} is not a JSON document (${e.message})`);
        }
        if (text !== undefined && text !== part) fail(`${at}: corpus/${f.file} is not canonical text`);
      }
    }
  }
  if (bytes === undefined) continue;

  if (v.kind === "accept") {
    const target = byId.get(v.canonical);
    if (!target || target.family !== v.family || !["hash", "round-trip"].includes(target.kind))
      fail(`${at}: 'canonical' does not name a hash or round-trip vector of its family`);
  }
  if (v.kind === "round-trip" && v.value === undefined && v.family !== "reply")
    fail(`${at}: a round-trip vector states its 'value'`);
  // A contract is refused whole and the refusal does not cross the wire: it has no code or path (section 3.6).
  if (v.kind === "reject" && v.family === "contract") {
    if (v.expected !== undefined) fail(`${at}: a refused contract carries no 'expected'`);
  } else if (v.kind === "reject") {
    const e = v.expected ?? {};
    if (!codes.includes(e.code)) fail(`${at}: expects '${e.code}', which is no code of Appendix A`);
    if (!Array.isArray(e.path) || !e.path.every((p) => typeof p === "string" || (Number.isInteger(p) && p >= 0)))
      fail(`${at}: its expected path is not member names and indices`);
  }
  if (v.identity !== undefined && v.kind === "hash" && v.identity !== "sha256:" + sha256(bytes))
    fail(`${at}: its identity is not the digest of its bytes`);
}

// The contract block names the hash vector, and its identity is that file's digest.
{
  const c = manifest.contract ?? {};
  const v = byId.get(c.vector);
  if (!v || v.kind !== "hash" || v.file !== c.file) fail("manifest: 'contract' does not name a hash vector and its file");
  else if (c.identity !== "sha256:" + v.sha256) fail("manifest: the contract's identity is not the digest of its file");
  for (const a of vectors.filter((x) => x.family === "contract" && x.kind === "accept"))
    if (a.identity !== byId.get(a.canonical)?.identity) fail(`${a.id}: does not carry the identity of ${a.canonical}`);
}

// Every file under corpus/ is enumerated: a fixture the manifest forgot is one no host ever runs.
const enumerated = new Set(vectors.flatMap((v) => [v.file, v.json?.file]));
// The one file under corpus/ that is not a vector: it tells a checkout that a `.cbor` file is not text.
enumerated.add(".gitattributes");
{
  const attributes = existsSync(join(corpus, ".gitattributes")) ? readFileSync(join(corpus, ".gitattributes"), "utf8") : "";
  for (const ext of ["cbor", "seq"])
    if (!new RegExp(`^\\*\\.${ext}\\s+(-text|binary)\\s*$`, "m").test(attributes))
      fail(`corpus/.gitattributes: does not mark *.${ext} as not text, so a checkout may rewrite a line ending in one`);
}
const walk = (dir, prefix) => {
  for (const name of readdirSync(dir)) {
    const rel = prefix ? `${prefix}/${name}` : name;
    if (statSync(join(dir, name)).isDirectory()) walk(join(dir, name), rel);
    else if (rel !== "manifest.json" && !enumerated.has(rel)) fail(`corpus/${rel}: is in the tree and not in the manifest`);
  }
};
walk(corpus, "");

// Every vector the text names exists: a citation of a fixture that is gone is a clause nothing holds.
for (const m of spec.matchAll(/`([a-z]+\/[a-z0-9-]+)`/g))
  if (families.has(m[1].split("/")[0]) && !byId.has(m[1])) fail(`${SPEC}: cites \`${m[1]}\`, which the manifest does not list`);

for (const f of failures) console.error(`MANIFEST  ${f}`);
if (failures.length) {
  console.error(`check-manifest: ${failures.length} failure(s)`);
  process.exit(1);
}
console.log(`check-manifest: ${vectors.length} vector(s) enumerated, present, digested and cited`);
