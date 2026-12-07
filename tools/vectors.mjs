// The corpus as models: each vector's value, or for a vector that exists to be refused or tolerated, its
// exact text. The emitter (emit.mjs) turns these into the bytes under corpus/ and into the manifest.
// A set or a keyed map is authored OUT of canonical order on purpose, so the order is the emitter's work.

import { Float, canonical } from "./canonical.mjs";
import { Flt } from "./cbor.mjs";
import { document } from "./contract.mjs";
import { canonicalDocument } from "./wire.mjs";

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

/** The fixture document with an edit: `edit` is given the methods by id, and the whole document. */
function variant(edit) {
  const d = structuredClone(document);
  edit(Object.fromEntries(d.contracts[0].methods.map((m) => [m.id, m])), d);
  return d;
}

/** The canonical fixture with `alone` and `author` written at their defaults on every method. */
const unstatedWritten = canonicalDocument(document);
for (const m of unstatedWritten.contracts[0].methods) Object.assign(m, { alone: false, author: { $type: "unstated" } });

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
  {
    id: "contract/catalogue-unstated-written",
    kind: "accept",
    clause: "3.8",
    canonical: "contract/catalogue",
    text: canonical(unstatedWritten),
    description:
      "The canonical text of contract/catalogue with alone and author written at their defaults on every method, and nothing else changed. A contract that declares neither keeps its identity.",
  },
  {
    id: "contract/catalogue-declared",
    kind: "hash",
    clause: "3.8",
    document: variant((ms) => {
      ms.put.alone = true;
      ms.get.author = { $type: "host" };
      ms.find.author = { $type: "party", name: "supplier-feed" };
    }),
    description:
      "The fixture declaration with alone on one call method and an author, the host or a named party, on two others, in canonical text. A declaration that says more has an identity of its own.",
  },
  ...[
    ["no-contract", "no contract", (ms, d) => (d.contracts = []), "A document that declares no contract."],
    ["undeclared-type", "undeclared type", (ms) => (ms.count.result = { $type: "record", name: "Tally" }), "A method whose result names a record the document does not declare."],
    ["no-authority", "no authority", (ms) => (ms.count.authority = []), "A method that declares no authority value."],
    [
      "inline-record",
      "wire member",
      (ms, d) => {
        d.records.push({ name: "Meta", fields: [{ name: "note", type: { $type: "str" }, optionality: { $type: "required" } }], inline: true });
        d.records[0].fields.push({ name: "meta", type: { $type: "record", name: "Meta" }, optionality: { $type: "required" } });
      },
      "A method reaches a record declared inline, whose fields the language writes into the object that holds it. This version gives it no wire form.",
    ],
    [
      "presence-keyed-union",
      "wire member",
      (ms, d) => {
        const filter = d.unions[0];
        filter.cases[1] = { tag: "ByTag", fields: [{ name: "tag", type: { $type: "str" }, optionality: { $type: "required" } }] };
        filter.byPresence = [
          { case: "ByStatus", key: "status" },
          { case: "ByTag", key: "tag" },
        ];
      },
      "A method reaches a union whose cases are told apart by which member is present, with no $type. This version gives it no wire form.",
    ],
    ["alone-stream", "alone beyond a call", (ms) => (ms.watch.alone = true), "A method of shape stream that declares alone: only a call goes in a batch."],
    ["author-unnamed", "unnamed author", (ms) => (ms.find.author = { $type: "party", name: "" }), "A party author with an empty name."],
  ].map(([name, fault, edit, description]) => ({
    id: `contract/reject-${name}`,
    kind: "reject",
    clause: "3.6",
    fault,
    document: variant(edit),
    description: `${description} A host refuses the whole document.`,
  })),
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
    probe: { ratio: "1.0e-1" },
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
    probe: { ratio: "100000000000000000" },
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

  // Refusals of a value (section 4): one fault each, inside an otherwise canonical document. `probe`
  // names the one member of request/probe that changes, and the wire text it changes to.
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
  {
    id: "reply/put",
    kind: "round-trip",
    clause: "5.4",
    method: "Catalogue.put",
    schema: 2,
    description:
      "The reply of a method that declares nothing: no document, so the file is empty and there is no value. A server answers 204 with no body; a caller reads it as success, as the body of a 204 and of a 200.",
  },
  {
    id: "reply/reject-empty",
    kind: "reject",
    clause: "5.7",
    method: "Catalogue.count",
    schema: 1,
    text: "",
    expected: { code: "InvalidJson", path: [] },
    description:
      "No body where the method declares a type: as the body of a 200, and as a 204, the caller refuses the reply with InvalidJson at the empty path.",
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
    ["6.7", "declined", u("declined", { message: "an item with id i-1 is already in the catalogue" }), "The method ran and answered an error of its own, in its own words, which the host passes on unclassified."],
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
    text: '{"$type":"declined","detail":{"existing":["i-1"],"at":"2026-01-01"},"message":"an item with id i-1 is already in the catalogue","trace":"7f3a"}',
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
    ["path-index-negative", '{"$type":"decode","errors":[{"code":"WrongKind","expected":"","message":"","path":["a",-1]}],"subject":"arguments"}', "OutOfRange", ["errors", 0, "path", 1], "A path index below zero: the refusal is at the item, not at path."],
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
    id: "negotiation/field-lines",
    kind: "table",
    clause: "5.6",
    roles: ["server"],
    cases: [
      { line: "Fuaran-Rpc-Schema:2", version: 2 },
      { line: "Fuaran-Rpc-Schema: 2", version: 2 },
      { line: "Fuaran-Rpc-Schema:   2   ", version: 2 },
      { line: "Fuaran-Rpc-Schema:\t2\t", version: 2 },
      { line: "Fuaran-Rpc-Schema: \t 10 \t ", version: 10 },
      { line: "Fuaran-Rpc-Schema: 2 3" },
      { line: "Fuaran-Rpc-Schema: 2 " },
      { line: "Fuaran-Rpc-Schema: 2" },
      { line: "Fuaran-Rpc-Schema: 　2" },
      { line: "Fuaran-Rpc-Schema: 2\u000b" },
      { line: "Fuaran-Rpc-Schema: " },
    ],
    description:
      "Each case is a schema field line as it arrived, and the version it states once HTTP's layer has removed the spaces and horizontal tabs around the value, and nothing else. A case without a version states none: other white space is part of the value.",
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
  {
    id: "negotiation/encoding",
    kind: "table",
    profile: "binary",
    clause: "10.5",
    roles: ["server"],
    cases: [
      { contentType: "application/json", serves: false, encoding: "json" },
      { contentType: "application/json; charset=utf-8", serves: true, encoding: "json" },
      { contentType: "application/cbor", serves: true, encoding: "binary" },
      { contentType: "Application/CBOR", serves: true, encoding: "binary" },
      { contentType: "application/cbor", serves: false, status: 415 },
      { contentType: "application/cbor; charset=utf-8", serves: true, status: 415 },
      { contentType: "application/cbor-seq", serves: true, status: 415 },
      { contentType: "text/plain", serves: true, status: 415 },
      { serves: true, status: 415 },
      { contentType: "application/cbor", accept: "application/cbor", serves: true, encoding: "binary" },
      { contentType: "application/cbor", accept: "application/*", serves: true, encoding: "binary" },
      { contentType: "application/cbor", accept: "text/html, */*;q=0.5", serves: true, encoding: "binary" },
      { contentType: "application/cbor", accept: "application/json", serves: true, status: 406 },
      { contentType: "application/cbor", accept: "application/cbor;q=0", serves: true, status: 406 },
      { contentType: "application/cbor", accept: "application/json", serves: false, status: 415 },
      { contentType: "application/json", accept: "application/cbor", serves: true, status: 406 },
      { contentType: "application/json", accept: "application/cbor, application/json", serves: true, encoding: "json" },
    ],
    description:
      "Each case is a request's Content-Type and Accept field values, whether the server serves the binary profile, and the encoding the request is read and answered in. A case with a status and no encoding is refused at check 3 (415) or check 4 (406). A case without a contentType carries no such field.",
  },
];

