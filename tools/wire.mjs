// The reference reader and codecs of the specification (spec/fuaran-rpc.md): the strict reader of
// section 2.6, the value encodings of section 4, the arguments document of section 5.3, the error
// envelope of section 6 and the negotiation rule of section 7. Node's standard library only.
//
// These exist so that the corpus is checked against the TEXT: the emitter encodes every vector's value
// through here and decodes every vector's bytes through here, so a vector the text does not determine
// fails the gate. They are a reference for reading the specification, not a host.

import { Float, canonical, floatText, byUtf8, ordinal } from "./canonical.mjs";

/** A refusal of section 4.13: a code of Appendix A, at a path, with what was expected. */
export class Refusal extends Error {
  constructor(code, path, expected, message) {
    super(`${code} at ${JSON.stringify(path)}: ${message}`);
    this.code = code;
    this.path = path;
    this.expected = expected;
    this.detail = message;
  }
}

const refuse = (code, path, expected, message) => {
  throw new Refusal(code, path, expected, message);
};

/** Section 2.6: arrays and objects nest at most this deep. */
export const MAX_DEPTH = 512;

/** A number as read: an `int` (a 32-bit integer token) or a `float` (any other number token). */
export class Num {
  constructor(kind, value) {
    this.kind = kind;
    this.value = value;
  }
}

/**
 * Section 2.6, the strict reader. Bytes in; strings, booleans, `Num`s, arrays and `Map`s out. Lenient on
 * spelling (white space, member order, either escape form) and strict on structure (`null`, a repeated
 * member, a number no host can carry). Every refusal but the depth bound is `InvalidJson` at the root.
 */
export function read(bytes) {
  let i = 0;
  const invalid = (what) => refuse("InvalidJson", [], "a JSON text", `${what} at position ${i}`);
  let s;
  try {
    s = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    invalid("bytes that are not UTF-8");
  }
  const path = [];
  const ws = () => {
    while (i < s.length && (s[i] === " " || s[i] === "\t" || s[i] === "\n" || s[i] === "\r")) i++;
  };
  const deeper = (depth) => {
    if (depth > MAX_DEPTH)
      refuse("LimitExceeded", [...path], `nesting within ${MAX_DEPTH}`, "the depth bound");
  };

  function string() {
    i++; // the opening quote
    let out = "";
    for (;;) {
      if (i >= s.length) invalid("an unterminated string");
      const c = s.charCodeAt(i);
      if (c === 0x22) {
        i++;
        return out;
      }
      if (c < 0x20) invalid("an unescaped control character in a string");
      if (c !== 0x5c) {
        out += s[i++];
        continue;
      }
      const e = s[i + 1];
      const short = { '"': '"', "\\": "\\", "/": "/", b: "\b", f: "\f", n: "\n", r: "\r", t: "\t" }[e];
      if (short !== undefined) {
        out += short;
        i += 2;
        continue;
      }
      if (e !== "u" || !/^[0-9a-fA-F]{4}$/.test(s.slice(i + 2, i + 6))) invalid("a malformed escape");
      let unit = parseInt(s.slice(i + 2, i + 6), 16);
      i += 6;
      if (unit >= 0xd800 && unit <= 0xdbff) {
        const next = /^\\u([dD][c-fC-F][0-9a-fA-F]{2})/.exec(s.slice(i, i + 6));
        if (next) {
          out += String.fromCharCode(unit, parseInt(next[1], 16));
          i += 6;
          continue;
        }
        unit = 0xfffd; // an unpaired surrogate reads as U+FFFD
      } else if (unit >= 0xdc00 && unit <= 0xdfff) unit = 0xfffd;
      out += String.fromCharCode(unit);
    }
  }

  function number() {
    const token = /-?(?:0|[1-9][0-9]*)(\.[0-9]+)?([eE][+-]?[0-9]+)?/y;
    token.lastIndex = i;
    const m = token.exec(s);
    if (!m) invalid("a malformed number");
    const text = m[0];
    i += text.length;
    const v = Number(text);
    if (m[1] !== undefined || m[2] !== undefined) {
      if (!Number.isFinite(v)) invalid("a number outside the finite double range");
      return new Num("float", v);
    }
    const digits = text[0] === "-" ? text.length - 1 : text.length;
    if (digits <= 10 && v >= -2147483648 && v <= 2147483647) return new Num("int", v === 0 ? 0 : v);
    // Past the 32-bit range an integer token is a float: any up to 2^53, and beyond it only the token
    // that is the canonical text of the double it names (section 2.5).
    const magnitude = text[0] === "-" ? text.slice(1) : text;
    const exact = digits < 16 || (digits === 16 && magnitude <= "9007199254740992");
    if (exact || (Number.isFinite(v) && floatText(v) === text)) return new Num("float", v);
    invalid("an integer token past 2^53 that is not the canonical text of a float");
  }

  function value(depth) {
    ws();
    const c = s[i];
    if (c === '"') return string();
    if (c === "{") {
      deeper(depth + 1);
      i++;
      const members = new Map();
      ws();
      if (s[i] === "}") {
        i++;
        return members;
      }
      for (;;) {
        ws();
        if (s[i] !== '"') invalid("a member without a name");
        const name = string();
        if (members.has(name)) invalid(`a repeated member '${name}'`);
        ws();
        if (s[i] !== ":") invalid("a member without a value");
        i++;
        path.push(name);
        members.set(name, value(depth + 1));
        path.pop();
        ws();
        if (s[i] === ",") {
          i++;
          continue;
        }
        if (s[i] === "}") {
          i++;
          return members;
        }
        invalid("an unterminated object");
      }
    }
    if (c === "[") {
      deeper(depth + 1);
      i++;
      const items = [];
      ws();
      if (s[i] === "]") {
        i++;
        return items;
      }
      for (;;) {
        path.push(items.length);
        items.push(value(depth + 1));
        path.pop();
        ws();
        if (s[i] === ",") {
          i++;
          continue;
        }
        if (s[i] === "]") {
          i++;
          return items;
        }
        invalid("an unterminated array");
      }
    }
    if (c === "-" || (c >= "0" && c <= "9")) return number();
    if (s.startsWith("true", i)) {
      i += 4;
      return true;
    }
    if (s.startsWith("false", i)) {
      i += 5;
      return false;
    }
    if (s.startsWith("null", i)) invalid("null, which is a value of no type");
    invalid(i >= s.length ? "an unexpected end" : "an unexpected character");
  }

  const root = value(0);
  ws();
  if (i < s.length) invalid("characters after the value");
  return root;
}

