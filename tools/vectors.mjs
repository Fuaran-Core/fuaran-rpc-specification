// The corpus as models: each vector's value, or for a vector that exists to be refused or tolerated, its
// exact text. The emitter (emit.mjs) turns these into the bytes under corpus/ and into the manifest.
// A set or a keyed map is authored OUT of canonical order on purpose, so the order is the emitter's work.

import { Float } from "./canonical.mjs";
import { document } from "./contract.mjs";

const f = (n) => new Float(n);
const u = (tag, fields = {}) => ({ case: tag, fields });

// --- contract ---------------------------------------------------------------------------------------

/** The same declaration, spelled another way: authored order, white space, defaults written out. */
const respelled = structuredClone(document);
{
  const count = respelled.contracts[0].methods.find((m) => m.id === "count");
  count.shape = "call";
  count.destination = false;
  count.idempotent = false;
  count.readPolicy = { $type: "unstated" };
  count.record = { arguments: false, result: false };
}

const contract = [
  {
    id: "contract/catalogue",
    kind: "hash",
    clause: "3.8",
    description: "The fixture contract document in canonical text. Its identity is the digest of these bytes.",
  },
  {
    id: "contract/catalogue-respelled",
    kind: "accept",
    clause: "3.8",
    canonical: "contract/catalogue",
    text: JSON.stringify(respelled, null, 2) + "\n",
    description:
      "The same declaration with white space, members and collections out of canonical order, and one method's defaults written out. It has the identity of contract/catalogue.",
  },
];

// --- request ----------------------------------------------------------------------------------------

const boots = { id: "i-1", price: "12.5", status: "Open", tags: ["sale", "new"], label: "Boots" };
const odd = 'quote " backslash \\ slash / nul \u0000 tab \t newline \n del \u007f sep   e-acute é astral \u{1f600}';

const probe = {
  count: -7,
  ratio: f(0.1),
  flag: true,
  status: "Open",
  big: "9007199254740993",
  amount: "12.25",
  blob: "010203",
  at: "09:30:00.5",
  wait: "90s",
  pair: ["x", 2],
  byDay: [
    [2, "b"],
    [10, "j"],
    [1, "a"],
  ],
  names: { b: "y", a: "x" },
  tags: ["b", "a"],
};