// --- binary -----------------------------------------------------------------------------------------
// The binary encoding (section 10). A round-trip vector is a pair: the binary document and the canonical
// text of the same value. A vector that exists to be refused gives its bytes one of four ways: `hex`,
// the bytes themselves; `raw`, parts that are each `{ hex }` or an item written in its one spelling;
// `probe`, the canonical probe document with some members' items replaced by such parts; or `item`.

const x = (n) => new Flt(n);
const m = (o) => new Map(Object.entries(o));
const valueOf = (id) => request.find((v) => v.id === id).value;
const all = m({ $type: "All" });
const bootsItem = { id: "i-1", price: "12.5", status: "Open", tags: ["new", "sale"], label: "Boots" };

const pair = (name, document, method, schema, value, clause, description, pin) => ({
  id: `binary/${name}`,
  kind: "round-trip",
  clause,
  document,
  method,
  schema,
  value,
  description,
  ...(pin ? { pin } : {}),
});

const refused = (name, document, method, schema, bytes, code, path, clause, description) => ({
  id: `binary/reject-${name}`,
  kind: "reject",
  clause,
  roles: [document === "arguments" ? "server" : "caller"],
  document,
  method,
  schema,
  ...bytes,
  expected: { code, path },
  description,
});

const unread = (name, bytes, description, code = "InvalidJson", path = []) =>
  refused(name, "arguments", "Catalogue.get", 2, bytes, code, path, "10.2", description);