// ---------------------------------------------------------------------------------------------------
// Section 4: values. A MODEL value is what a manifest's `value` member holds (section 8.5): a string, an
// integer, a `Float` (or one of three strings), a boolean, an enumeration case, an int64, a decimal, a
// time of day or a duration as its canonical text, bytes as lower-case hex, a record as an object, a
// union as {case, fields}, a list or a tuple as an array, a set as an array in any order, a map as an
// object, a keyed map as an array of pairs in any order.

export const kindOf = (n) =>
  typeof n === "string"
    ? "string"
    : typeof n === "boolean"
      ? "bool"
      : n instanceof Num
        ? n.kind
        : Array.isArray(n)
          ? "array"
          : "object";

export const want = (n, kind, path) => {
  if (kindOf(n) !== kind) refuse("WrongKind", path, kind, `expected ${kind}, got ${kindOf(n)}`);
};

const NON_FINITE = ["NaN", "Infinity", "-Infinity"];
const INT64 = /^(?:0|-?[1-9][0-9]*)$/;
const DECIMAL = /^-?(?:0|[1-9][0-9]*)(?:\.[0-9]*[1-9])?$/;
const BASE64 = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;
const TIME_OF_DAY = /^([01][0-9]|2[0-3]):([0-5][0-9]):([0-5][0-9])(?:\.([0-9]{0,6}[1-9]))?$/;
const DURATION = /^(-?)(0|[1-9][0-9]*)(?:\.([0-9]{0,6}[1-9]))?s$/;
const TICKS_PER_SECOND = 10000000n;
const INT64_MIN = -(2n ** 63n);
const INT64_MAX = 2n ** 63n - 1n;

const durationTicks = (m) => {
  const abs = BigInt(m[2]) * TICKS_PER_SECOND + BigInt((m[3] ?? "").padEnd(7, "0"));
  return m[1] ? -abs : abs;
};

/**
 * Whether a text is the one spelling of a scalar the wire carries in a string (section 4.6). For bytes
 * the text is base64; for the other four the text is the value, in a model as on the wire.
 */
