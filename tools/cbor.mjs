// The reference of the binary encoding (spec/fuaran-rpc.md, section 10): the items it uses, their one
// spelling in bytes, the strict reader of that spelling, and the two maps between an item and the JSON
// value it is the image of. Node's standard library only.
//
// An ITEM is: an integer (a BigInt), a float (a `Flt`), a text string (a string), a byte string (a
// Buffer), `true` or `false`, an array, or a map from text strings to items (a `Map`).

import { MAX_DEPTH, Num, Refusal } from "./wire.mjs";

/** A float item. A class of its own, because a JavaScript number cannot say whether `3` is a float. */
export class Flt {
  constructor(n) {
    this.n = n;
  }
}

const refuse = (code, path, expected, message) => {
  throw new Refusal(code, path, expected, message);
};

// ---------------------------------------------------------------------------------------------------
// Section 10.2: the bytes of an item.

/** A head: the major type and its argument, in the shortest of the five forms. */
function head(major, n) {
  const m = major << 5;
  if (n < 24n) return Buffer.from([m | Number(n)]);
  if (n < 0x100n) return Buffer.from([m | 24, Number(n)]);
  const b = Buffer.alloc(n < 0x10000n ? 3 : n < 0x100000000n ? 5 : 9);
  if (b.length === 3) b.writeUInt16BE(Number(n), 1);
  else if (b.length === 5) b.writeUInt32BE(Number(n), 1);
  else b.writeBigUInt64BE(n, 1);
  b[0] = m | (b.length === 3 ? 25 : b.length === 5 ? 26 : 27);
  return b;
}

/** The 16 bits of a double that a half-precision float holds exactly, or undefined. */
function halfBits(x) {
  const b = Buffer.alloc(4);
  b.writeFloatBE(x);
  if (b.readFloatBE() !== x) return undefined;
  const bits = b.readUInt32BE();
  const sign = (bits >>> 31) << 15;
  const e = (bits >>> 23) & 0xff;
  const m = bits & 0x7fffff;
  if (e === 0xff) return m === 0 ? sign | 0x7c00 : undefined;
  if (e === 0) return m === 0 ? sign : undefined;
  const exp = e - 127;
  if (exp >= -14 && exp <= 15) return (m & 0x1fff) === 0 ? sign | ((exp + 15) << 10) | (m >>> 13) : undefined;
  if (exp >= -24 && exp < -14) {
    // A half-precision subnormal: a whole number of units of 2^-24.
    const whole = 0x800000 | m;
    const shift = -exp - 1;
    return (whole & ((1 << shift) - 1)) === 0 ? sign | (whole >>> shift) : undefined;
  }
  return undefined;
}

/** A float in the shortest of its three widths; one NaN; one zero. */
function floatBytes(x) {
  if (Number.isNaN(x)) return Buffer.from([0xf9, 0x7e, 0x00]);
  if (x === 0) x = 0; // negative zero is zero
  const half = halfBits(x);
  if (half !== undefined) return Buffer.from([0xf9, half >>> 8, half & 0xff]);
  const single = Buffer.alloc(5);
  single[0] = 0xfa;
  single.writeFloatBE(x, 1);
  if (single.readFloatBE(1) === x) return single;
  const double = Buffer.alloc(9);
  double[0] = 0xfb;
  double.writeDoubleBE(x, 1);
  return double;
}

const halfValue = (h) => {
  const e = (h >> 10) & 0x1f;
  const m = h & 0x3ff;
  const v = e === 0 ? m * 2 ** -24 : e === 31 ? (m ? NaN : Infinity) : (1 + m / 1024) * 2 ** (e - 15);
  return h >> 15 ? -v : v;
};

/** The one spelling of an item (section 10.2). Throws on what is not an item. */
export function writeItem(x) {
  if (typeof x === "bigint") return x >= 0n ? head(0, x) : head(1, -1n - x);
  if (x instanceof Flt) return floatBytes(x.n);
  if (typeof x === "string") {
    const text = Buffer.from(x, "utf8");
    return Buffer.concat([head(3, BigInt(text.length)), text]);
  }
  if (Buffer.isBuffer(x)) return Buffer.concat([head(2, BigInt(x.length)), x]);
  if (typeof x === "boolean") return Buffer.from([x ? 0xf5 : 0xf4]);
  if (Array.isArray(x)) return Buffer.concat([head(4, BigInt(x.length)), ...x.map(writeItem)]);
  if (x instanceof Map) {
    const entries = [...x].map(([k, v]) => [writeItem(k), writeItem(v)]).sort((a, b) => Buffer.compare(a[0], b[0]));
    return Buffer.concat([head(5, BigInt(entries.length)), ...entries.flat()]);
  }
  throw new Error(`not an item: ${x}`);
}