const request = [
  {
    id: "request/get",
    kind: "round-trip",
    clause: "5.3",
    method: "Catalogue.get",
    schema: 2,
    value: { id: "i-1" },
    description: "One required argument, bound at its name.",
  },
  {
    id: "request/count",
    kind: "round-trip",
    clause: "5.3",
    method: "Catalogue.count",
    schema: 1,
    value: {},
    description: "A method that declares no argument: the arguments document is the empty object.",
  },
  {
    id: "request/find-defaults",
    kind: "round-trip",
    clause: "5.3",
    method: "Catalogue.find",
    schema: 1,
    value: { filter: u("All"), limit: 20 },
    description:
      "An omitDefault argument at its declared default and an optional argument that is absent: neither is written.",
  },
  {
    id: "request/find-all-arguments",
    kind: "round-trip",
    clause: "5.3",
    method: "Catalogue.find",
    schema: 2,
    value: { filter: u("ByStatus", { status: "Closed" }), limit: 50, after: "i-9" },
    description: "Every argument written; the members are in canonical order, not declared order.",
  },
  {
    id: "request/put",
    kind: "round-trip",
    clause: "5.3",
    method: "Catalogue.put",
    schema: 2,
    value: { item: boots, note: "line one\nline two" },
    description: "A record argument with a set inside it, and a string that holds a control character.",
  },
  {
    id: "request/put-optional-absent",
    kind: "round-trip",
    clause: "5.3",
    method: "Catalogue.put",
    schema: 2,
    value: { item: { id: "i-2", price: "0", status: "Closed", tags: [] } },
    description: "An optional record field and an optional argument, both absent; an empty set.",
  },
  {
    id: "request/probe",
    kind: "round-trip",
    clause: "4",
    method: "Catalogue.probe",
    schema: 1,
    value: probe,
    description: "One value of every scalar and collection type, in an ordinary range.",
  },
  {
    id: "request/probe-low",
    kind: "round-trip",
    clause: "4",
    method: "Catalogue.probe",
    schema: 1,
    value: {
      count: -2147483648,
      ratio: f(0.00001),
      flag: false,
      status: "Closed",
      big: "-9223372036854775808",
      amount: "-0.001",
      blob: "",
      at: "00:00:00",
      wait: "-922337203685.4775808s",
      pair: ["", -1],
      byDay: [],
      names: {},
      tags: [],
    },
    description: "The lower bounds: the least int, int64 and duration, an exponent-form float, empty bytes and empty collections.",
  },
  {
    id: "request/probe-high",
    kind: "round-trip",
    clause: "4",
    method: "Catalogue.probe",
    schema: 1,
    value: {
      count: 2147483647,
      ratio: f(1e17),
      flag: true,
      status: "Open",
      big: "9223372036854775807",
      amount: "79228162514264337593543950335.0000000000000000000000000001",
      blob: "ff",
      at: "23:59:59.9999999",
      wait: "922337203685.4775807s",
      pair: [odd, 0],
      byDay: [
        [-1, "minus one"],
        [-10, "minus ten"],
        [100, "hundred"],
        [0, "zero"],
      ],
      names: { "～": "wave dash", "\u{1f600}": "astral", "": "empty name", A: "upper", a: "lower" },
      tags: ["\u{1f600}", "～", "z", "é", "B", "a"],
    },
    description:
      "The upper bounds, a float past the fixed-notation range, a decimal wider than any binary float, one byte with padding, every string escape, and names where UTF-16 order and code-point order differ.",
  },
  {
    id: "request/probe-float-integral",
    kind: "round-trip",
    clause: "4.3",
    method: "Catalogue.probe",
    schema: 1,
    value: { ...probe, ratio: f(3) },
    description: "A float whose value is integral is written as an integer token.",
  },
  {
    id: "request/probe-float-not-a-number",
    kind: "round-trip",
    clause: "4.3",
    method: "Catalogue.probe",
    schema: 1,
    value: { ...probe, ratio: "NaN" },
    description: "A float that is not a number is one of three strings.",
  },
  {
    id: "request/probe-float-large-integral",
    kind: "round-trip",
    clause: "4.3",
    method: "Catalogue.probe",
    schema: 1,
    value: { ...probe, ratio: f(1e16) },
    description: "A float of 10^16 is an integer token past 2^53, and it is the canonical text of its double.",
  },

  // Tolerated spellings: a server reads each as the value of the vector it names.
  {
    id: "request/accept-put-respelled",
    kind: "accept",
    clause: "2.6",
    method: "Catalogue.put",
    schema: 2,
    canonical: "request/put",
    text: '\n \t{ "note" : "line\\u0020one\\nline two",\n\t"item" : { "tags" : [ "new", "sale" ], "status" : "Open", "price" : "12.5", "label" : "\\u0042oots", "id" : "i\\u002D1" } }\n',
    description: "White space, members out of order, the short escape for a line feed and escapes of ordinary characters.",
  },
  {
    id: "request/accept-find-default-written",
    kind: "accept",
    clause: "5.3",
    method: "Catalogue.find",
    schema: 1,
    canonical: "request/find-defaults",
    text: '{"filter":{"$type":"All"},"limit":20}',
    description: "An omitDefault argument written at its default: read as the default, and not written back.",
  },
  {
    id: "request/accept-probe-float-spellings",
    kind: "accept",
    clause: "4.3",
    method: "Catalogue.probe",
    schema: 1,
    canonical: "request/probe",
    text: '{"amount":"12.25","at":"09:30:00.5","big":"9007199254740993","blob":"AQID","byDay":[[1,"a"],[10,"j"],[2,"b"]],"count":-7,"flag":true,"names":{"a":"x","b":"y"},"pair":["x",2],"ratio":1.0e-1,"status":"Open","tags":["a","b"],"wait":"90s"}',
    description: "A float in a spelling that is not the canonical one.",
  },

  // Refusals of the reader (section 2.6): the text is not read at all.
  ...[
    ["truncated", '{"id":', "A text that ends early."],
    ["null", '{"id":null}', "null is a value of no type."],
    ["repeated-member", '{"id":"i-1","id":"i-2"}', "A member name written twice in one object."],
    ["trailing-comma", '{"id":"i-1",}', "A comma with nothing after it."],
    ["trailing-text", '{"id":"i-1"} {}', "Characters after the value."],
    ["byte-order-mark", '﻿{"id":"i-1"}', "A byte order mark before the value."],
    ["control-character", '{"id":"i\n1"}', "An unescaped control character inside a string."],
    ["leading-zero", '{"id":"i-1","n":01}', "A number with a leading zero."],
  ].map(([name, text, description]) => ({
    id: `request/reject-${name}`,
    kind: "reject",
    clause: "2.6",
    method: "Catalogue.get",
    schema: 2,
    text,
    expected: { code: "InvalidJson", path: [] },
    description,
  })),
  {
    id: "request/reject-integer-past-2-53",
    kind: "reject",
    clause: "2.6",
    method: "Catalogue.probe",
    schema: 1,
    text: '{"amount":"12.25","at":"09:30:00.5","big":"9007199254740993","blob":"AQID","byDay":[],"count":-7,"flag":true,"names":{},"pair":["x",2],"ratio":100000000000000000,"status":"Open","tags":[],"wait":"90s"}',
    expected: { code: "InvalidJson", path: [] },
    description: "An integer token past 2^53 that is not the canonical text of a float: 10^17 is written 1E+17.",
  },
  {
    id: "request/reject-nesting",
    kind: "reject",
    clause: "2.6",
    method: "Catalogue.get",
    schema: 2,
    text: '{"id":' + "[".repeat(512) + "]".repeat(512) + "}",
    expected: { code: "LimitExceeded", path: ["id", ...Array(511).fill(0)] },
    description: "One level of nesting more than the bound: the refusal is at the value that exceeds it.",
  },

  // Refusals of the arguments document (section 5.3).
  ...[
    ["positional", "Catalogue.get", '["i-1"]', "WrongKind", [], "An array of arguments in declared order: arguments are bound by name."],
    ["missing-argument", "Catalogue.get", "{}", "MissingField", ["id"], "A required argument that is absent."],
    ["undeclared-argument", "Catalogue.get", '{"colour":"red","id":"i-1"}', "UndeclaredMember", ["colour"], "A member that names no argument."],
    ["argument-kind", "Catalogue.find", '{"filter":{"$type":"All"},"limit":"50"}', "WrongKind", ["limit"], "A string where an int is declared."],
    ["constraint-int", "Catalogue.find", '{"filter":{"$type":"All"},"limit":0}', "OutOfRange", ["limit"], "An int below its declared constraint."],
    ["constraint-length", "Catalogue.get", '{"id":""}', "OutOfRange", ["id"], "A string shorter than its declared constraint."],
  ].map(([name, method, text, code, path, description]) => ({
    id: `request/reject-${name}`,
    kind: "reject",
    clause: "5.3",
    method,
    schema: 1,
    text,
    expected: { code, path },
    description,
  })),

  // Refusals of a value (section 4): one fault each, inside an otherwise canonical document.
  ...[
    ["4.2", "int-fraction", { count: "7.0" }, "WrongKind", ["count"], "A number with a fraction where an int is declared, though its value is integral."],
    ["4.2", "int-range", { count: "2147483648" }, "WrongKind", ["count"], "An integer token outside the 32-bit range is not an int."],
    ["4.3", "float-string", { ratio: '"nan"' }, "WrongKind", ["ratio"], "A string that is not one of the three a float may be."],
    ["4.4", "bool-number", { flag: "1" }, "WrongKind", ["flag"], "A number where a bool is declared."],
    ["4.5", "enum-case", { status: '"open"' }, "UnknownTag", ["status"], "A case the enumeration does not declare: case matters."],
    ["4.6", "int64-number", { big: "7" }, "WrongKind", ["big"], "An int64 written as a number."],
    ["4.6", "int64-leading-zero", { big: '"007"' }, "OutOfRange", ["big"], "An int64 with leading zeros."],
    ["4.6", "int64-range", { big: '"9223372036854775808"' }, "OutOfRange", ["big"], "One more than the greatest int64."],
    ["4.6", "decimal-trailing-zero", { amount: '"12.250"' }, "OutOfRange", ["amount"], "A decimal with a trailing zero in its fraction."],
    ["4.6", "decimal-exponent", { amount: '"1e3"' }, "OutOfRange", ["amount"], "A decimal in exponent form."],
    ["4.6", "decimal-negative-zero", { amount: '"-0"' }, "OutOfRange", ["amount"], "Zero has one spelling."],
    ["4.6", "bytes-no-padding", { blob: '"AQI"' }, "OutOfRange", ["blob"], "Base64 without its padding."],
    ["4.6", "bytes-unused-bits", { blob: '"AR=="' }, "OutOfRange", ["blob"], "Base64 whose unused bits are not zero."],
    ["4.6", "bytes-url-alphabet", { blob: '"A-_="' }, "OutOfRange", ["blob"], "The URL-safe base64 alphabet."],
    ["4.6", "time-of-day-range", { at: '"24:00:00"' }, "OutOfRange", ["at"], "An hour past 23."],
    ["4.6", "time-of-day-trailing-zero", { at: '"09:30:00.50"' }, "OutOfRange", ["at"], "A fraction that ends in zero."],
    ["4.6", "duration-other-notation", { wait: '"PT90S"' }, "OutOfRange", ["wait"], "A duration in another notation."],
    ["4.6", "duration-negative-zero", { wait: '"-0s"' }, "OutOfRange", ["wait"], "Zero has one spelling."],
    ["4.6", "duration-range", { wait: '"922337203685.4775808s"' }, "OutOfRange", ["wait"], "One unit more than the greatest duration."],
    ["4.9", "tuple-arity", { pair: '["x"]' }, "OutOfRange", ["pair"], "A tuple with too few items."],
    ["4.9", "tuple-item", { pair: '["x","y"]' }, "WrongKind", ["pair", 1], "A tuple item of the wrong type: the path ends at the item."],
    ["4.9", "map-value", { names: '{"a":7}' }, "WrongKind", ["names", "a"], "A map value of the wrong type: the path ends at the member."],
    ["4.10", "set-order", { tags: '["b","a"]' }, "OutOfRange", ["tags", 1], "A set out of canonical order: the refusal is at the later element."],
    ["4.10", "set-repeat", { tags: '["a","a"]' }, "OutOfRange", ["tags", 1], "A set with an element written twice."],
    ["4.10", "set-utf16-order", { tags: '["\u{1f600}","～"]' }, "OutOfRange", ["tags", 1], "A set in UTF-16 order where code-point order differs."],
    ["4.10", "keyed-map-order", { byDay: '[[1,"a"],[2,"b"],[10,"j"]]' }, "OutOfRange", ["byDay", 2, 0], "Keys in numeric order: the order is that of the keys' canonical texts."],
    ["4.10", "keyed-map-repeat", { byDay: '[[1,"a"],[1,"b"]]' }, "OutOfRange", ["byDay", 1, 0], "A key written twice."],
    ["4.10", "keyed-map-entry", { byDay: '[[1,"a",3]]' }, "OutOfRange", ["byDay", 0], "An entry that is not a pair."],
    ["4.10", "keyed-map-object", { byDay: '{"1":"a"}' }, "WrongKind", ["byDay"], "A keyed map written as an object."],
  ].map(([clause, name, change, code, path, description]) => ({
    id: `request/reject-${name}`,
    kind: "reject",
    clause,
    method: "Catalogue.probe",
    schema: 1,
    probe: change,
    expected: { code, path },
    description,
  })),
  ...[
    ["4.7", "record-missing-field", '{"id":"i-1","price":"12.5","status":"Open"}', "MissingField", ["item", "tags"], "A record without a required field."],
    ["4.7", "record-undeclared-member", '{"colour":"red","id":"i-1","price":"12.5","status":"Open","tags":[]}', "UndeclaredMember", ["item", "colour"], "A record with a member it does not declare."],
    ["4.7", "record-array", '["i-1"]', "WrongKind", ["item"], "An array where a record is declared."],
    ["4.7", "record-nested", '{"id":"i-1","price":"12.5","status":"Open","tags":["sale","new"]}', "OutOfRange", ["item", "tags", 1], "A fault two levels down: the path names each step."],
  ].map(([clause, name, item, code, path, description]) => ({
    id: `request/reject-${name}`,
    kind: "reject",
    clause,
    method: "Catalogue.put",
    schema: 2,
    text: `{"item":${item}}`,
    expected: { code, path },
    description,
  })),
  ...[
    ["union-unknown-case", '{"$type":"Nope"}', "UnknownTag", ["filter", "$type"], "A case the union does not declare."],
    ["union-missing-tag", '{"status":"Closed"}', "MissingField", ["filter", "$type"], "A union value without its discriminator."],
    ["union-tag-kind", '{"$type":7}', "WrongKind", ["filter", "$type"], "A discriminator that is not a string."],
    ["union-undeclared-member", '{"$type":"All","status":"Open"}', "UndeclaredMember", ["filter", "status"], "A member the case does not declare, though another case does."],
    ["union-string", '"All"', "WrongKind", ["filter"], "A bare case name where a union value is declared."],
  ].map(([name, filter, code, path, description]) => ({
    id: `request/reject-${name}`,
    kind: "reject",
    clause: "4.8",
    method: "Catalogue.find",
    schema: 1,
    text: `{"filter":${filter}}`,
    expected: { code, path },
    description,
  })),
];