function isCanonical(type, text) {
  switch (type) {
    case "int64":
      return INT64.test(text) && BigInt(text) >= INT64_MIN && BigInt(text) <= INT64_MAX;
    case "decimal":
      return DECIMAL.test(text) && text !== "-0";
    case "bytes":
      // The second test refuses unused bits that are not zero.
      return BASE64.test(text) && Buffer.from(text, "base64").toString("base64") === text;
    case "timeOfDay":
      return TIME_OF_DAY.test(text);
    case "duration": {
      const m = DURATION.exec(text);
      if (!m) return false;
      const t = durationTicks(m);
      return !(m[1] && t === 0n) && t >= INT64_MIN && t <= INT64_MAX;
    }
  }
}

/** The wire text of a string-borne scalar, from its model value: bytes are hex in a model. */
function scalarText(type, v) {
  if (typeof v !== "string") throw new Error(`not a ${type}: ${v}`);
  if (type === "bytes") {
    if (!/^(?:[0-9a-f]{2})*$/.test(v)) throw new Error(`not lower-case hex: ${v}`);
    return Buffer.from(v, "hex").toString("base64");
  }
  if (!isCanonical(type, v)) throw new Error(`not a canonical ${type}: ${v}`);
  return v;
}

/** A string-borne scalar's model value from its wire text; `OutOfRange` when the text is not canonical. */
function scalarOf(type, text, path) {
  if (!isCanonical(type, text)) refuse("OutOfRange", path, `a canonical '${type}' string`, `'${text}'`);
  return type === "bytes" ? Buffer.from(text, "base64").toString("hex") : text;
}

const declared = (doc, collection, name) => {
  const found = doc[collection].find((x) => x.name === name);
  if (!found) throw new Error(`the document declares no ${collection} entry '${name}'`);
  return found;
};

/** A declared default's model value (section 3.4): the scalar literal forms. */
function literal(v) {
  switch (v.$type) {
    case "str":
    case "int":
    case "bool":
      return v.value;
    case "float":
      return typeof v.value === "number" ? new Float(v.value) : v.value;
    case "enum":
      return v.case;
    default:
      throw new Error(`a literal of '${v.$type}' is outside this reference`);
  }
}

/** The canonical-ready JSON of a model value at a type. Throws on a model that is no value of it. */
export function encode(doc, type, v) {
  const bad = () => {
    throw new Error(`not a value of ${JSON.stringify(type)}: ${JSON.stringify(v)}`);
  };
  switch (type.$type) {
    case "str":
      return typeof v === "string" ? v : bad();
    case "int":
      return Number.isInteger(v) && v >= -2147483648 && v <= 2147483647 ? v : bad();
    case "float":
      return v instanceof Float || NON_FINITE.includes(v) ? v : bad();
    case "bool":
      return typeof v === "boolean" ? v : bad();
    case "enum":
      return declared(doc, "enums", type.name).cases.includes(v) ? v : bad();
    case "int64":
    case "decimal":
    case "bytes":
    case "timeOfDay":
    case "duration":
      return scalarText(type.$type, v);
    case "record":
      return encodeMembers(doc, declared(doc, "records", type.name).fields, v);
    case "union": {
      const c = declared(doc, "unions", type.name).cases.find((x) => x.tag === v.case);
      if (!c) bad();
      return { $type: v.case, ...encodeMembers(doc, c.fields, v.fields ?? {}) };
    }
    case "list":
      return v.map((x) => encode(doc, type.of, x));
    case "tuple":
      if (v.length !== type.of.length) bad();
      return v.map((x, i) => encode(doc, type.of[i], x));
    case "map":
      return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, encode(doc, type.values, x)]));
    case "set":
      return ordered(v.map((x) => encode(doc, type.of, x)).map((j) => [j, j]));
    case "keyedMap":
      return ordered(
        v.map(([k, x]) => {
          const key = encode(doc, type.keys, k);
          return [key, [key, encode(doc, type.values, x)]];
        }),
      );
    default:
      throw new Error(`type '${type.$type}' is outside this reference`);
  }
}

/** Section 4.10: items ascending by the code points of their keys' canonical texts; a repeat refused. */
function ordered(keyed) {
  const sorted = keyed.map(([k, item]) => [canonical(k), item]).sort((a, b) => byUtf8(a[0], b[0]));
  for (let i = 1; i < sorted.length; i++)
    if (sorted[i][0] === sorted[i - 1][0]) throw new Error(`a repeated element or key ${sorted[i][0]}`);
  return sorted.map(([, item]) => item);
}