const utf8 = new TextDecoder("utf-8", { fatal: true });

/**
 * The strict reader (section 10.2): bytes in, one item out. Bytes that are not the one spelling of one
 * item of the kinds this encoding uses are refused `InvalidJson` at the root; nesting past the bound is
 * `LimitExceeded` at the array or map that exceeds it.
 */
export function readItem(bytes) {
  let i = 0;
  const invalid = (what) => refuse("InvalidJson", [], "one item in its one spelling", `${what} at byte ${i}`);
  const need = (n) => {
    if (i + n > bytes.length) invalid("the bytes end inside an item");
  };
  const shortest = (v, floor) => {
    if (v < floor) invalid("a head that is not in its shortest form");
    return BigInt(v);
  };
  const argument = (info) => {
    if (info < 24) return BigInt(info);
    const width = { 24: 1, 25: 2, 26: 4, 27: 8 }[info];
    if (!width) invalid(info === 31 ? "an indefinite length" : "a reserved head");
    need(width);
    const at = i;
    i += width;
    if (width === 1) return shortest(bytes[at], 24);
    if (width === 2) return shortest(bytes.readUInt16BE(at), 0x100);
    if (width === 4) return shortest(bytes.readUInt32BE(at), 0x10000);
    return shortest(bytes.readBigUInt64BE(at), 0x100000000n);
  };
  const length = (info) => {
    const n = argument(info);
    if (n > BigInt(bytes.length - i)) invalid("the bytes end inside an item");
    return Number(n);
  };
  const enter = (path, depth) => {
    if (depth + 1 > MAX_DEPTH)
      refuse("LimitExceeded", path, `at most ${MAX_DEPTH} levels of nesting`, "an array or a map nested deeper");
  };
  const item = (path, depth) => {
    need(1);
    const start = i;
    const major = bytes[i] >> 5;
    const info = bytes[i] & 31;
    i += 1;
    switch (major) {
      case 0:
        return argument(info);
      case 1:
        return -1n - argument(info);
      case 2: {
        const n = length(info);
        i += n;
        return Buffer.from(bytes.subarray(i - n, i));
      }
      case 3: {
        const n = length(info);
        i += n;
        try {
          return utf8.decode(bytes.subarray(i - n, i));
        } catch {
          i -= n;
          return invalid("a text string that is not UTF-8");
        }
      }
      case 4: {
        const n = argument(info);
        enter(path, depth);
        const out = [];
        for (let k = 0; k < n; k++) out.push(item([...path, k], depth + 1));
        return out;
      }
      case 5: {
        const n = argument(info);
        enter(path, depth);
        const out = new Map();
        let before;
        for (let k = 0; k < n; k++) {
          need(1);
          if (bytes[i] >> 5 !== 3) invalid("a map key that is not a text string");
          const from = i;
          const key = item(path, depth + 1);
          const spelt = bytes.subarray(from, i);
          const order = before ? Buffer.compare(before, spelt) : -1;
          if (order >= 0) invalid(order === 0 ? "a map key written twice" : "map keys out of order");
          before = spelt;
          out.set(key, item([...path, key], depth + 1));
        }
        return out;
      }
      case 6:
        return invalid("a tag");
      default: {
        if (info === 20) return false;
        if (info === 21) return true;
        const width = { 25: 2, 26: 4, 27: 8 }[info];
        if (!width) invalid("a simple value this encoding does not use");
        need(width);
        const x = width === 2 ? halfValue(bytes.readUInt16BE(i)) : width === 4 ? bytes.readFloatBE(i) : bytes.readDoubleBE(i);
        i += width;
        if (Buffer.compare(floatBytes(x), bytes.subarray(start, i)) !== 0) {
          i = start;
          invalid("a float that is not in its one spelling");
        }
        return new Flt(x);
      }
    }
  };
  const read = item([], 0);
  if (i !== bytes.length) invalid("bytes after the item");
  return read;
}