// --- reply ------------------------------------------------------------------------------------------

const reply = [
  {
    id: "reply/get",
    kind: "round-trip",
    clause: "5.4",
    method: "Catalogue.get",
    schema: 2,
    value: boots,
    description: "A record result: the body is the value itself, with no wrapper.",
  },
  {
    id: "reply/find",
    kind: "round-trip",
    clause: "5.4",
    method: "Catalogue.find",
    schema: 2,
    value: [boots, { id: "i-2", price: "0", status: "Closed", tags: [] }],
    description: "A list result.",
  },
  {
    id: "reply/find-empty",
    kind: "round-trip",
    clause: "5.4",
    method: "Catalogue.find",
    schema: 1,
    value: [],
    description: "An empty list result.",
  },
  {
    id: "reply/count",
    kind: "round-trip",
    clause: "5.4",
    method: "Catalogue.count",
    schema: 1,
    value: 3,
    description: "A scalar result: the body is a bare number.",
  },
  {
    id: "reply/probe",
    kind: "round-trip",
    clause: "5.4",
    method: "Catalogue.probe",
    schema: 1,
    value: odd,
    description: "A string result: the body is a bare string, escaped as section 2.4 says.",
  },
];

// --- error ------------------------------------------------------------------------------------------

const entry = (code, path, expected, message) => ({ code, expected, message, path });
const missingId = entry("MissingField", ["id"], "a member 'id'", "missing member: id");