/** The members of a record, a union case or an arguments document (sections 4.7 and 5.3). */
function encodeMembers(doc, fields, v) {
  const out = {};
  for (const name of Object.keys(v))
    if (!fields.some((f) => f.name === name)) throw new Error(`an undeclared member '${name}'`);
  for (const f of fields) {
    const present = Object.hasOwn(v, f.name);
    switch (f.optionality.$type) {
      case "required":
        if (!present) throw new Error(`a missing member '${f.name}'`);
        out[f.name] = encode(doc, f.type, v[f.name]);
        break;
      case "optional":
        if (present) out[f.name] = encode(doc, f.type, v[f.name]);
        break;
      case "omitDefault": {
        if (!present) throw new Error(`a model writes '${f.name}' even at its default`);
        const j = encode(doc, f.type, v[f.name]);
        const atDefault = canonical(j) === canonical(encode(doc, f.type, literal(f.optionality.default)));
        if (!atDefault) out[f.name] = j;
        break;
      }
    }
  }
  return out;
}

/** A model value from what the strict reader read, at a type; a `Refusal` when it is no value of it. */
export function decode(doc, type, n, path = []) {
  switch (type.$type) {
    case "str":
      want(n, "string", path);
      return n;
    case "int":
      want(n, "int", path);
      return n.value;
    case "float":
      if (n instanceof Num) return new Float(n.value);
      if (NON_FINITE.includes(n)) return n;
      return refuse("WrongKind", path, "number", `expected number, got ${kindOf(n)}`);
    case "bool":
      want(n, "bool", path);
      return n;
    case "enum": {
      want(n, "string", path);
      const cases = declared(doc, "enums", type.name).cases;
      if (!cases.includes(n)) refuse("UnknownTag", path, `one of ${cases.join(", ")}`, `'${n}'`);
      return n;
    }
    case "int64":
    case "decimal":
    case "bytes":
    case "timeOfDay":
    case "duration":
      want(n, "string", path);
      return scalarOf(type.$type, n, path);
    case "record":
      want(n, "object", path);
      return decodeMembers(doc, declared(doc, "records", type.name).fields, n, path, []);
    case "union": {
      want(n, "object", path);
      const at = [...path, "$type"];
      const tag = n.get("$type");
      if (tag === undefined) refuse("MissingField", at, "a member '$type'", "missing member: $type");
      want(tag, "string", at);
      const cases = declared(doc, "unions", type.name).cases;
      const c = cases.find((x) => x.tag === tag);
      if (!c) refuse("UnknownTag", at, `one of ${cases.map((x) => x.tag).join(", ")}`, `'${tag}'`);
      return { case: tag, fields: decodeMembers(doc, c.fields, n, path, ["$type"]) };
    }
    case "list":
      want(n, "array", path);
      return n.map((x, i) => decode(doc, type.of, x, [...path, i]));
    case "tuple":
      want(n, "array", path);
      if (n.length !== type.of.length)
        refuse("OutOfRange", path, `an array of ${type.of.length} items`, `an array of ${n.length} items`);
      return n.map((x, i) => decode(doc, type.of[i], x, [...path, i]));
    case "map":
      want(n, "object", path);
      return Object.fromEntries([...n].map(([k, x]) => [k, decode(doc, type.values, x, [...path, k])]));
    case "set": {
      want(n, "array", path);
      const items = n.map((x, i) => decode(doc, type.of, x, [...path, i]));
      ascending(items.map((x, i) => [canonical(encode(doc, type.of, x)), [...path, i]]));
      return items;
    }
    case "keyedMap": {
      want(n, "array", path);
      const pairs = n.map((entry, i) => {
        want(entry, "array", [...path, i]);
        if (entry.length !== 2)
          refuse("OutOfRange", [...path, i], "a [key, value] array of 2 items", `an array of ${entry.length} items`);
        return [
          decode(doc, type.keys, entry[0], [...path, i, 0]),
          decode(doc, type.values, entry[1], [...path, i, 1]),
        ];
      });
      ascending(pairs.map(([k], i) => [canonical(encode(doc, type.keys, k)), [...path, i, 0]]));
      return pairs;
    }
    default:
      throw new Error(`type '${type.$type}' is outside this reference`);
  }
}

/** Section 4.10: each canonical text strictly above the one before it, else `OutOfRange` at the later. */
function ascending(texts) {
  for (let i = 1; i < texts.length; i++) {
    const c = byUtf8(texts[i - 1][0], texts[i][0]);
    if (c === 0) refuse("OutOfRange", texts[i][1], "a distinct element", `a repeat of ${texts[i][0]}`);
    if (c > 0) refuse("OutOfRange", texts[i][1], `an element ordered after ${texts[i - 1][0]}`, texts[i][0]);
  }
}