const mistyped = (name, change, code, path, description) =>
  refused(name, "arguments", "Catalogue.probe", 1, { probe: change }, code, path, "10.3", description);
const misbound = (name, method, schema, item, code, path, description) =>
  refused(name, "arguments", method, schema, { item }, code, path, "10.4", description);

const binary = [
  pair("arguments-get", "arguments", "Catalogue.get", 2, { id: "i-1" }, "10.4", "One required argument: a map of one entry, keyed by the argument's name.", "a162696463692d31"),
  pair("arguments-count", "arguments", "Catalogue.count", 1, {}, "10.4", "A method that declares no argument: the arguments document is the empty map.", "a0"),
  pair("arguments-find-defaults", "arguments", "Catalogue.find", 1, { filter: u("All"), limit: 20 }, "10.4", "An omitDefault argument at its default and an optional argument that is absent: neither is written, as in the text."),
  pair("arguments-find-all", "arguments", "Catalogue.find", 2, { filter: u("ByStatus", { status: "Closed" }), limit: 50, after: "i-9" }, "10.4", "Every argument written. The entries are in the order of section 10.2 (after, limit, filter), which is not the member order of the paired text (after, filter, limit)."),
  pair("arguments-put", "arguments", "Catalogue.put", 2, { item: boots, note: "line one\nline two" }, "10.4", "A record argument with a set inside it: the set's elements are in the order of section 4.10, as in the text."),
  pair("probe", "arguments", "Catalogue.probe", 1, probe, "10.3", "One value of every scalar and collection type, in an ordinary range. The float needs all 64 bits."),
  pair("probe-low", "arguments", "Catalogue.probe", 1, valueOf("request/probe-low"), "10.3", "The lower bounds: the least int, int64 and duration, midnight, empty bytes and empty collections."),
  pair("probe-high", "arguments", "Catalogue.probe", 1, valueOf("request/probe-high"), "10.3", "The upper bounds: the greatest int, int64 and duration, and the last instant of a day."),
  pair("probe-float-half", "arguments", "Catalogue.probe", 1, { ...probe, ratio: f(1.5) }, "10.3", "A float that 16 bits hold exactly is written in 16."),
  pair("probe-float-single", "arguments", "Catalogue.probe", 1, { ...probe, ratio: f(100000) }, "10.3", "A float that 32 bits hold exactly, and 16 do not, is written in 32."),
  pair("probe-float-subnormal", "arguments", "Catalogue.probe", 1, { ...probe, ratio: f(5.960464477539063e-8) }, "10.3", "The least positive float that 16 bits hold: a subnormal there, written in 16."),
  pair("probe-float-integral", "arguments", "Catalogue.probe", 1, { ...probe, ratio: f(3) }, "10.3", "A float whose value is integral is a float item, never an integer item; its paired text is an integer token."),
  pair("probe-float-not-a-number", "arguments", "Catalogue.probe", 1, { ...probe, ratio: "NaN" }, "10.3", "Not-a-number has one spelling. Its paired text is the string of section 2.5."),
  pair("probe-float-infinity", "arguments", "Catalogue.probe", 1, { ...probe, ratio: "-Infinity" }, "10.3", "Negative infinity, written in 16 bits. Its paired text is the string of section 2.5."),
  pair("result-get", "result", "Catalogue.get", 2, boots, "10.4", "A record result: the body is the value's item, with no wrapper."),
  pair("result-find", "result", "Catalogue.find", 2, [boots, { id: "i-2", price: "0", status: "Closed", tags: [] }], "10.4", "A list result. An optional field that is absent is not written."),
  pair("result-find-empty", "result", "Catalogue.find", 1, [], "10.4", "An empty list result: the empty array.", "80"),
  pair("result-count", "result", "Catalogue.count", 1, 3, "10.4", "A scalar result: the body is one integer item.", "03"),
  pair("result-probe", "result", "Catalogue.probe", 1, odd, "10.4", "A string result: a text string holds its characters as UTF-8, with no escape."),

  // What the reader refuses before any type is consulted (section 10.2).
  unread("empty", { hex: "" }, "No bytes: there is no item."),
  unread("truncated", { hex: "a162696463692d" }, "The bytes end inside a text string."),
  unread("trailing-bytes", { hex: "a162696463692d3100" }, "One item and then another byte: a document is exactly one item."),
  unread("indefinite-length", { hex: "bf62696463692d31ff" }, "A map of indefinite length."),
  unread("head-not-shortest", { hex: "b80162696463692d31" }, "A map's count of one written in a following byte, which its head could have held."),
  unread("null", { raw: [{ hex: "a1" }, "id", { hex: "f6" }] }, "The simple value null: this encoding has no value that stands for absence."),
  unread("tag", { raw: [{ hex: "a1" }, "id", { hex: "c0" }, "i-1"] }, "A tagged item."),
  unread("map-key-kind", { raw: [{ hex: "a1" }, 1n, "i-1"] }, "A map key that is not a text string."),
  unread("map-repeat", { raw: [{ hex: "a2" }, "id", "i-1", "id", "i-1"] }, "A map that writes a key twice."),
  unread("text-not-utf8", { raw: [{ hex: "a1" }, "id", { hex: "61ff" }] }, "A text string whose bytes are not UTF-8."),
  refused("map-order", "arguments", "Catalogue.find", 2, { raw: [{ hex: "a3" }, "after", "i-9", "filter", all, "limit", 50n] }, "InvalidJson", [], "10.2", "A map whose entries are in the member order of the text and not in the order of their keys' bytes."),
  refused("integer-not-shortest", "arguments", "Catalogue.find", 2, { raw: [{ hex: "a2" }, "limit", { hex: "1805" }, "filter", all] }, "InvalidJson", [], "10.2", "The integer five written in a following byte."),
  refused("float-not-shortest", "arguments", "Catalogue.probe", 1, { probe: { ratio: { hex: "fb3ff8000000000000" } } }, "InvalidJson", [], "10.2", "The float 1.5 written in 64 bits, which 16 hold."),
  refused("negative-zero", "arguments", "Catalogue.probe", 1, { probe: { ratio: { hex: "f98000" } } }, "InvalidJson", [], "10.2", "Negative zero: zero has one spelling."),
  refused("not-a-number-payload", "arguments", "Catalogue.probe", 1, { probe: { ratio: { hex: "f97e01" } } }, "InvalidJson", [], "10.2", "A not-a-number with other bits than the one spelling."),
  unread("nesting", { raw: [{ hex: "a1" }, "id", { hex: "81".repeat(511) + "80" }] }, "One level of nesting more than the bound: the refusal is at the array that exceeds it.", "LimitExceeded", ["id", ...Array(511).fill(0)]),

  // An item of another kind or range than the type takes, and the rules of section 4 that carry over (section 10.3).
  mistyped("int-float", { count: x(1.5) }, "WrongKind", ["count"], "A float item where an int is declared."),
  mistyped("int-range", { count: 2147483648n }, "WrongKind", ["count"], "An integer outside the 32-bit range where an int is declared, as in section 4.2."),
  mistyped("float-integer", { ratio: 1n }, "WrongKind", ["ratio"], "An integer item where a float is declared: the item's kind is the type's, with no reading of one for the other."),
  mistyped("bool-integer", { flag: 1n }, "WrongKind", ["flag"], "An integer item where a bool is declared."),
  mistyped("bytes-text", { blob: "AQID" }, "WrongKind", ["blob"], "Bytes written as the text of section 4.6: bytes are a byte string here."),
  mistyped("int64-text", { big: "9007199254740993" }, "WrongKind", ["big"], "An int64 written as the text of section 4.6: an int64 is an integer item here."),
  mistyped("int64-range", { big: 9223372036854775808n }, "OutOfRange", ["big"], "An integer one past the greatest int64."),
  mistyped("time-of-day-text", { at: "09:30:00.5" }, "WrongKind", ["at"], "A time of day written as the text of section 4.6."),
  mistyped("time-of-day-range", { at: 864000000000n }, "OutOfRange", ["at"], "A count of a whole day: the last instant of a day is one less."),
  mistyped("duration-range", { wait: -9223372036854775809n }, "OutOfRange", ["wait"], "An integer one below the least duration."),
  mistyped("decimal-spelling", { amount: "12.250" }, "OutOfRange", ["amount"], "A decimal is the text of section 4.6 in a text string, and that text has one spelling."),
  mistyped("enum-case", { status: "Pending" }, "UnknownTag", ["status"], "A text string that is no case of the enumeration."),
  mistyped("tuple-arity", { pair: ["x"] }, "OutOfRange", ["pair"], "A tuple of another length."),
  mistyped("set-order", { tags: ["b", "a"] }, "OutOfRange", ["tags", 1], "A set out of the order of section 4.10."),
  mistyped("keyed-map-order", { byDay: [[1n, "a"], [2n, "b"], [10n, "j"]] }, "OutOfRange", ["byDay", 2, 0], "A keyed map in the order of its keys' numbers. The order is of the keys' canonical texts, in this encoding as in the text: 1, 10, 2."),
  mistyped("keyed-map-entry", { byDay: [[1n, "a", true]] }, "OutOfRange", ["byDay", 0], "A keyed map entry of three items."),
  mistyped("keyed-map-map", { byDay: m({ 1: "a" }) }, "WrongKind", ["byDay"], "A keyed map written as a map: it is an array of pairs."),
  mistyped("map-value", { names: m({ a: 1n }) }, "WrongKind", ["names", "a"], "A map whose value is of another kind: the refusal is at the entry's key."),

  // Refusals of the two documents (section 10.4).
  misbound("positional", "Catalogue.get", 2, ["i-1"], "WrongKind", [], "An array of arguments in declared order: arguments are bound by name."),
  misbound("missing-argument", "Catalogue.get", 2, m({}), "MissingField", ["id"], "A required argument that is absent."),
  misbound("undeclared-argument", "Catalogue.get", 2, m({ colour: "red", id: "i-1" }), "UndeclaredMember", ["colour"], "An entry that names no argument."),
  misbound("argument-kind", "Catalogue.get", 2, m({ id: Buffer.from("i-1") }), "WrongKind", ["id"], "A byte string where a str is declared."),
  misbound("constraint-length", "Catalogue.get", 2, m({ id: "" }), "OutOfRange", ["id"], "A string shorter than the argument's constraint admits."),
  misbound("constraint-int", "Catalogue.find", 1, m({ filter: all, limit: 101n }), "OutOfRange", ["limit"], "An integer above the argument's constraint."),
  misbound("union-missing-tag", "Catalogue.find", 1, m({ filter: m({}) }), "MissingField", ["filter", "$type"], "A union with no $type entry."),
  misbound("union-tag-kind", "Catalogue.find", 1, m({ filter: m({ $type: 1n }) }), "WrongKind", ["filter", "$type"], "A $type that is not a text string."),
  misbound("union-unknown-case", "Catalogue.find", 1, m({ filter: m({ $type: "Never" }) }), "UnknownTag", ["filter", "$type"], "A $type that names no case."),
  misbound("union-undeclared-member", "Catalogue.find", 1, m({ filter: m({ $type: "All", status: "Open" }) }), "UndeclaredMember", ["filter", "status"], "A field of another case."),
  misbound("record-missing-field", "Catalogue.put", 2, m({ item: m({ id: "i-1", price: "12.5", status: "Open" }) }), "MissingField", ["item", "tags"], "A record without a required field."),
  refused("result-kind", "result", "Catalogue.count", 1, { item: "3" }, "WrongKind", [], "10.4", "A text string where the result is an int."),
  refused("result-truncated", "result", "Catalogue.get", 2, { hex: "a5" }, "InvalidJson", [], "10.4", "A reply whose bytes end after a map's head."),
  refused("result-undeclared-member", "result", "Catalogue.get", 2, { item: m({ ...bootsItem, colour: "red" }) }, "UndeclaredMember", ["colour"], "10.4", "A record result with an entry that names no field."),
];