// ---------------------------------------------------------------------------------------------------
// Section 10.3: the item of each type, as the image of the type's JSON value. `lower` takes an item to
// what the strict JSON reader of wire.mjs would have read from the value's text (strings, booleans,
// `Num`s, arrays and `Map`s); `raise` takes that back to the item. A method's arguments document is the
// type `{ $type: "arguments", fields }`.

const INT64_MIN = -(2n ** 63n);
const INT64_MAX = 2n ** 63n - 1n;
const TICKS_PER_SECOND = 10000000n;
const TICKS_PER_DAY = 864000000000n;

const fraction = (ticks) => (ticks === 0n ? "" : "." + String(ticks).padStart(7, "0").replace(/0+$/, ""));
const ticksOf = (whole, digits) => BigInt(whole) * TICKS_PER_SECOND + BigInt((digits ?? "").padEnd(7, "0"));

const timeOfDayText = (t) => {
  const s = t / TICKS_PER_SECOND;
  const two = (n) => String(n).padStart(2, "0");
  return `${two(s / 3600n)}:${two((s / 60n) % 60n)}:${two(s % 60n)}` + fraction(t % TICKS_PER_SECOND);
};
const timeOfDayTicks = (text) => {
  const m = /^([0-9]{2}):([0-9]{2}):([0-9]{2})(?:\.([0-9]+))?$/.exec(text);
  return ticksOf((BigInt(m[1]) * 60n + BigInt(m[2])) * 60n + BigInt(m[3]), m[4]);
};
const durationText = (t) => {
  const a = t < 0n ? -t : t;
  return (t < 0n ? "-" : "") + String(a / TICKS_PER_SECOND) + fraction(a % TICKS_PER_SECOND) + "s";
};
const durationTicks = (text) => {
  const m = /^(-?)([0-9]+)(?:\.([0-9]+))?s$/.exec(text);
  return m[1] ? -ticksOf(m[2], m[3]) : ticksOf(m[2], m[3]);
};

const kindOf = (x) =>
  typeof x === "bigint"
    ? "integer"
    : x instanceof Flt
      ? "float"
      : typeof x === "string"
        ? "text string"
        : typeof x === "boolean"
          ? "bool"
          : Buffer.isBuffer(x)
            ? "byte string"
            : Array.isArray(x)
              ? "array"
              : "map";

const want = (x, kind, path) => {
  if (kindOf(x) !== kind) refuse("WrongKind", path, kind, `expected ${kind}, got ${kindOf(x)}`);
};

const declared = (doc, collection, name) => {
  const found = doc[collection].find((d) => d.name === name);
  if (!found) throw new Error(`the document declares no ${collection} entry '${name}'`);
  return found;
};

/** An integer item inside a range, else `OutOfRange` at the item. */
const ranged = (x, lo, hi, path) => {
  want(x, "integer", path);
  if (x < lo || x > hi) refuse("OutOfRange", path, `an integer from ${lo} to ${hi}`, String(x));
  return x;
};

/** The entries of a record, a union case or an arguments document, each lowered at its field's type. */
function lowerMembers(doc, fields, x, path, also) {
  const out = new Map();
  for (const [name, v] of x) {
    if (also.includes(name)) continue;
    const f = fields.find((d) => d.name === name);
    if (!f) refuse("UndeclaredMember", [...path, name], "a declared member", `undeclared member: '${name}'`);
    out.set(name, lower(doc, f.type, v, [...path, name]));
  }
  return out;
}

