// The canonical JSON writer of the specification (spec/fuaran-rpc.md, section 2) and the digest. Node's
// standard library only. Every tool in this directory writes and hashes through here, so the rule is
// implemented once.

import { createHash } from "node:crypto";

/** A float in a model: a JSON number alone cannot say whether `3` is an integer or a float. */
export class Float {
  constructor(n) {
    if (typeof n !== "number" || !Number.isFinite(n)) throw new Error(`not a finite float: ${n}`);
    this.n = n;
  }
}

const HEX = "0123456789abcdef";

/** Section 2.4: `"` and `\` take a backslash; U+0000 to U+001F are `\u00xx`, lower-case; nothing else. */
export function quote(s) {
  let out = '"';
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c === 0x22) out += '\\"';
    else if (c === 0x5c) out += "\\\\";
    else if (c < 0x20) out += "\\u00" + HEX[c >> 4] + HEX[c & 15];
    else {
      // A lone surrogate has no UTF-8 bytes, so a string holding one has no canonical text.
      if (c >= 0xd800 && c <= 0xdbff) {
        const d = s.charCodeAt(i + 1);
        if (!(d >= 0xdc00 && d <= 0xdfff)) throw new Error("ill-formed string: unpaired high surrogate");
        out += s[i] + s[i + 1];
        i++;
      } else if (c >= 0xdc00 && c <= 0xdfff) {
        throw new Error("ill-formed string: unpaired low surrogate");
      } else out += s[i];
    }
  }
  return out + '"';
}

/**
 * Section 2.5: the shortest digits that read back as the same double; fixed notation while the decimal
 * exponent is from -4 to 16, and `d.dddE+xx` outside it; negative zero is `0`.
 */
export function floatText(n) {
  if (n === 0) return "0";
  const neg = n < 0;
  // toExponential() with no argument gives the shortest round-trip digits: `d.ddde±x`.
  const [mant, e] = Math.abs(n).toExponential().split("e");
  const digits = mant.replace(".", "");
  const exp = Number(e);
  let out;
  if (exp >= -4 && exp <= 16) {
    if (exp >= 0) {
      out =
        digits.length <= exp + 1
          ? digits + "0".repeat(exp + 1 - digits.length)
          : digits.slice(0, exp + 1) + "." + digits.slice(exp + 1);
    } else out = "0." + "0".repeat(-exp - 1) + digits;
  } else {
    const m = digits.length === 1 ? digits : digits[0] + "." + digits.slice(1);
    out = m + "E" + (exp >= 0 ? "+" : "-") + String(Math.abs(exp)).padStart(2, "0");
  }
  return neg ? "-" + out : out;
}

/** Section 2.3: member names in ascending order of their UTF-16 code units. */
export function ordinal(a, b) {
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) {
    const d = a.charCodeAt(i) - b.charCodeAt(i);
    if (d !== 0) return d;
  }
  return a.length - b.length;
}

/** The canonical text of a model value: no white space, sorted members, no `null`. */
export function canonical(v) {
  if (v === null || v === undefined) throw new Error("a canonical document holds no null");
  if (v instanceof Float) return floatText(v.n);
  if (typeof v === "number" && !Number.isFinite(v)) throw new Error("a non-finite float is one of three strings");
  switch (typeof v) {
    case "string":
      return quote(v);
    case "boolean":
      return v ? "true" : "false";
    case "number":
      if (!Number.isInteger(v) || v < -2147483648 || v > 2147483647)
        throw new Error(`not a 32-bit integer (wrap a float in Float): ${v}`);
      return String(v);
    case "object":
      if (Array.isArray(v)) return "[" + v.map(canonical).join(",") + "]";
      return (
        "{" +
        Object.keys(v)
          .sort(ordinal)
          .map((k) => quote(k) + ":" + canonical(v[k]))
          .join(",") +
        "}"
      );
    default:
      throw new Error(`no canonical text for a ${typeof v}`);
  }
}

/** Ascending by the UTF-8 bytes of two texts: the order of a set's elements and a keyed map's keys. */
export function byUtf8(a, b) {
  return Buffer.compare(Buffer.from(a, "utf8"), Buffer.from(b, "utf8"));
}

/** `sha256:` and the lower-case hex digest of the bytes. */
export function digest(bytes) {
  return "sha256:" + createHash("sha256").update(bytes).digest("hex");
}

/** The bare lower-case hex digest of the bytes. */
export function sha256Hex(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}