// --- batch, stream, job (sections 11 to 13) ----------------------------------------------------------

const bootsText = '{"id":"i-1","label":"Boots","price":"12.5","status":"Open","tags":["new","sale"]}';
const both = ["caller", "server"];
const batchReject = (name, text, code, path, description) => ({
  id: `batch/reject-request-${name}`,
  kind: "reject",
  document: "batch",
  roles: ["server"],
  clause: "11.2",
  text,
  expected: { code, path },
  description,
});
const countCall = '{"arguments":{},"method":"Catalogue.count","schema":1}';
const replyMethods = ["Catalogue.get", "Catalogue.count"];
const replyReject = (name, text, code, path, description) => ({
  id: `batch/reject-reply-${name}`,
  kind: "reject",
  document: "replies",
  methods: replyMethods,
  roles: ["caller"],
  clause: "11.5",
  text,
  expected: { code, path },
  description,
});
const refusedCall = { case: "refused", fields: { message: "", reason: "unknownMethod" } };
const argumentsFault = (code, path) => ({
  case: "decode",
  fields: { errors: [{ code, expected: "", message: "", path }], subject: "arguments" },
});

const batch = [
  {
    id: "batch/request-three",
    kind: "round-trip",
    document: "batch",
    roles: both,
    clause: "11.2",
    value: {
      calls: [
        { method: "Catalogue.get", schema: 2, arguments: { id: "i-1" }, key: "n0Qz7.1.4.0" },
        { method: "Catalogue.count", schema: 2, arguments: {} },
        { method: "Catalogue.put", schema: 2, arguments: { item: boots }, key: "n0Qz7.1.4.2" },
      ],
    },
    description:
      "Three calls in one batch, in the order they run: a read with a key, a read without one, and a write with its own key. Each call states its own schema version.",
  },
  {
    id: "batch/request-one",
    kind: "round-trip",
    document: "batch",
    roles: both,
    clause: "11.2",
    value: { calls: [{ method: "Catalogue.find", schema: 1, arguments: { filter: u("All"), limit: 20 }, key: "k-1" }] },
    description: "A batch of one call: a batch like any other. Its arguments document leaves the default limit out.",
  },
  batchReject("not-object", "[]", "WrongKind", [], "A batch that is an array of calls, not an object."),
  batchReject("undeclared", `{"calls":[${countCall}],"version":1}`, "UndeclaredMember", ["version"], "A batch with a member beside calls."),
  batchReject("calls-missing", "{}", "MissingField", ["calls"], "A batch with no calls member."),
  batchReject("empty", '{"calls":[]}', "OutOfRange", ["calls"], "A batch of no call."),
  batchReject(
    "too-long",
    `{"calls":[${Array(33).fill(countCall).join(",")}]}`,
    "LimitExceeded",
    ["calls"],
    "A batch of 33 calls, one past the bound every host reads.",
  ),
  batchReject("call-kind", '{"calls":["Catalogue.count"]}', "WrongKind", ["calls", 0], "A call that is a string, not an object."),
  batchReject("method-missing", '{"calls":[{"arguments":{},"schema":1}]}', "MissingField", ["calls", 0, "method"], "A call that names no method."),
  batchReject(
    "method-name",
    '{"calls":[{"arguments":{},"method":"Catalogue/count","schema":1}]}',
    "OutOfRange",
    ["calls", 0, "method"],
    "A method written as a route, not as a method's name.",
  ),
  batchReject(
    "schema",
    '{"calls":[{"arguments":{},"method":"Catalogue.count","schema":0}]}',
    "OutOfRange",
    ["calls", 0, "schema"],
    "A schema version of zero.",
  ),
  batchReject(
    "key",
    '{"calls":[{"arguments":{},"key":"two words","method":"Catalogue.count","schema":1}]}',
    "OutOfRange",
    ["calls", 0, "key"],
    "A key holding a space, which no key holds.",
  ),
  batchReject(
    "call-undeclared",
    '{"calls":[{"arguments":{},"method":"Catalogue.count","route":"Catalogue/count","schema":1}]}',
    "UndeclaredMember",
    ["calls", 0, "route"],
    "A call with a member the batch does not define.",
  ),
  {
    id: "batch/calls",
    kind: "table",
    roles: ["server"],
    clause: "11.3",
    cases: [
      { call: { arguments: { id: "i-1" }, method: "Catalogue.get", schema: 2 }, arguments: { id: "i-1" } },
      { call: { arguments: { filter: { $type: "All" } }, method: "Catalogue.find", schema: 1 }, arguments: { filter: u("All"), limit: 20 } },
      { call: { arguments: { filter: { $type: "All" } }, method: "Catalogue.watch", schema: 1 }, error: refusedCall },
      { call: { arguments: {}, method: "Catalogue.export", schema: 1 }, error: refusedCall },
      { call: { arguments: {}, method: "Catalogue.remove", schema: 1 }, error: refusedCall },
      { call: { arguments: {}, method: "Inventory.count", schema: 1 }, error: refusedCall },
      {
        call: { arguments: { item: { id: "i-2", price: "0", status: "Closed", tags: [] } }, method: "Catalogue.put", schema: 1 },
        error: { case: "versionUnsupported", fields: { requested: 1, served: [2] } },
      },
      { call: { arguments: {}, method: "Catalogue.get", schema: 2 }, error: argumentsFault("MissingField", ["id"]) },
      { call: { arguments: ["i-1"], method: "Catalogue.get", schema: 2 }, error: argumentsFault("WrongKind", []) },
      { call: { arguments: { all: true }, method: "Catalogue.count", schema: 1 }, error: argumentsFault("UndeclaredMember", ["all"]) },
    ],
    description:
      "How a server answers each call of a batch it has read: the arguments it runs the call with, or the envelope it answers instead. A method of shape stream or job, or one the contract does not declare, is refused; a version the method does not serve is unsupported; arguments that do not read are refused as a call's would be.",
  },
  {
    id: "batch/reply-three",
    kind: "round-trip",
    document: "replies",
    methods: ["Catalogue.get", "Catalogue.put", "Catalogue.count"],
    roles: both,
    clause: "11.5",
    value: {
      replies: [
        u("result", { value: boots }),
        u("done"),
        u("error", { error: u("rejected", { category: "rateLimit", message: "", retryAfterSeconds: 30 }) }),
      ],
    },
    description: "The reply to three calls, in their order: a result, a write that answers nothing, and a call that failed with its own envelope.",
  },
  replyReject("not-object", "[]", "WrongKind", [], "A batch reply that is an array of replies, not an object."),
  replyReject(
    "length",
    `{"replies":[{"$type":"result","value":${bootsText}}]}`,
    "OutOfRange",
    ["replies"],
    "One reply to two calls: a short reply pairs no call with its answer.",
  ),
  replyReject(
    "case",
    '{"replies":[{"$type":"ok"},{"$type":"result","value":3}]}',
    "UnknownTag",
    ["replies", 0, "$type"],
    "A reply of a case the batch reply does not define.",
  ),
  replyReject(
    "value-missing",
    '{"replies":[{"$type":"result"},{"$type":"result","value":3}]}',
    "MissingField",
    ["replies", 0, "value"],
    "A result with no value.",
  ),
  replyReject(
    "value",
    `{"replies":[{"$type":"result","value":${bootsText}},{"$type":"result","value":"3"}]}`,
    "WrongKind",
    ["replies", 1, "value"],
    "A string where the second call's result is an int: that call's fault, at its path inside the reply.",
  ),
  replyReject(
    "error",
    `{"replies":[{"$type":"result","value":${bootsText}},{"$type":"error","error":{"$type":"refused","message":""}}]}`,
    "MissingField",
    ["replies", 1, "error", "reason"],
    "An envelope that does not read: a refused with no reason.",
  ),
];