const error = [
  ...[
    ["6.2", "refused-unknown-method", u("refused", { reason: "unknownMethod", message: "no method Catalogue.remove" }), "No such method is registered."],
    ["6.2", "refused-policy", u("refused", { reason: "policy", message: "writes are closed while the catalogue is audited" }), "The host's policy refuses the call."],
    ["6.2", "refused-approval", u("refused", { reason: "approval", message: "" }), "A person or a rule that had to approve the call did not. The message may be empty."],
    ["6.3", "decode-arguments", u("decode", { subject: "arguments", errors: [missingId] }), "The server could not read the arguments: one error."],
    ["6.3", "decode-arguments-path", u("decode", { subject: "arguments", errors: [entry("OutOfRange", ["item", "tags", 1], 'an element ordered after "sale"', '"new"')] }), "A path of member names and an index."],
    ["6.3", "decode-arguments-several", u("decode", { subject: "arguments", errors: [missingId, entry("UndeclaredMember", ["colour"], "a declared member", "undeclared member: 'colour'")] }), "A reader that does not stop at its first fault reports each, in the order it met them."],
    ["6.3", "decode-too-large", u("decode", { subject: "arguments", errors: [entry("LimitExceeded", [], "a body within the host's limit", "the body is larger than this host reads")] }), "A body past the host's size limit: LimitExceeded at the root."],
    ["6.3", "decode-every-code", u("decode", { subject: "arguments", errors: ["InvalidJson", "MissingField", "WrongKind", "UnknownTag", "OutOfRange", "UndeclaredMember", "LimitExceeded", "NotAdmitted", "SchemaFault"].map((c, i) => entry(c, ["probe", i], "", "")) }), "Every code of Appendix A, once each, in its order there. The sentences may be empty."],
    ["6.4", "rejected-user", u("rejected", { category: "user", message: "the item is already closed" }), "The method ran and refused what the caller asked."],
    ["6.4", "rejected-validation", u("rejected", { category: "validation", message: "price must not be negative" }), "The arguments were read and the method found them invalid."],
    ["6.4", "rejected-auth", u("rejected", { category: "auth", message: "the caller lacks authority 'writer'" }), "The caller is not who the method needs."],
    ["6.4", "rejected-not-found", u("rejected", { category: "notFound", message: "no item i-404" }), "The method ran and what it was asked for does not exist."],
    ["6.4", "rejected-rate-limit", u("rejected", { category: "rateLimit", message: "ten calls a minute", retryAfterSeconds: 30 }), "The caller is over the method's rate limit, and may call again after the stated seconds."],
    ["6.4", "rejected-system", u("rejected", { category: "system", message: "" }), "The host failed. The message may be empty: a host need not say why."],
    ["6.5", "transport", u("transport", { message: "the catalogue store did not answer", status: 504 }), "A server that could not reach a party beyond it, with the status that party's side gave."],
    ["6.6", "version-unsupported", u("versionUnsupported", { requested: 3, served: [1, 2] }), "The request stated a version the method does not serve."],
    ["6.6", "version-unsupported-unstated", u("versionUnsupported", { served: [2] }), "The request stated no version the server could read."],
    ["6.7", "cancelled", u("cancelled"), "The server abandoned the call."],
    ["6.7", "declined", u("declined", { message: "the caller chose not to send the item's price to the store" }), "A party asked to consent to the call said no."],
  ].map(([clause, name, value, description]) => ({ id: `error/${name}`, kind: "round-trip", clause, value, description })),
  ...[
    ["6.3", "decode-reply", u("decode", { subject: "reply", errors: [entry("MissingField", ["price"], "a member 'price'", "missing member: price")] }), "The caller could not read a reply."],
    ["6.5", "transport-no-status", u("transport", { message: "connection reset" }), "The caller never received a reply."],
  ].map(([clause, name, value, description]) => ({ id: `error/${name}`, kind: "round-trip", clause, value, callerOnly: true, description })),

  {
    id: "error/accept-unknown-member",
    kind: "accept",
    clause: "6.9",
    canonical: "error/declined",
    text: '{"$type":"declined","detail":{"asked":["price"],"at":"2026-01-01"},"message":"the caller chose not to send the item\'s price to the store","trace":"7f3a"}',
    description: "Members this version does not define are ignored, whatever they hold.",
  },
  {
    id: "error/accept-respelled",
    kind: "accept",
    clause: "6.9",
    canonical: "error/version-unsupported",
    text: '{\n  "served": [1, 2],\n  "requested": 3,\n  "$type": "versionUnsupported"\n}\n',
    description: "White space and members out of canonical order.",
  },
  {
    id: "error/accept-retry-on-other-category",
    kind: "accept",
    clause: "6.9",
    canonical: "error/rejected-user",
    text: '{"$type":"rejected","category":"user","message":"the item is already closed","retryAfterSeconds":"soon"}',
    description: "retryAfterSeconds is a member of the rateLimit category alone: on another it is ignored, whatever it holds.",
  },
  ...[
    ["not-json", "<html>502 Bad Gateway</html>", "InvalidJson", [], "A body that is not JSON."],
    ["not-an-object", '"refused"', "WrongKind", [], "A JSON value that is not an object."],
    ["missing-case", '{"message":"no"}', "MissingField", ["$type"], "An object without the discriminator."],
    ["unknown-case", '{"$type":"exploded","message":"no"}', "UnknownTag", ["$type"], "A case this version does not define."],
    ["missing-member", '{"$type":"refused","message":"no"}', "MissingField", ["reason"], "A required member that is absent."],
    ["unknown-reason", '{"$type":"refused","message":"no","reason":"mood"}', "UnknownTag", ["reason"], "A reason outside the closed set."],
    ["unknown-category", '{"$type":"rejected","category":"teapot","message":"no"}', "UnknownTag", ["category"], "A category outside the closed set."],
    ["unknown-code", '{"$type":"decode","errors":[{"code":"Bogus","expected":"","message":"","path":[]}],"subject":"arguments"}', "UnknownTag", ["errors", 0, "code"], "A code outside Appendix A."],
    ["no-errors", '{"$type":"decode","errors":[],"subject":"arguments"}', "OutOfRange", ["errors"], "A decode case that reports no error."],
    ["path-item", '{"$type":"decode","errors":[{"code":"WrongKind","expected":"","message":"","path":["a",true]}],"subject":"arguments"}', "WrongKind", ["errors", 0, "path", 1], "A path item that is neither a member name nor an index."],
    ["rate-limit-without-retry", '{"$type":"rejected","category":"rateLimit","message":"slow down"}', "MissingField", ["retryAfterSeconds"], "A rate-limit rejection that does not say when to retry."],
    ["retry-not-positive", '{"$type":"rejected","category":"rateLimit","message":"slow down","retryAfterSeconds":0}', "OutOfRange", ["retryAfterSeconds"], "A retry delay that is not positive."],
    ["status-kind", '{"$type":"transport","message":"no","status":"502"}', "WrongKind", ["status"], "A status written as a string."],
    ["status-range", '{"$type":"transport","message":"no","status":99}', "OutOfRange", ["status"], "A status that is no HTTP status."],
    ["served-empty", '{"$type":"versionUnsupported","served":[]}', "OutOfRange", ["served"], "A server that serves no version."],
    ["served-item", '{"$type":"versionUnsupported","served":[1,"2"]}', "WrongKind", ["served", 1], "A served version that is not an integer: the refusal is at the item."],
    ["errors-item", '{"$type":"decode","errors":["MissingField"],"subject":"arguments"}', "WrongKind", ["errors", 0], "An error that is not an object: the refusal is at the item."],
    ["served-order", '{"$type":"versionUnsupported","served":[2,1]}', "OutOfRange", ["served"], "Served versions out of ascending order."],
  ].map(([name, text, code, path, description]) => ({
    id: `error/reject-${name}`,
    kind: "reject",
    clause: "6.9",
    text,
    expected: { code, path },
    description,
  })),
];