function decodeMembers(doc, fields, n, path, also) {
  for (const name of n.keys())
    if (!also.includes(name) && !fields.some((f) => f.name === name))
      refuse("UndeclaredMember", [...path, name], "a declared member", `undeclared member: '${name}'`);
  const out = {};
  for (const f of fields) {
    const at = [...path, f.name];
    const present = n.has(f.name);
    if (present) out[f.name] = decode(doc, f.type, n.get(f.name), at);
    else if (f.optionality.$type === "required")
      refuse("MissingField", at, `a member '${f.name}'`, `missing member: ${f.name}`);
    else if (f.optionality.$type === "omitDefault") out[f.name] = literal(f.optionality.default);
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------
// Sections 3.9 and 5.3: a method, and its arguments document.

/** The contract and the method a method name `<contract>.<method>` names, or undefined. */
export function methodOf(doc, name) {
  const [contract, id] = name.split(".");
  return doc.contracts.find((c) => c.name === contract)?.methods.find((m) => m.id === id);
}

const inside = (constraint, v) => {
  switch (constraint.$type) {
    case "intBetween":
      return constraint.min <= v && v <= constraint.max;
    case "floatBetween":
      return v instanceof Float && constraint.min <= v.n && v.n <= constraint.max;
    case "lengthBetween":
      return constraint.min <= v.length && v.length <= constraint.max; // UTF-16 code units
  }
};

/** The canonical bytes of a method's arguments document, from a model keyed by argument name. */
export const encodeArguments = (doc, method, v) => Buffer.from(canonical(argumentsValue(doc, method, v)), "utf8");

/** A method's arguments document as a JSON value, to stand alone or inside a batch (section 11.2). */
export function argumentsValue(doc, method, v) {
  for (const a of method.arguments)
    if (a.constraint && Object.hasOwn(v, a.name) && !inside(a.constraint, v[a.name]))
      throw new Error(`argument '${a.name}' is outside its constraint`);
  return encodeMembers(doc, method.arguments, v);
}

/** The model of an arguments document from its bytes, or a `Refusal` at a path inside it. */
export function decodeArguments(doc, method, bytes) {
  return argumentsOf(doc, method, read(bytes));
}

/** The same, from what a reader read: the strict reader above, or the binary encoding's (cbor.mjs). */
export function argumentsOf(doc, method, n) {
  want(n, "object", []);
  const v = decodeMembers(doc, method.arguments, n, [], []);
  for (const a of method.arguments)
    if (a.constraint && Object.hasOwn(v, a.name) && !inside(a.constraint, v[a.name]))
      refuse("OutOfRange", [a.name], `a value inside ${JSON.stringify(a.constraint)}`, "outside the constraint");
  return v;
}

// ---------------------------------------------------------------------------------------------------
// Section 6: the error envelope. Its model is a union in the notation above: {case, fields}.

export const DECODE_CODES = [
  "InvalidJson",
  "MissingField",
  "WrongKind",
  "UnknownTag",
  "OutOfRange",
  "UndeclaredMember",
  "LimitExceeded",
  "NotAdmitted",
  "SchemaFault",
];
export const REASONS = ["unknownMethod", "policy", "approval"];
export const CATEGORIES = ["user", "validation", "auth", "notFound", "rateLimit", "system"];
export const SUBJECTS = ["arguments", "reply"];
export const CASES = ["refused", "decode", "rejected", "transport", "versionUnsupported", "cancelled", "declined"];

const positive = (n) => Number.isInteger(n) && n >= 1 && n <= 2147483647;
const ascendingVersions = (xs) => xs.length > 0 && xs.every((x, i) => positive(x) && (i === 0 || xs[i - 1] < x));

/** The canonical bytes of an error envelope. Throws on a model that is no envelope. */
export const encodeError = (model) => Buffer.from(canonical(errorValue(model)), "utf8");

/** An error envelope as a JSON value, to stand alone or inside another document. Throws on no envelope. */
export function errorValue({ case: tag, fields: f = {} }) {
  const must = (ok, what) => {
    if (!ok) throw new Error(`not an envelope: ${what}`);
  };
  const text = (name) => must(typeof f[name] === "string", `${tag}.${name} is a string`);
  const only = (...names) =>
    must(
      Object.keys(f).every((k) => names.includes(k)),
      `${tag} has only ${names.join(", ")}`,
    );
  switch (tag) {
    case "refused":
      only("message", "reason");
      text("message");
      must(REASONS.includes(f.reason), "a reason of the closed set");
      break;
    case "decode":
      only("errors", "subject");
      must(SUBJECTS.includes(f.subject), "a subject of the closed set");
      must(Array.isArray(f.errors) && f.errors.length > 0, "one error or more");
      for (const e of f.errors) {
        must(Object.keys(e).sort().join() === "code,expected,message,path", "an error's four members");
        must(DECODE_CODES.includes(e.code), "a code of the closed set");
        must(typeof e.expected === "string" && typeof e.message === "string", "an error's sentences");
        must(
          e.path.every((p) => typeof p === "string" || (Number.isInteger(p) && p >= 0)),
          "a path of member names and indices",
        );
      }
      break;
    case "rejected":
      only("category", "message", "retryAfterSeconds");
      text("message");
      must(CATEGORIES.includes(f.category), "a category of the closed set");
      must(
        f.category === "rateLimit" ? positive(f.retryAfterSeconds) : f.retryAfterSeconds === undefined,
        "retryAfterSeconds exactly on rateLimit",
      );
      break;
    case "transport":
      only("message", "status");
      text("message");
      must(f.status === undefined || (Number.isInteger(f.status) && f.status >= 100 && f.status <= 599), "a status");
      break;
    case "versionUnsupported":
      only("requested", "served");
      must(f.requested === undefined || positive(f.requested), "a positive requested version");
      must(Array.isArray(f.served) && ascendingVersions(f.served), "served versions, ascending");
      break;
    case "cancelled":
      only();
      break;
    case "declined":
      only("message");
      text("message");
      break;
    default:
      must(false, `a case of the closed set, not '${tag}'`);
  }
  return { $type: tag, ...f };
}

/** The model of an error envelope from its bytes (section 6.9): a member it does not know is ignored. */
export const decodeError = (bytes) => errorOf(read(bytes));

/** The same, from what the reader read, at `base`: the path of the envelope inside a larger document. */
export function errorOf(n, base = []) {
  want(n, "object", base);
  const member = (obj, path, name, kind, required = true) => {
    const v = obj.get(name);
    if (v === undefined) {
      if (required) refuse("MissingField", [...path, name], `a member '${name}'`, `missing member: ${name}`);
      return undefined;
    }
    want(v, kind, [...path, name]);
    return v instanceof Num ? v.value : v;
  };
  const oneOf = (obj, path, name, closed) => {
    const v = member(obj, path, name, "string");
    if (!closed.includes(v)) refuse("UnknownTag", [...path, name], `one of ${closed.join(", ")}`, `'${v}'`);
    return v;
  };
  const ranged = (v, path, ok, expected) => {
    if (v !== undefined && !ok(v)) refuse("OutOfRange", path, expected, String(v));
    return v;
  };
  const drop = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));

  const tag = oneOf(n, base, "$type", CASES);
  switch (tag) {
    case "refused":
      return { case: tag, fields: { message: member(n, base, "message", "string"), reason: oneOf(n, base, "reason", REASONS) } };
    case "decode": {
      const errors = member(n, base, "errors", "array");
      if (errors.length === 0) refuse("OutOfRange", [...base, "errors"], "one error or more", "an empty array");
      const each = errors.map((e, i) => {
        const at = [...base, "errors", i];
        want(e, "object", at);
        const path = member(e, at, "path", "array").map((p, j) => {
          if (typeof p === "string") return p;
          if (!(p instanceof Num) || p.kind !== "int")
            refuse("WrongKind", [...at, "path", j], "a member name or an index", `got ${kindOf(p)}`);
          return ranged(p.value, [...at, "path", j], (x) => x >= 0, "an index of zero or more");
        });
        return {
          code: oneOf(e, at, "code", DECODE_CODES),
          expected: member(e, at, "expected", "string"),
          message: member(e, at, "message", "string"),
          path,
        };
      });
      return { case: tag, fields: { errors: each, subject: oneOf(n, base, "subject", SUBJECTS) } };
    }
    case "rejected": {
      const category = oneOf(n, base, "category", CATEGORIES);
      const limited = category === "rateLimit";
      const retry = limited
        ? ranged(member(n, base, "retryAfterSeconds", "int"), [...base, "retryAfterSeconds"], positive, "a positive integer")
        : undefined; // on another category the member is not this envelope's, and is ignored
      return {
        case: tag,
        fields: drop({ category, message: member(n, base, "message", "string"), retryAfterSeconds: retry }),
      };
    }
    case "transport":
      return {
        case: tag,
        fields: drop({
          message: member(n, base, "message", "string"),
          status: ranged(member(n, base, "status", "int", false), [...base, "status"], (x) => x >= 100 && x <= 599, "a status of 100 to 599"),
        }),
      };
    case "versionUnsupported": {
      const served = member(n, base, "served", "array").map((x, i) => {
        want(x, "int", [...base, "served", i]);
        return x.value;
      });
      ranged(served, [...base, "served"], ascendingVersions, "positive versions, ascending, one or more");
      return {
        case: tag,
        fields: drop({
          requested: ranged(member(n, base, "requested", "int", false), [...base, "requested"], positive, "a positive integer"),
          served,
        }),
      };
    }
    case "cancelled":
      return { case: tag, fields: {} };
    case "declined":
      return { case: tag, fields: { message: member(n, base, "message", "string") } };
  }
}