const RS = "\u001e";
const frame = (text) => `${RS}${text}\n`;
const streamReject = (name, text, code, path, description) => ({
  id: `stream/reject-${name}`,
  kind: "reject",
  document: "stream",
  method: "Catalogue.watch",
  schema: 1,
  roles: ["caller"],
  clause: "12.4",
  text,
  expected: { code, path },
  description,
});
const handle = "jQ7xL2r9mWvBn4KtZp0sYd";
const exported = "504b0304";

const stream = [
  {
    id: "stream/items",
    kind: "round-trip",
    document: "stream",
    method: "Catalogue.watch",
    schema: 1,
    roles: both,
    clause: "12.3",
    value: [
      u("item", { id: 0, value: boots }),
      u("item", { id: 1, value: { id: "i-2", price: "0", status: "Closed", tags: [] } }),
      u("end", { id: 2 }),
    ],
    description: "Two results of a stream and its end. Each frame's id is its position, and the end frame's id is the number of items.",
  },
  {
    id: "stream/empty",
    kind: "round-trip",
    document: "stream",
    method: "Catalogue.watch",
    schema: 1,
    roles: both,
    clause: "12.3",
    value: [u("end", { id: 0 })],
    description: "A stream with no result: one end frame.",
  },
  {
    id: "stream/error",
    kind: "round-trip",
    document: "stream",
    method: "Catalogue.watch",
    schema: 1,
    roles: both,
    clause: "12.3",
    value: [u("item", { id: 0, value: boots }), u("error", { error: u("cancelled"), id: 1 })],
    description: "A stream the server abandoned after one result: an error frame carrying the envelope cancelled.",
  },
  streamReject("not-framed", '{"$type":"end","id":0}\n', "InvalidJson", [0], "A frame with no record separator before it."),
  streamReject("frame-text", frame('{"$type":"end"'), "InvalidJson", [0], "A frame whose text is not a JSON text."),
  streamReject("case", frame('{"$type":"done","id":0}'), "UnknownTag", [0, "$type"], "A frame of a case the stream does not define."),
  streamReject(
    "id",
    frame(`{"$type":"item","id":0,"value":${bootsText}}`) + frame('{"$type":"end","id":5}'),
    "OutOfRange",
    [1, "id"],
    "An end frame whose id is not its position.",
  ),
  streamReject(
    "value",
    frame('{"$type":"item","id":0,"value":{"id":"i-1"}}') + frame('{"$type":"end","id":1}'),
    "MissingField",
    [0, "value", "price"],
    "An item whose value is not a result: a record without its required fields.",
  ),
  streamReject(
    "error",
    frame('{"$type":"error","error":{"$type":"never"},"id":0}'),
    "UnknownTag",
    [0, "error", "$type"],
    "An error frame whose envelope is of no case.",
  ),
  streamReject(
    "after-end",
    frame('{"$type":"end","id":0}') + frame('{"$type":"end","id":1}'),
    "OutOfRange",
    [1],
    "A frame after the terminal frame.",
  ),
  streamReject(
    "unterminated",
    frame(`{"$type":"item","id":0,"value":${bootsText}}`),
    "MissingField",
    [1],
    "A body that ends after an item with no terminal frame: the connection ended early.",
  ),
  {
    id: "stream/watch",
    kind: "round-trip",
    document: "watch",
    method: "Catalogue.export",
    schema: 1,
    profile: "jobs",
    roles: both,
    clause: "13.5",
    value: [
      u("item", { id: 0, value: u("queued", { handle }) }),
      u("item", { id: 1, value: u("running", { handle, progress: f(0.5) }) }),
      u("item", { id: 2, value: u("succeeded", { handle, result: exported }) }),
      u("end", { id: 3 }),
    ],
    description: "The watch of a job: its state as it stands, each change, the terminal state, and the end of the watch.",
  },
];