/** What the JSON reader would have read from the text of the value an item is the image of. */
export function lower(doc, type, x, path = []) {
  switch (type.$type) {
    case "str":
    case "enum":
    case "decimal":
      want(x, "text string", path);
      return x;
    case "int":
      want(x, "integer", path);
      if (x < -2147483648n || x > 2147483647n)
        refuse("WrongKind", path, "an integer in the 32-bit range", String(x));
      return new Num("int", Number(x));
    case "float":
      want(x, "float", path);
      return Number.isFinite(x.n) ? new Num("float", x.n) : Number.isNaN(x.n) ? "NaN" : x.n > 0 ? "Infinity" : "-Infinity";
    case "bool":
      want(x, "bool", path);
      return x;
    case "int64":
      return String(ranged(x, INT64_MIN, INT64_MAX, path));
    case "bytes":
      want(x, "byte string", path);
      return x.toString("base64");
    case "timeOfDay":
      return timeOfDayText(ranged(x, 0n, TICKS_PER_DAY - 1n, path));
    case "duration":
      return durationText(ranged(x, INT64_MIN, INT64_MAX, path));
    case "arguments":
      want(x, "map", path);
      return lowerMembers(doc, type.fields, x, path, []);
    case "record":
      want(x, "map", path);
      return lowerMembers(doc, declared(doc, "records", type.name).fields, x, path, []);
    case "union": {
      want(x, "map", path);
      const at = [...path, "$type"];
      const tag = x.get("$type");
      if (tag === undefined) refuse("MissingField", at, "a member '$type'", "missing member: $type");
      want(tag, "text string", at);
      const cases = declared(doc, "unions", type.name).cases;
      const c = cases.find((d) => d.tag === tag);
      if (!c) refuse("UnknownTag", at, `one of ${cases.map((d) => d.tag).join(", ")}`, `'${tag}'`);
      return lowerMembers(doc, c.fields, x, path, ["$type"]).set("$type", tag);
    }
    case "list":
    case "set":
      want(x, "array", path);
      return x.map((e, i) => lower(doc, type.of, e, [...path, i]));
    case "tuple":
      want(x, "array", path);
      if (x.length !== type.of.length)
        refuse("OutOfRange", path, `an array of ${type.of.length} items`, `an array of ${x.length} items`);
      return x.map((e, i) => lower(doc, type.of[i], e, [...path, i]));
    case "map":
      want(x, "map", path);
      return new Map([...x].map(([k, v]) => [k, lower(doc, type.values, v, [...path, k])]));
    case "keyedMap":
      want(x, "array", path);
      return x.map((entry, i) => {
        want(entry, "array", [...path, i]);
        if (entry.length !== 2)
          refuse("OutOfRange", [...path, i], "a [key, value] array of 2 items", `an array of ${entry.length} items`);
        return [lower(doc, type.keys, entry[0], [...path, i, 0]), lower(doc, type.values, entry[1], [...path, i, 1])];
      });
    default:
      throw new Error(`type '${type.$type}' is outside this reference`);
  }
}

const raiseMembers = (doc, fields, n, also) =>
  new Map(
    [...n].filter(([name]) => !also.includes(name)).map(([name, v]) => [name, raise(doc, fields.find((d) => d.name === name).type, v)]),
  );

/** The item of a value, from what the JSON reader read of the value's canonical text. */
export function raise(doc, type, n) {
  switch (type.$type) {
    case "str":
    case "enum":
    case "decimal":
    case "bool":
      return n;
    case "int":
    case "int64":
      return BigInt(n instanceof Num ? n.value : n);
    case "float":
      return new Flt(n instanceof Num ? n.value : n === "NaN" ? NaN : n === "Infinity" ? Infinity : -Infinity);
    case "bytes":
      return Buffer.from(n, "base64");
    case "timeOfDay":
      return timeOfDayTicks(n);
    case "duration":
      return durationTicks(n);
    case "arguments":
      return raiseMembers(doc, type.fields, n, []);
    case "record":
      return raiseMembers(doc, declared(doc, "records", type.name).fields, n, []);
    case "union": {
      const tag = n.get("$type");
      const c = declared(doc, "unions", type.name).cases.find((d) => d.tag === tag);
      return raiseMembers(doc, c.fields, n, ["$type"]).set("$type", tag);
    }
    case "list":
    case "set":
      return n.map((e) => raise(doc, type.of, e));
    case "tuple":
      return n.map((e, i) => raise(doc, type.of[i], e));
    case "map":
      return new Map([...n].map(([k, v]) => [k, raise(doc, type.values, v)]));
    case "keyedMap":
      return n.map(([k, v]) => [raise(doc, type.keys, k), raise(doc, type.values, v)]);
    default:
      throw new Error(`type '${type.$type}' is outside this reference`);
  }
}