/** Section 6.8: the default HTTP status of a reply that carries the envelope. */
export function defaultStatus({ case: tag, fields: f = {} }) {
  switch (tag) {
    case "refused":
      return f.reason === "unknownMethod" ? 404 : 403;
    case "decode":
      return f.errors.some((e) => e.code === "LimitExceeded" && e.path.length === 0) ? 413 : 400;
    case "rejected":
      return { user: 400, validation: 422, auth: 403, notFound: 404, rateLimit: 429, system: 500 }[f.category];
    case "transport":
      return 502;
    case "versionUnsupported":
      return 400;
    case "cancelled":
      return 503;
    case "declined":
      return 422;
  }
}

// ---------------------------------------------------------------------------------------------------
// Section 7: version negotiation.

/** Section 7.2: the version a `Fuaran-Rpc-Schema` field value states, or undefined when it states none. */
export function schemaOf(fieldValue) {
  if (!/^[1-9][0-9]{0,9}$/.test(fieldValue)) return undefined;
  const n = Number(fieldValue);
  return n <= 2147483647 ? n : undefined;
}

/**
 * Section 5.6: the version a `Fuaran-Rpc-Schema` field line states as it arrived, name and colon included.
 * HTTP's layer removes the spaces and horizontal tabs after the colon and at the end, and nothing else;
 * section 7.2 reads what is left.
 */