const jobDoc = (name, value, description) => ({
  id: `job/${name}`,
  kind: "round-trip",
  document: "job",
  method: "Catalogue.export",
  schema: 1,
  roles: both,
  clause: "13.3",
  value,
  description,
});
const jobReject = (name, text, code, path, description) => ({
  id: `job/reject-${name}`,
  kind: "reject",
  document: "job",
  method: "Catalogue.export",
  schema: 1,
  roles: ["caller"],
  clause: "13.3",
  text,
  expected: { code, path },
  description,
});
const handleReject = (name, text, code, path, description) => ({
  id: `job/reject-handle-document-${name}`,
  kind: "reject",
  document: "handle",
  roles: ["server"],
  clause: "13.4",
  text,
  expected: { code, path },
  description,
});

const job = [
  jobDoc("queued", u("queued", { handle }), "A job that has not begun."),
  jobDoc("running", u("running", { handle }), "A job that has begun, saying nothing of its progress."),
  jobDoc("running-progress", u("running", { handle, progress: f(0.25) }), "A job a quarter done."),
  jobDoc("succeeded", u("succeeded", { handle, result: exported }), "A job that ended with its result, at the method's result type."),
  jobDoc(
    "failed",
    u("failed", { error: u("rejected", { category: "system", message: "the store did not answer" }), handle }),
    "A job that ended without a result, with the envelope that says why.",
  ),
  jobReject("not-object", '"j1"', "WrongKind", [], "A job document that is a bare handle."),
  jobReject("state", '{"$type":"paused","handle":"j1"}', "UnknownTag", ["$type"], "A state the job document does not define."),
  jobReject("handle-missing", '{"$type":"queued"}', "MissingField", ["handle"], "A job document with no handle."),
  jobReject("handle", '{"$type":"queued","handle":"j/1"}', "OutOfRange", ["handle"], "A handle holding a solidus, which no handle holds."),
  jobReject("progress", '{"$type":"running","handle":"j1","progress":1.5}', "OutOfRange", ["progress"], "A progress above 1."),
  jobReject("result-missing", '{"$type":"succeeded","handle":"j1"}', "MissingField", ["result"], "A job that succeeded with no result, though its method declares one."),
  jobReject("result", '{"$type":"succeeded","handle":"j1","result":3}', "WrongKind", ["result"], "A result that is a number where the method's result is bytes."),
  jobReject(
    "error",
    '{"$type":"failed","error":{"$type":"rejected","message":""},"handle":"j1"}',
    "MissingField",
    ["error", "category"],
    "A failed job whose envelope does not read: a rejected with no category.",
  ),
  {
    id: "job/handle",
    kind: "round-trip",
    document: "handle",
    roles: both,
    clause: "13.4",
    value: { handle },
    description: "The handle document a watch sends.",
  },
  handleReject("missing", "{}", "MissingField", ["handle"], "A handle document with no handle."),
  handleReject("undeclared", `{"handle":"j1","method":"Catalogue.export"}`, "UndeclaredMember", ["method"], "A handle document with a member beside the handle."),
];

export const families = { contract, request, reply, error, negotiation, binary, batch, stream, job };