// --- negotiation ------------------------------------------------------------------------------------

const negotiation = [
  {
    id: "negotiation/header",
    kind: "table",
    clause: "7.2",
    roles: ["server"],
    cases: [
      { field: "1", version: 1 },
      { field: "2", version: 2 },
      { field: "10", version: 10 },
      { field: "2147483647", version: 2147483647 },
      { field: "2147483648" },
      { field: "0" },
      { field: "02" },
      { field: "+2" },
      { field: "-2" },
      { field: "2.0" },
      { field: "2 " },
      { field: " 2" },
      { field: "2, 3" },
      { field: "2,3" },
      { field: "v2" },
      { field: "" },
      { field: "٢" },
    ],
    description:
      "Each case is a field value of the schema header, after HTTP has removed the white space around it, and the version it states. A case without a version states none.",
  },
  {
    id: "negotiation/choose",
    kind: "table",
    clause: "7.4",
    roles: ["caller"],
    cases: [
      { spoken: [1], served: [1], chosen: 1 },
      { spoken: [1, 2], served: [1, 2], chosen: 2 },
      { spoken: [1, 2, 3], served: [1, 2], chosen: 2 },
      { spoken: [3, 1], served: [1, 2], chosen: 1 },
      { spoken: [2], served: [1, 2, 3], chosen: 2 },
      { spoken: [1, 5, 9], served: [2, 5, 7, 9, 11], chosen: 9 },
      { spoken: [3], served: [1, 2] },
      { spoken: [1], served: [2] },
      { spoken: [], served: [1] },
    ],
    description:
      "Each case is the versions a caller speaks, the versions a method serves, and the version the caller sends. A case without a chosen version has none in common.",
  },
];

export const families = { contract, request, reply, error, negotiation };

/** The canonical probe document's members, as wire text, for a reject vector that changes one. */
export const probeMembers = {
  amount: '"12.25"',
  at: '"09:30:00.5"',
  big: '"9007199254740993"',
  blob: '"AQID"',
  byDay: '[[1,"a"],[10,"j"],[2,"b"]]',
  count: "-7",
  flag: "true",
  names: '{"a":"x","b":"y"}',
  pair: '["x",2]',
  ratio: "0.1",
  status: '"Open"',
  tags: '["a","b"]',
  wait: '"90s"',
};