export function schemaOfLine(line) {
  const m = /^Fuaran-Rpc-Schema:(.*)$/s.exec(line);
  if (!m) return undefined;
  return schemaOf(m[1].replace(/^[ \t]+/, "").replace(/[ \t]+$/, ""));
}

/** Section 7.4: the highest version both sides hold, or undefined when they hold none in common. */
export function negotiate(spoken, served) {
  const common = spoken.filter((v) => served.includes(v));
  return common.length ? Math.max(...common) : undefined;
}

// ---------------------------------------------------------------------------------------------------
// Section 10.5: the encoding a request is read and answered in.

/** A media type or range in lower case, and whether a `q` parameter gives it the weight zero. */
function mediaRange(text) {
  const [type, ...parameters] = text.split(";").map((p) => p.trim());
  const weightZero = parameters.some((p) => /^q=[0.]+$/i.test(p.replace(/\s/g, "")));
  return { type: type.toLowerCase(), parameters, weightZero };
}

/**
 * `{ encoding }`, `json` or `binary`, for a request that passes checks 3 and 4 of section 5.6 as section
 * 10.5 amends them; `{ status }`, 415 or 406, for one that does not. `contentType` and `accept` are field
 * values, undefined when the request carries no such field; `serves` is whether the server serves the
 * binary profile.
 */
export function encodingOf({ contentType, accept, serves }) {
  const sent = contentType === undefined ? undefined : mediaRange(contentType);
  const charsetOnly = (ps) => ps.every((p) => /^charset\s*=\s*"?utf-8"?$/i.test(p));
  const media =
    sent?.type === "application/json" && charsetOnly(sent.parameters)
      ? "application/json"
      : sent?.type === "application/cbor" && sent.parameters.length === 0 && serves
        ? "application/cbor"
        : undefined;
  if (!media) return { status: 415 };
  const admitted =
    accept === undefined ||
    accept
      .split(",")
      .map(mediaRange)
      .some((r) => !r.weightZero && [media, "application/*", "*/*"].includes(r.type));
  return admitted ? { encoding: media === "application/cbor" ? "binary" : "json" } : { status: 406 };
}

// ---------------------------------------------------------------------------------------------------
// Sections 3.7 and 3.8: the contract document's canonical order, and its identity.

const byMember = (name) => (a, b) => ordinal(a[name], b[name]);
const METHOD_DEFAULTS = {
  shape: (v) => v === "call",
  destination: (v) => v === false,
  idempotent: (v) => v === false,
  readPolicy: (v) => v.$type === "unstated",
  record: (v) => v.arguments === false && v.result === false,
  alone: (v) => v === false,
  author: (v) => v.$type === "unstated",
};

/**
 * A contract document in canonical order (section 3.7), from any spelling of the same declaration: the
 * collections that are sets are sorted, a method member written at its default is left out, and what
 * was authored in an order keeps it.
 */
export function canonicalDocument(doc) {
  const d = structuredClone(doc);
  d.kinds.sort(byMember("tag"));
  for (const c of ["records", "enums", "unions", "contracts"]) d[c].sort(byMember("name"));
  d.defaults.sort((a, b) => byMember("kind")(a, b) || byMember("field")(a, b));
  for (const c of d.contracts) {
    c.methods.sort(byMember("id"));
    for (const m of c.methods) {
      m.authority.sort(ordinal);
      m.serves.sort((a, b) => a - b);
      if (m.readPolicy?.$type === "invalidates") m.readPolicy.methods.sort(ordinal);
      for (const [name, atDefault] of Object.entries(METHOD_DEFAULTS))
        if (m[name] !== undefined && atDefault(m[name])) delete m[name];
    }
  }
  return d;
}

/**
 * Section 3.6, in part: the faults of a contract document under the rules the corpus's refused documents
 * exercise, each named once. An empty list says none of those rules fails; the other rules of section 3.6
 * are the host's to check and are not checked here.
 */
export function contractFaults(doc) {
  const faults = new Set();
  const named = (list, name) => (doc[list] ?? []).find((x) => x.name === name);
  const seen = new Set();
  const reach = (type) => {
    switch (type?.$type) {
      case "record":
      case "enum":
      case "union": {
        const key = `${type.$type}:${type.name}`;
        if (seen.has(key)) return;
        seen.add(key);
        const declared = named(`${type.$type}s`, type.name);
        if (!declared) return void faults.add("undeclared type");
        if (type.$type === "enum") {
          if (declared.aliases?.length) faults.add("wire member");
          return;
        }
        if (type.$type === "record" && declared.inline) faults.add("wire member");
        if (type.$type === "union" && (declared.byPresence?.length || declared.tagRule !== undefined || declared.transparentCase !== undefined))
          faults.add("wire member");
        const fieldsOf = type.$type === "record" ? [declared.fields] : declared.cases.map((c) => (c.hosted ? faults.add("wire member") : 0, c.fields));
        for (const f of fieldsOf.flat()) {
          if (f.aliases?.length || f.presence !== undefined) faults.add("wire member");
          reach(f.type);
        }
        return;
      }
      case "list":
      case "set":
        return reach(type.of);
      case "tuple":
        return type.of.forEach(reach);
      case "map":
        return reach(type.values);
      case "keyedMap":
        reach(type.keys);
        return reach(type.values);
    }
  };
  if (!doc.contracts?.length) faults.add("no contract");
  if (doc.wire !== undefined) faults.add("wire member");
  for (const c of doc.contracts ?? [])
    for (const m of c.methods) {
      if (!m.authority?.length) faults.add("no authority");
      if (m.alone === true && (m.shape ?? "call") !== "call") faults.add("alone beyond a call");
      if (m.author?.$type === "party" && !(typeof m.author.name === "string" && m.author.name.length > 0))
        faults.add("unnamed author");
      for (const a of m.arguments) reach(a.type);
      reach(m.result);
    }
  return [...faults];
}

/** What the strict reader read, as a plain model: a `Map` as an object, a number as an integer or a `Float`. */
export function plain(n) {
  if (n instanceof Num) return n.kind === "int" ? n.value : new Float(n.value);
  if (Array.isArray(n)) return n.map(plain);
  if (n instanceof Map) return Object.fromEntries([...n].map(([k, v]) => [k, plain(v)]));
  return n;
}
