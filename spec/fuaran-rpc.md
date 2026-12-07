# The Fuaran.RPC specification

Specification version: `0.4.0`

This document specifies Fuaran.RPC: how a method declared once in a contract document is called over HTTP,
what bytes cross, and what each side does when a call cannot be served. It is written to be implemented from
the text alone. The corpus in [`../corpus`](../corpus) is the oracle that holds an implementation to it: where
the text and a vector appear to disagree, that is a defect in this repository, and neither an implementation's
behaviour nor its source settles it.

## 1 Scope and conventions

### 1.1 What this specifies

- The **contract document**: the data that declares a contract and its methods, and how its identity is
  computed (section 3).
- The **value encodings**: the one JSON spelling of a value of each type a method may take or answer
  (sections 2 and 4).
- The **HTTP binding** of a call: the route, the request, the reply (section 5).
- The **error envelope**: the closed set of ways a call fails, as one document (section 6).
- **Version negotiation**: how a caller states the schema version it speaks and what a server answers when
  it does not serve that version (section 7).
- **Conformance**: the profiles a host may claim, and the corpus that decides a claim (section 8).
- **The binary encoding**: a second encoding of a call's arguments and result, for a caller that asks for it
  (section 10). It is a profile of its own, and a host of the core profile implements none of it.
- **Batches, streams and jobs**: several calls in one request (section 11), the wire of a method of shape
  `stream` (section 12) and of a method of shape `job` (section 13). Each is a profile of its own, and a host
  of the core profile implements none of them.

It does not specify who a caller is or how it proves that, what a host's policy admits, or how a host stores
or records anything. Those are the host's.

### 1.2 Key words and terms

MUST, MUST NOT, SHOULD, MAY and their kin are used as RFC 2119 and RFC 8174 define them, and only in
capitals.

- A **host** is a program that implements this specification.
- A **caller** is the side that sends a request; a **server** is the side that answers it. They are the two
  **roles** of section 8.
- A **method** is one operation a contract declares. Its **shape** is `call`, `stream` or `job`. Section 5 gives
  the wire of shape `call`, section 12 that of shape `stream` and section 13 that of shape `job`.
- A **document** is a JSON text. Its **canonical text** is the one spelling section 2 gives it.
- A **path** is a list of member names and array indices that locates a value inside a document, outermost
  first. The empty path is the document itself.

### 1.3 Four version numbers

Four numbers are called a version, and they move for different reasons. A host MUST NOT read one as another.

| Number | Where it is written | What a change to it means |
|---|---|---|
| The specification version | The head of this document; `specificationVersion` in the manifest | This text or the corpus changed (Appendix B). |
| A schema version | A method's `serves`; the `Fuaran-Rpc-Schema` header | The wire form of a method's arguments or result changed (section 7). |
| The document encoding version | The contract document's `version` member | The encoding of contract documents themselves changed. This specification reads `1`. |
| The manifest format version | `formatVersion` in the manifest | The layout of the manifest changed (section 8.5). |

## 2 Canonical text

Every document this specification defines has exactly one canonical text. A host MUST write canonical text
wherever it writes a contract document, an arguments document, a result or an error envelope. What a host
accepts when it reads is section 2.6.

### 2.1 Bytes

Canonical text is UTF-8 with no byte order mark. It holds no white space outside strings and ends with the
last byte of the value: there is no trailing line feed.

### 2.2 Values

A document is built from objects, arrays, strings, numbers, `true` and `false`. There is no `null` in any
document: a value that is absent is a member that is not written.

### 2.3 Member order

The members of an object are written in ascending order of their names, compared as sequences of UTF-16 code
units. A name appears once in an object. The rule applies to every object at every depth.

This is not the order of section 4.10, which compares code points. The two differ exactly where one name
holds a character above U+FFFF and the other a character from U+E000 to U+FFFF at the first place they
differ; `request/probe-high` (section 4) holds both orders in one document.

### 2.4 Strings

A string is written between quotation marks with exactly these escapes:

| Character | Written |
|---|---|
| U+0022, the quotation mark | `\"` |
| U+005C, the backslash | `\\` |
| U+0000 to U+001F | `\u00` and two lower-case hexadecimal digits |

Every other character is written as itself, in UTF-8: the solidus, U+007F, U+2028 and characters above
U+FFFF included. The two-character escapes `\n`, `\t`, `\r`, `\b` and `\f` are never written. A string that
holds an unpaired surrogate has no UTF-8 bytes, so it has no canonical text and is not a value.

### 2.5 Numbers

An **integer** is a value from -2147483648 to 2147483647. It is written in decimal digits with a leading `-`
when negative, no `+`, no leading zero, no fraction and no exponent. Zero is `0`.

A **float** is an IEEE 754 double. A finite float is written from the shortest sequence of decimal digits that
reads back as the same double. Let those digits be `d1 d2 ... dn` and let `e` be the decimal exponent, so that
the value is `d1.d2...dn` times ten to the power `e`:

- When `e` is from -4 to 16, fixed notation: the digits with the decimal point placed by `e`, zeros added
  where the digits run out, no point when nothing follows it, and `0.` before a value below one.
  `0.1`, `-2.5`, `0.0001`, `1234567890123456`, `10000000000000000`.
- Otherwise, exponent notation: `d1`, then a point and the remaining digits when there are any, then `E`, a
  sign that is always written, and the exponent in at least two digits. `1E+17`, `1E-05`, `1.5E-07`,
  `1.7976931348623157E+308`.
- Zero is `0`, whatever its sign. A negative value has a leading `-`.

A float whose value is integral is therefore written as an integer token, and the declared type, not the
token, says it is a float. A float that is not finite is written as one of the three strings `"NaN"`,
`"Infinity"` and `"-Infinity"`.

### 2.6 Reading

A host reads more spellings than it writes, and refuses anything that could be read two ways. A host MUST read
a text that differs from canonical text only in:

- white space (space, horizontal tab, line feed, carriage return) between tokens;
- the order of an object's members;
- the escapes of a string: any escape RFC 8259 allows, with hexadecimal digits in either case;
- the spelling of a float: any number token RFC 8259 allows, but for the two the next list refuses.

A host MUST refuse, with the code `InvalidJson` at the empty path:

- bytes that are not UTF-8, a byte order mark, and a text that is not one JSON value by RFC 8259;
- `null`, anywhere;
- an object that writes a member name twice;
- a number token whose nearest double is not finite;
- an integer token (one with no fraction and no exponent) whose magnitude is above 2^53, unless the token is
  the canonical text of the double it names. `10000000000000000` is read; `100000000000000000` is not,
  because the canonical text of that double is `1E+17`.

An integer token inside the integer range of section 2.5 is an integer, and is also read where a float is
declared. An integer token outside that range is a float. A token with a fraction or an exponent is a float
whatever its value: `7.0` is not an integer.

An escape that names an unpaired surrogate is read as U+FFFD.

Arrays and objects nest at most 512 deep, counting the outermost as one. A host MUST read a document nested
that deep and MUST refuse a deeper one with the code `LimitExceeded`, at the path of the first array or object
that exceeds the bound.

A text that is read this way has exactly one canonical text. The rules above are a fact about reading: a host
never writes anything but canonical text.

Corpus: `request/accept-put-respelled` is read; `request/reject-truncated`, `request/reject-null`,
`request/reject-repeated-member`, `request/reject-trailing-comma`, `request/reject-trailing-text`,
`request/reject-byte-order-mark`, `request/reject-control-character`, `request/reject-leading-zero`,
`request/reject-integer-past-2-53` and `request/reject-nesting` are refused.

## 3 The contract document

### 3.1 The document

A **contract document** is an interface-definition artefact: one JSON object that declares a vocabulary of
types and, in its `contracts` member, one or more contracts. The artefact is the data of an interface
definition language whose reference is the published `Fuaran.Core.Idl` package; this section states every
member this specification reads. The members it does not read (`kinds`, `nodeFields`, `defaults`, `harden`,
and the members of a record or a union beyond those of section 3.5) belong to that language. They are part
of the document and of its identity, a host carries them unchanged, and nothing in this specification depends
on what they say.

| Member | Holds |
|---|---|
| `version` | The document encoding version: `1`. |
| `contracts` | The contracts (section 3.2). Not empty in a contract document. |
| `records`, `enums`, `unions` | The declared types the contracts' methods use (section 3.5). |
| `kinds`, `nodeFields`, `defaults`, `harden` | Not read by this specification. |

Two members of a method, `alone` and `author` (section 3.3), are this specification's own: the language's
reference does not declare them in this version, and a reader built on it does not read a document that writes
them. A host reads them itself, and reads the rest of the document as the language does. Each has a default that
is never written (section 3.7), so a document that declares neither is a document of the language exactly as
before, with the identity it had (section 3.8).

### 3.2 A contract

| Member | Holds | When absent |
|---|---|---|
| `name` | The contract's name: an identifier (section 3.9), unique in the document. | Never absent. |
| `methods` | The contract's methods (section 3.3). | Never absent. |
| `doc` | What the contract is for. | No description. |

### 3.3 A method

A method declares everything a caller and a server need to agree on. Each member is declared once, here, and
nowhere else.

| Member | Holds | When absent |
|---|---|---|
| `id` | The method's id: an identifier, unique in its contract. | Never absent. |
| `arguments` | The arguments, in declared order (section 3.4). May be empty. | Never absent. |
| `result` | The type of the answer (section 3.5), or `{"$type":"nothing"}` for a method that answers nothing. | Never absent. |
| `shape` | `"call"`: one request, one answer. `"stream"`: the result any number of times, in order. `"job"`: an acknowledgement at once and the result when the work ends. | `"call"` |
| `effect` | The effect class: `{"host": H, "determinism": D}`. `H` is `"pure"` (touches nothing), `"readsHost"` (reads the host's state) or `"writesHost"` (changes it). `D` is `"deterministic"`, or the factors the answer depends on beyond its arguments, from `clock`, `random` and `network`, in that order, joined by `+`. | Never absent. |
| `destination` | `true` when a call hands what it is given to a party beyond the host that runs it. | `false` |
| `readPolicy` | `{"$type":"unstated"}`; `{"$type":"cached","seconds":n}`: an answer may be reused for `n` seconds; or `{"$type":"invalidates","methods":[...]}`: a successful call makes earlier answers of the named methods of this contract stale. | Unstated. |
| `idempotent` | `true` when calling the method twice with the same arguments has the effect of calling it once. | `false` |
| `authority` | What a caller must hold to call the method: a non-empty array of strings. A caller needs every one. The values are the host's; this specification reads none of them. | Never absent. |
| `record` | `{"arguments": bool, "result": bool}`: what a host may keep of a call. | Neither may be kept. |
| `auditKind` | A string a host files a record of the call under. The value is the host's. | No audit kind. |
| `rateLimit` | `{"calls": n, "seconds": n}`: at most `calls` calls in any window of `seconds` seconds. Whose calls are counted together is the host's. | No limit declared. |
| `serves` | The schema versions the method serves (section 7.1): a non-empty array of positive integers. | Never absent. |
| `alone` | `true` when every call of the method is sent alone, and never in a batch (section 11.8). | `false` |
| `author` | Whose content the method's answer is. `{"$type":"unstated"}`: the contract does not say, and it is the host's to say. `{"$type":"host"}`: the host's own: what it computed, holds or decided. `{"$type":"party","name":s}`: content a party beyond the host supplied, which the host passes on; `s` names that party, and the value is the host's, as `authority`'s are. | Unstated. |
| `doc` | What the method does. | No description. |

A member whose third column names a default is written only when its value is not that default
(section 3.7).

`alone` and `author` say something about a call that its other members do not, and neither changes what crosses
the wire. `alone` binds a caller of the profile `batching`, which keeps the method's calls out of its batches; a
server answers a call of the method in a batch as it would answer it alone. `author` says who wrote what the
answer carries, for whoever records it, shows it or hands it on: a host's policy may treat content the host wrote
and content it passed on differently, and a reply that carries another party's words is not the host's word. It
does not say how far that content may be trusted, which is the host's to judge.

### 3.4 An argument

| Member | Holds | When absent |
|---|---|---|
| `name` | The argument's name: an identifier, unique in its method. It is the address a caller binds the value at (section 5.3). | Never absent. |
| `type` | The argument's type (section 3.5). | Never absent. |
| `optionality` | `{"$type":"required"}`; `{"$type":"optional"}`: the argument may be left out, and its absence is information; or `{"$type":"omitDefault","default":L}`: the argument may be left out, and then its value is the literal `L`. | Never absent. |
| `constraint` | A bound on a scalar argument, both ends inclusive: `{"$type":"intBetween","min":a,"max":b}` on an `int`; `{"$type":"floatBetween","min":a,"max":b}` on a `float`, both bounds finite; `{"$type":"lengthBetween","min":a,"max":b}` on a `str`, counting UTF-16 code units. | No constraint. |
| `doc` | What the argument is. | No description. |

A literal `L` is written in the interface definition language's literal form. For the scalar types that is
`{"$type":"str","value":s}`, `{"$type":"int","value":n}`, `{"$type":"float","value":x}`,
`{"$type":"bool","value":b}` and `{"$type":"enum","case":c}`. Whether an argument's value is its default is
decided on canonical text: the value is the default when the canonical text of the value, encoded at the
argument's type, equals the canonical text of the default encoded at that type.

### 3.5 Types

A type is written as an object tagged by `$type`. Section 4 gives each type's values.

| Type object | Is |
|---|---|
| `{"$type":"str"}` | A string. |
| `{"$type":"int"}` | A 32-bit integer. |
| `{"$type":"float"}` | A double. |
| `{"$type":"bool"}` | A boolean. |
| `{"$type":"int64"}` | A 64-bit integer. |
| `{"$type":"decimal"}` | A decimal number of any precision. |
| `{"$type":"bytes"}` | A sequence of bytes. |
| `{"$type":"timeOfDay"}` | A time of day, to 100 nanoseconds, with no date and no offset. |
| `{"$type":"duration"}` | A signed length of time, to 100 nanoseconds. |
| `{"$type":"enum","name":N}` | The enumeration `N` of the document's `enums`. |
| `{"$type":"record","name":N}` | The record `N` of the document's `records`. |
| `{"$type":"union","name":N,"args":[]}` | The union `N` of the document's `unions`. |
| `{"$type":"list","of":T}` | A list of `T`. |
| `{"$type":"tuple","of":[T1,T2,...]}` | A tuple: two components or more, one of each type, in order. |
| `{"$type":"map","values":T}` | A map from strings to `T`. |
| `{"$type":"keyedMap","keys":K,"values":T}` | A map from `K` to `T`, where `K` is orderable and not `str`. |
| `{"$type":"set","of":T}` | A set of `T`, where `T` is orderable. |

An **orderable** type is `str`, `int`, `int64`, `bool`, an enumeration, `decimal`, `bytes`, `timeOfDay`,
`duration`, or a tuple of orderable types.

An enumeration is `{"name":N,"cases":[c1,c2,...]}`: its cases are strings, and a value is one of them. A
record is `{"name":N,"fields":[...]}`. A union is `{"name":N,"params":[],"cases":[{"tag":t,"fields":[...]},...]}`.
A field is `{"name":n,"type":T,"optionality":O}` with the optionalities of section 3.4. A union or a record
that takes type parameters, and the types `json` and `node`, are the interface definition language's; a
method that uses one is outside the corpus of this version.

These members are the whole of a type's wire form in this specification. The language can declare more of a
type, and some of what it declares changes how a value is written or read: a record declared `inline` writes its
fields as members of the object that holds it, with no object of its own; a union declared `byPresence` tells its
cases apart by which members are present, with no `$type`; a union's `tagRule` writes a tag other than the case's
name, and its `transparentCase` writes one case bare; a case's `hosted` hands its members to a codec the host
writes; a field's or an enumeration's `aliases` read spellings other than the name; a field's `presence` leaves
a member out by what another member holds; and the document's `wire` tags unions by another member than
`$type`. This version gives none of these a wire form, and a method that would need one is not well-formed
(section 3.6).

A type that a method **reaches** is a type of one of its arguments or of its result, or a type that a type it
reaches names: the type of a field of a record or of a case of a union, the items of a list, a set, a tuple or a
map, and the keys of a keyed map.

### 3.6 Well-formedness

A contract document is **well-formed** when all of these hold. A host MUST NOT register a method from a
document that is not well-formed.

- Every contract name, method id and argument name is an identifier (section 3.9) and is declared once in its
  scope.
- Every method declares at least one authority value; each is non-empty, well-formed text, listed once.
- Every method serves at least one version; each is a positive integer, listed once.
- A method of shape `stream` declares a result and no read policy.
- A method that writes (`"host":"writesHost"`) declares no cache lifetime; a cache lifetime is positive.
- An invalidation names at least one method, each once, each a method of the same contract.
- A rate limit's count and window are positive. An audit kind is non-empty, well-formed text.
- Every type a method names is declared, has a wire form and admits at least one value.
- No type a method reaches declares a member of section 3.5's list that changes a wire form (`inline`,
  `byPresence`, `tagRule`, `transparentCase`, `hosted`, `aliases`, `presence`), and the document declares no
  `wire`.
- A constraint fits its argument's type and admits at least one value. A declared default is a value of the
  argument's type and lies inside its constraint.
- A method that declares `alone` is of shape `call`: only a call goes in a batch.
- An `author` of `{"$type":"party"}` names the party with non-empty, well-formed text.
- Every description is well-formed text.

A host that is given a document it may not register a method from refuses the whole document. How it reports
that is its own: a refusal of a contract document does not cross the wire, so this version gives it no code and
no path.

Corpus: `contract/reject-no-contract`, `contract/reject-undeclared-type`, `contract/reject-no-authority`,
`contract/reject-inline-record`, `contract/reject-presence-keyed-union`, `contract/reject-alone-stream` and
`contract/reject-author-unnamed` are refused.

### 3.7 Canonical order

The canonical text of a contract document is its canonical text by section 2 with its collections in this
order:

- **Sets, sorted.** `contracts`, `records`, `enums` and `unions` by `name`; a contract's `methods` by `id`; a
  method's `authority` and the `methods` of an `invalidates` read policy by value; all compared as sequences
  of UTF-16 code units. A method's `serves` ascending by number. `kinds` by `tag`, and `defaults` by `kind`
  and then `field`.
- **Sequences, as authored.** A method's `arguments`, a record's and a case's `fields`, an enumeration's and
  a union's `cases`, and a tuple's `of`.

A method member that section 3.3 gives a default is not written at that default: `"shape":"call"`,
`"destination":false`, `"idempotent":false`, `"readPolicy":{"$type":"unstated"}`,
`"record":{"arguments":false,"result":false}`, `"alone":false` and `"author":{"$type":"unstated"}` are left
out. Every other member is written.

### 3.8 Identity

The **identity of a contract document** is the string `sha256:` followed by the lower-case hexadecimal SHA-256
digest of the bytes of its canonical text.

Identity belongs to the declaration, not to a spelling of it. A host that is given a contract document in
another spelling (white space, another member order, sets out of order, a default written out) MUST compute
the identity over the canonical text it would write for the same declaration, never over the bytes it was
given. A document is published as its canonical text, so that the digest of the published file is the
identity.

The **identity of a contract** is the pair of its document's identity and its name, written
`<name>@<document identity>`: `Catalogue@sha256:...`. One digest covers the whole document, descriptions
included: any change to any declaration in it is a new identity.

Corpus: `contract/catalogue` is a contract document in canonical text, and the manifest records its identity;
`contract/catalogue-respelled` is the same declaration in another spelling and has the same identity;
`contract/catalogue-unstated-written` is the same declaration with `alone` and `author` written at their
defaults on every method, and has the same identity; `contract/catalogue-declared` declares both, in canonical
text, and has an identity of its own.

### 3.9 Names

An **identifier** is an ASCII letter or `_`, then ASCII letters, digits and `_`.

A method's **name** is `<contract>.<method>`: the contract's name, a full stop, the method's id. Neither half
holds a full stop, so two methods share a name exactly when they are one method.

## 4 Values

This section gives the one canonical spelling of a value of each type, what a host reads, and the refusal it
gives for anything else. Refusals are section 4.13. Every rule here applies equally to an argument, a result
and a value nested inside either.

Corpus: `request/probe`, `request/probe-low` and `request/probe-high` each hold one value of every type in
this section.

### 4.1 `str`

A JSON string (section 2.4). Any other JSON value is refused `WrongKind`.

### 4.2 `int`

An integer (section 2.5). A host reads an integer token in the 32-bit range. Every other JSON value is
refused `WrongKind`, including a number with a fraction or an exponent whose value is integral, and an
integer token outside the range.

Corpus: `request/reject-int-fraction`, `request/reject-int-range`.

### 4.3 `float`

A float (section 2.5): a number token, or one of the three strings `"NaN"`, `"Infinity"` and `"-Infinity"`.
Any other JSON value, another string included, is refused `WrongKind`.

Corpus: `request/probe-float-integral`, `request/probe-float-not-a-number` and
`request/probe-float-large-integral` are canonical; `request/accept-probe-float-spellings` is read;
`request/reject-float-string` is refused.

### 4.4 `bool`

`true` or `false`. Any other JSON value is refused `WrongKind`.

Corpus: `request/reject-bool-number`.

### 4.5 An enumeration

A JSON string that is one of the enumeration's cases, compared exactly. Another string is refused
`UnknownTag`; a value that is not a string is refused `WrongKind`.

Corpus: `request/reject-enum-case`.

### 4.6 Scalars carried in strings

Five types are written as JSON strings, because no JSON number carries them exactly in every host. Each has
one spelling. A string that is not that spelling is refused `OutOfRange`; a value that is not a string is
refused `WrongKind`. A host MUST NOT repair a spelling when it reads and MUST NOT write any other.

| Type | The one spelling |
|---|---|
| `int64` | `0`, or an optional `-` and decimal digits with no leading zero, from -9223372036854775808 to 9223372036854775807. No `+`, no `-0`. |
| `decimal` | An optional `-`, an integer part that is `0` or has no leading zero, and optionally a point and a fraction whose last digit is not zero. No exponent, no `+`, no `-0`, no point without a fraction. Any number of digits. |
| `bytes` | Base64 by RFC 4648 section 4: the standard alphabet, with padding, every unused bit zero. No line breaks. The empty sequence is the empty string. |
| `timeOfDay` | `HH:MM:SS` on a 24-hour clock, `00:00:00` to `23:59:59`, then a point and a fraction only when the fraction is not zero: one to seven digits, the last not zero. |
| `duration` | Seconds: an optional `-`, an integer part that is `0` or has no leading zero, optionally a point and a fraction of one to seven digits, the last not zero, then `s`. No `-0s`. The value, counted in units of 100 nanoseconds, is from -2^63 to 2^63 - 1, so the greatest is `922337203685.4775807s`. |

A `decimal` has no bound of its own. A host that binds a decimal, a time or a duration to a native type
narrower than the text does so after decoding: a value the native type cannot hold is that host's to refuse
in its own terms, and is not a decode refusal.

Corpus: `request/reject-int64-number`, `request/reject-int64-leading-zero`, `request/reject-int64-range`,
`request/reject-decimal-trailing-zero`, `request/reject-decimal-exponent`,
`request/reject-decimal-negative-zero`, `request/reject-bytes-no-padding`, `request/reject-bytes-unused-bits`,
`request/reject-bytes-url-alphabet`, `request/reject-time-of-day-range`,
`request/reject-time-of-day-trailing-zero`, `request/reject-duration-other-notation`,
`request/reject-duration-negative-zero`, `request/reject-duration-range`.

### 4.7 A record

A JSON object with one member for each field that is present, named by the field.

- A `required` field is always written. Its absence is refused `MissingField` at the field's path.
- An `optional` field is written when it has a value and left out when it has none.
- An `omitDefault` field is left out when its value is its default (section 3.4) and written otherwise. A
  host reads it written at its default, and reads its absence as the default.
- A member that names no field is refused `UndeclaredMember` at that member's path.

A value that is not an object is refused `WrongKind`.

Corpus: `request/reject-record-missing-field`, `request/reject-record-undeclared-member`,
`request/reject-record-array`, `request/reject-record-nested`.

### 4.8 A union

A JSON object with the member `$type`, a string naming the case, and the case's fields as a record's
(section 4.7), in the same object. A case with no field is `{"$type":"<case>"}`.

- No `$type` is refused `MissingField` at the path of `$type`.
- A `$type` that is not a string is refused `WrongKind` there; one that names no case, `UnknownTag` there.
- A member that is not `$type` and names no field of the case is refused `UndeclaredMember` at its path.
- A value that is not an object is refused `WrongKind`.

Corpus: `request/reject-union-unknown-case`, `request/reject-union-missing-tag`,
`request/reject-union-tag-kind`, `request/reject-union-undeclared-member`, `request/reject-union-string`.

### 4.9 A list, a tuple and a map

A **list** is a JSON array of its elements, in order. A **tuple** is a JSON array with exactly one item per
component, in order; an array of another length is refused `OutOfRange` at the tuple. A **map** is a JSON
object with one member per entry, named by the key. A value of the wrong JSON kind is refused `WrongKind`.

A refusal inside an element is at the element's path: the container's path and then the index, or the
member's name.

Corpus: `request/reject-tuple-arity`, `request/reject-tuple-item`, `request/reject-map-value`.

### 4.10 A set and a keyed map

A **set** is a JSON array of its elements. A **keyed map** is a JSON array of entries, each a two-item array
`[key, value]`. Both are written in **canonical order**: ascending by the canonical text of each element (for
a keyed map, of each key), the texts compared as sequences of Unicode code points, which is the order of
their UTF-8 bytes. The order is of the texts, not of the values: the keys 1, 2 and 10 stand in the order
`1`, `10`, `2`.

- An item whose text is not above the text before it is refused `OutOfRange` at the later item: for a set,
  at the element; for a keyed map, at the entry's key (the entry's path and then `0`). An equal text is a
  repeat, and is refused the same way.
- A keyed map entry that is an array of another length is refused `OutOfRange` at the entry; one that is not
  an array, `WrongKind` at the entry.
- A value that is not an array is refused `WrongKind`.

Corpus: `request/reject-set-order`, `request/reject-set-repeat`, `request/reject-set-utf16-order`,
`request/reject-keyed-map-order`, `request/reject-keyed-map-repeat`, `request/reject-keyed-map-entry`,
`request/reject-keyed-map-object`.

### 4.11 Nothing

A method whose result is `{"$type":"nothing"}` answers no value. Nothing has no spelling: no document is
written for it (section 5.4).

### 4.12 Optional values

There is no value that stands for absence. Absence exists only where a field or an argument is declared
`optional` or `omitDefault`, and it is written by leaving the member out.

### 4.13 Refusals

A host that cannot read a document as a value of the declared type gives a **refusal**: a code of Appendix A,
the path of the value that is at fault, what was expected there, and a sentence. A refusal is written as the
object of section 6.3.

- The **code** and the **path** are the contract. Two hosts given the same document and the same declared
  type MUST give the same code at the same path for a document with one fault. The corpus's `reject` vectors
  each hold exactly one fault.
- The **sentences** (`expected` and `message`) are for a person. A host may word them as it likes, and a
  host MUST NOT decide anything on them.
- A path locates the value at fault inside the document being read: member names as strings, array indices
  as integers from zero. A refusal of the reader (section 2.6) with the code `InvalidJson` is at the empty
  path, because a text that is not read has no inside.
- A host MAY stop at the first fault it meets or go on and report several. When it reports several they are
  in the order it met them. A caller MUST NOT depend on how many faults a document with more than one is
  reported to have.

## 5 A call over HTTP

### 5.1 The route

A method of shape `call` is called by one HTTP request to

```
POST {base}/{contract}/{method}
```

`{base}` is where the host mounts its methods: any URL the host chooses, with no trailing solidus.
`{contract}` and `{method}` are the contract's name and the method's id, as declared, compared exactly and
case-sensitively. Both are identifiers, so neither is percent-encoded. There is no trailing solidus. A caller
sends no query component, and a server gives one no meaning.

A first segment after `{base}` that is not an identifier is reserved (section 9).

### 5.2 The request

| Part | Value |
|---|---|
| Method | `POST`. |
| `Content-Type` | `application/json`. The parameter `charset=utf-8` may follow it; no other parameter may. |
| `Fuaran-Rpc-Schema` | The schema version the body is written under (section 7.2). Required. |
| `Accept` | Optional. When present it admits `application/json`. |
| Body | The method's arguments document (section 5.3). Always present, even for a method with no argument. |

Field names are case-insensitive, as HTTP makes them; media types and the `charset` parameter are compared
case-insensitively. How a caller identifies itself (a credential, a cookie, a client certificate) is the
host's, and is carried however the host says. A caller sends the body as it is, with no content coding.

### 5.3 The arguments document

The body of a request is the method's **arguments document**: one JSON object with a member for each argument
that is present, **named by the argument**. It is read and written exactly as a record whose fields are the
method's arguments (section 4.7): a `required` argument is always written, an `optional` one is left out when
it has no value, an `omitDefault` one is left out at its default, and a member that names no argument is
refused. A method with no argument takes the empty object, `{}`.

Arguments are bound by name and never by position. The order in which a method declares its arguments is not
the order of the members, which is section 2.3's.

After an argument's value is read at its type, its declared constraint is checked. A value outside the
constraint is refused `OutOfRange` at the argument's path.

Paths in a refusal of an arguments document start at the document: the first step is the argument's name.

- A body that is not a JSON object is refused `WrongKind` at the empty path. An array of arguments in
  declared order is such a body.
- A `required` argument that is absent is refused `MissingField` at the argument's path.
- A member that names no argument is refused `UndeclaredMember` at that member's path.

A caller MUST write the canonical text. A server reads as section 2.6 says.

Corpus: `request/get`, `request/count`, `request/find-defaults`, `request/find-all-arguments`, `request/put`
and `request/put-optional-absent` are canonical; `request/accept-find-default-written` is read;
`request/reject-positional`, `request/reject-missing-argument`, `request/reject-undeclared-argument`,
`request/reject-argument-kind`, `request/reject-constraint-int` and `request/reject-constraint-length` are
refused.

### 5.4 The reply to a call that ran

| The method's result | Status | `Content-Type` | Body |
|---|---|---|---|
| A type | `200` | `application/json` | The canonical text of the result, at that type. |
| `{"$type":"nothing"}` | `204` | None. | None. |

The body is the value itself. There is no wrapper object: a string result is a JSON string, an integer result
a JSON number, a list result a JSON array. A method that declares `nothing` has no reply document: its reply is
the status alone.

A server MUST send `Cache-Control: no-store` with every reply of this binding, successful or not. A method's
read policy is for the caller's own reuse of an answer and is not expressed to HTTP caches.

Corpus: `reply/get`, `reply/find`, `reply/find-empty`, `reply/count`, `reply/probe`; `reply/put` is the
empty reply of a method that declares `nothing`.

### 5.5 The reply to a call that failed

A call that fails is answered with the status section 6.8 gives, `Content-Type: application/json`, and a body
that is the canonical text of one error envelope (section 6). The envelope says what happened. The status
is a courtesy to HTTP machinery between the two sides, and a caller MUST NOT decide anything on it that the
envelope decides.

### 5.6 What a server checks, in order

A request with more than one fault has one answer, because a server checks in this order and answers at the
first check that fails:

1. The route names a method the server has registered. If not: `refused`, reason `unknownMethod`. A server
   registers only methods of a shape its profiles cover, so under the core profile a method of shape `stream`
   or `job` is not registered and is refused here like any other route.
2. The HTTP method is `POST`. If not: `rejected`, category `user`, status `405`, with `Allow: POST`.
3. The `Content-Type` is as section 5.2 says. If not: `rejected`, category `user`, status `415`.
4. An `Accept` field, when present, admits `application/json`. If not: `rejected`, category `user`, status
   `406`.
5. The `Fuaran-Rpc-Schema` field states a version the method serves (section 7.3). If not:
   `versionUnsupported`.
6. The body is within the size the host reads. If not: `decode`, subject `arguments`, one error with the code
   `LimitExceeded` at the empty path, status `413`.
7. The body is read as the method's arguments document (section 5.3). If not: `decode`, subject `arguments`.
8. The call is admitted and run: the caller's authority, the host's policy, any approval the call needs,
   the method's rate limit, and the method itself. Each can fail the call with the case section 6 gives
   it.

A host MAY apply its own checks of who the caller is, and its own rate limits, before any of these, so that
a caller it does not know learns nothing about its routes. It answers such a check with `rejected`, category
`auth` or `rateLimit`. Nothing else may be reordered.

Each check reads a field's value as HTTP defines it (RFC 9110, section 5.5): the spaces and horizontal tabs HTTP
allows before and after a field value are not part of it. Removing them is the work of the HTTP layer that parses
the request, before any check here reads the value, and it removes only those. The checks themselves remove
nothing more: a value they are handed is read as written, by the rule of the field it is. A schema version
(section 7.2) or an idempotency key (section 11.4) that still holds white space, at either end or inside, is
none; a media type is read by its own grammar, which admits white space only around its parameters. A host
whose HTTP layer hands it the field line as it arrived removes that white space itself, at that layer.

Corpus: `negotiation/field-lines`.

A server of the profile `binary` reads checks 3 and 4 as section 10.5 says, and no other check differently.

### 5.7 What a caller does with a reply

1. No HTTP response arrived (the connection failed, or the caller's own time limit passed): the outcome is
   `transport` with no `status`. If the caller itself abandoned the call: `cancelled`.
2. Status `200`: the caller reads the body at the method's declared result type. If it cannot, the outcome
   is `decode` with subject `reply` and the refusals it met; an empty body is `InvalidJson` at the empty
   path. For a method that declares `nothing`, the call succeeded and the body is not read.
3. Status `204`: for a method that declares `nothing`, the call succeeded. For a method that declares a
   type, the outcome is `decode` with subject `reply` and `InvalidJson` at the empty path, as for a `200`
   with an empty body.
4. Any other status: the caller reads the body as an error envelope (section 6.9). If it reads, that envelope
   is the outcome. If it does not, the outcome is `transport` with `status` set to the HTTP status: a reply
   this binding did not write came from something between the two sides.

Corpus: `reply/put` is read as success, as the body of a `204` and of a `200`; `reply/reject-empty` is
refused, as the body of a `200` and as a `204`.

A caller MAY send a call again when it does not know whether the first ran (`transport`, or `cancelled` by
the server) only if the method declares `idempotent`. A call it knows did not run (`versionUnsupported`,
`decode` with subject `arguments`, `refused`) may be sent again whatever the method declares.

## 6 The error envelope

### 6.1 The shape

An **error envelope** is one JSON object: a union, tagged by `$type` as section 4.8, with seven cases. The
set is closed. A caller's code can name every way a call fails, and a host MUST NOT write a case or a member
this section does not define.

| `$type` | Says | Members |
|---|---|---|
| `refused` | The call was not admitted. | `message`, `reason` |
| `decode` | A document could not be read. | `errors`, `subject` |
| `rejected` | The method, or the host on its behalf, turned the call down, for a reason one of six categories names. | `category`, `message`, and `retryAfterSeconds` on one category |
| `transport` | A party could not be reached, or did not answer in this binding. | `message`, and optionally `status` |
| `versionUnsupported` | The request's schema version is not served. | `served`, and optionally `requested` |
| `cancelled` | The call was abandoned before it finished. | None. |
| `declined` | The method ran and answered an error of its own, which no category names. | `message` |

Every `message` is a JSON string for a person. It is always written and may be empty: a host need not say
why. Members are written in the order of section 2.3, so `$type` is first.

### 6.2 `refused`

`{"$type":"refused","message":M,"reason":R}`. `R` is one of:

| `reason` | Means |
|---|---|
| `unknownMethod` | The route names no method the server has registered. An unknown contract and an unknown method of a known contract are not told apart. |
| `policy` | The host's policy does not admit the call: what the method declares (its effect, its destination, what it would record) is not allowed for this caller here. |
| `approval` | The call needed an approval on the server's side, and it was not given. |

Corpus: `error/refused-unknown-method`, `error/refused-policy`, `error/refused-approval`.

### 6.3 `decode`

`{"$type":"decode","errors":[E,...],"subject":S}`. `S` is `arguments` when a server could not read a
request's arguments document, and `reply` when a caller could not read a reply. A server never sends subject
`reply`: a caller constructs it (section 5.7).

`errors` holds one refusal or more (section 4.13), never none. Each `E` is an object of four members:

| Member | Holds |
|---|---|
| `code` | A code of Appendix A, as a string. |
| `expected` | A sentence: what was expected at the path. May be empty. |
| `message` | A sentence: what was found. May be empty. |
| `path` | The path of the value at fault: an array whose items are member names (strings) and array indices (integers from zero). The empty array is the document itself. |

This is the same object a decoder of the published `Fuaran.Core.Wire` package writes for its `DecodeError`,
so a host built on it sends what it already has.

Corpus: `error/decode-arguments`, `error/decode-arguments-path`, `error/decode-arguments-several`,
`error/decode-too-large`, `error/decode-every-code`, `error/decode-reply`.

### 6.4 `rejected`

`{"$type":"rejected","category":C,"message":M}`, and for the category `rateLimit` alone, the member
`retryAfterSeconds`. `C` is one of six, and the set is closed:

| `category` | Means |
|---|---|
| `user` | The call was well-formed and the method turned it down for a reason the caller's user can act on. Also a request that is not of this binding (section 5.6, checks 2 to 4). |
| `validation` | The arguments were read, and the method found them invalid in a way their types and constraints do not state. |
| `auth` | The caller is not known, or does not hold the authority the method declares. |
| `notFound` | The method ran, and what it was asked for does not exist. This is never an unknown route, which is `refused`. |
| `rateLimit` | The caller is over a rate limit. `retryAfterSeconds` is a positive integer: the seconds after which a call may succeed. It is always written on this category and never on another. |
| `system` | The host failed. The fault is not the caller's. |

A category is assigned by whoever knows it: the host for what the host decides (`auth`, `rateLimit`,
`system`, and the requests that are not of this binding), the method for what the method decides. A failure
the method can classify is `rejected` under that category. A failure of the method's own that it does not
classify is not `rejected` under `user` by default: it is `declined` (section 6.7).

Corpus: `error/rejected-user`, `error/rejected-validation`, `error/rejected-auth`, `error/rejected-not-found`,
`error/rejected-rate-limit`, `error/rejected-system`.

### 6.5 `transport`

`{"$type":"transport","message":M}`, optionally with `status`, an integer from 100 to 599.

A caller constructs it when no reply of this binding arrived (section 5.7): without `status` when there was
no HTTP response, and with the response's status when there was one. A server sends it when it could not
reach a party beyond itself that the call needed, or that party did not answer; `status` is then the status
that party's side gave, when it gave one.

Corpus: `error/transport`, `error/transport-no-status`.

### 6.6 `versionUnsupported`

`{"$type":"versionUnsupported","served":[n,...]}`, optionally with `requested`. `served` is the method's
`serves`: positive integers, ascending, never empty. `requested` is the version the request stated, a
positive integer; it is left out when the request stated none that could be read (section 7.3).

Corpus: `error/version-unsupported`, `error/version-unsupported-unstated`.

### 6.7 `cancelled` and `declined`

`{"$type":"cancelled"}` has no other member. A caller constructs it when it abandons a call. A server sends
it when it abandons a call it had begun, for a reason that is not the call's own failure: it is shutting
down, or its own time limit passed.

`{"$type":"declined","message":M}` is the method's own refusal. The call was admitted, the method ran, and
it answered an error of its own instead of a result: `M` is that error, in the method's words, and the host
passes it on without classifying it. Any method may be answered this way; nothing in its declaration has to
say so.

It exists so that a call has one outcome, one level deep: a result, or one error of this envelope. A method
whose own answer is "a value, or my own error" does not wrap that choice inside its result type. The value
is the result, and the error is `declined`.

`declined` differs from `rejected` in what it carries. `rejected` carries a category of the closed set,
assigned by the host or by the method, and a caller may act on the category. `declined` carries only the
method's message, for an error of the method's that has no category: a caller can show it, and decides
nothing on its text. It differs from `refused` in when it happens: a refused call was never run, and a
declined one was.

Corpus: `error/cancelled`, `error/declined`.

### 6.8 The default status

A server sends an envelope with the status of this table unless section 5.6 names another for the check
that failed. The table is a default: a host behind machinery that needs another status MAY send another, and
a caller reads the envelope either way (section 5.5). The one status a host MUST NOT send for anything else
is `415`: it is the status of check 3 of section 5.6 alone, because a caller of section 10.5 learns from it
that a call was not run.

| Envelope | Status |
|---|---|
| `refused`, reason `unknownMethod` | `404` |
| `refused`, reason `policy` or `approval` | `403` |
| `decode`, subject `arguments` | `400`; `413` when an error is `LimitExceeded` at the empty path |
| `rejected`, category `user` | `400` |
| `rejected`, category `validation` | `422` |
| `rejected`, category `auth` | `403`; `401` when the server sends a challenge the caller can answer |
| `rejected`, category `notFound` | `404` |
| `rejected`, category `rateLimit` | `429`, with a `Retry-After` field equal to `retryAfterSeconds` |
| `rejected`, category `system` | `500` |
| `transport` | `502` |
| `versionUnsupported` | `400` |
| `cancelled` | `503` |
| `declined` | `422` |

The manifest records this status on each error vector a server may send.

### 6.9 Reading an envelope

An envelope is read by section 2.6 and then as the union of section 6.1, with one difference from section 4:
**a member this version does not define is ignored**, in the envelope and in each object inside it, whatever
it holds. A later version may add a member, and a caller of this version still reads the envelope. A member
that belongs to another category (`retryAfterSeconds` on a category that is not `rateLimit`) is ignored the
same way.

Everything else is strict, with the codes of section 4:

- A body that is not read (section 2.6): `InvalidJson`. One that is not an object: `WrongKind` at the empty
  path.
- No `$type`: `MissingField` at `["$type"]`. A `$type`, `reason`, `category`, `subject` or `code` outside its
  closed set: `UnknownTag` at that member.
- A member the case requires that is absent: `MissingField` at that member. One of the wrong JSON kind:
  `WrongKind` at that member.
- `errors` with no item, `retryAfterSeconds` or `requested` that is not positive, a `status` outside 100 to
  599, `served` that is empty, not ascending or not positive: `OutOfRange` at that member. An item of
  `served` that is not positive is refused at `served`, the member, since the rule is one about the list.
- An item of `errors` that is not an object, an item of `served` that is not an integer, and a path item
  that is neither a string nor an integer: `WrongKind` at the item.
- A path item that is an integer below zero: `OutOfRange` at the item. A path names one place, and the item
  is the one that cannot name it.

A caller that cannot read an error reply as an envelope does not report that refusal as the outcome: the
outcome is `transport` (section 5.7).

Corpus: `error/accept-unknown-member`, `error/accept-respelled` and `error/accept-retry-on-other-category`
are read; `error/reject-not-json`, `error/reject-not-an-object`, `error/reject-missing-case`,
`error/reject-unknown-case`, `error/reject-missing-member`, `error/reject-unknown-reason`,
`error/reject-unknown-category`, `error/reject-unknown-code`, `error/reject-no-errors`,
`error/reject-path-item`, `error/reject-path-index-negative`, `error/reject-rate-limit-without-retry`, `error/reject-retry-not-positive`,
`error/reject-status-kind`, `error/reject-status-range`, `error/reject-served-empty`,
`error/reject-served-item`, `error/reject-errors-item` and `error/reject-served-order` are refused.

## 7 Version negotiation

### 7.1 What a schema version is

A **schema version** is a positive integer, at most 2147483647, that names one wire form of a vocabulary. A
method's `serves` lists every schema version under which a request written for this declaration is read and
answered. Two versions in one `serves` have the same wire form for that method: the method did not change
between them, though something else in the vocabulary did.

Version numbers carry no order of preference beyond section 7.4 and no arithmetic: a host never infers that a
version is served from the versions around it.

### 7.2 The header

A request states the one schema version its body is written under, in the field

```
Fuaran-Rpc-Schema: <version>
```

The field value, after HTTP has removed the white space around it, is the version in decimal digits: no
sign, no leading zero, no fraction, nothing else. A request carries the field exactly once. A value that is
not of this form states no version; so does a field that is absent, and so do two fields, which HTTP joins
with a comma.

A request states one version, not a list: its body exists in one form.

Corpus: `negotiation/header`.

### 7.3 The server

At check 5 of section 5.6 the server has resolved the method. Then:

- The field states a version, and the method's `serves` holds it: the request is read under that version.
- The field states a version the method does not serve: the server answers `versionUnsupported` with
  `requested` set to that version and `served` set to the method's `serves`.
- The field states no version: the server answers `versionUnsupported` with `served` and no `requested`.

A server MUST NOT read a request under a version it did not state, and MUST NOT guess one.

### 7.4 The caller

A caller holds the set of schema versions it **speaks** for a method: those it can write the arguments for
and read the result of. It sends the highest version it speaks. When the answer is `versionUnsupported`, it
takes the highest version that is both spoken and in `served`:

- If there is one, and the caller has not yet sent it for this call, the caller MAY send the call again
  under that version. The first request was not run, so this is safe for any method.
- If there is none, the outcome of the call is the `versionUnsupported` envelope.

The choice is a function of the two sets alone: the greatest member of their intersection, or none. A caller
MAY remember the answer for a method and send that version first next time.

Corpus: `negotiation/choose`.

### 7.5 Legacy schema versions

A host MAY also serve, at the same routes, schema versions of a wire that predates this specification: a
**legacy schema version**. This specification does not define that wire. It says only how the two are kept
apart:

- A request under this specification carries `Fuaran-Rpc-Schema`. A request that does not carry it is not a
  request of this binding, and a host that serves a legacy schema version decides by its own rules whether it
  is one of those. A host that serves none answers as section 7.3 says.
- A legacy schema version is never listed in `serves` and is never the value of `Fuaran-Rpc-Schema`.
- A host that serves both SHOULD keep the two sets of version numbers disjoint, so that a number names one
  wire form wherever it is seen.

For a reader moving a caller from such a wire, these are the differences that matter. A legacy schema version
may carry a method's arguments as a JSON array in declared order, where this specification binds them by name
(section 5.3). It may fix the encoding of a reply by deployment configuration, where this specification
fixes it in the text. It may spell a decimal, bytes, a duration, a map with keys that are not strings, or a
float that is not a number differently from section 4, or differently between its own producers. And it may
answer a failed call with another envelope and another set of categories than section 6.

### 7.6 Changing a method

A change to a method's declaration is **additive** when every request written before it is still read with
the same meaning, and every reply written after it is still read by a caller written before it. Adding an
`optional` or `omitDefault` argument is additive; so is a change to a description. An additive change keeps
the method's `serves` and MAY add a version to it.

Every other change to what crosses the wire is **breaking**: removing, renaming or retyping an argument,
adding a `required` argument, changing an argument's optionality or default, narrowing a constraint, changing
the result, or changing a declared type the arguments or the result use. A breaking change MUST be served
under a schema version the earlier declaration did not serve, and the new declaration MUST NOT list a version
the earlier one served.

Reordering a method's arguments changes no request (section 5.3). It changes the contract document's
identity (section 3.8), as every change does.

## 8 Conformance

### 8.1 Profiles and roles

Conformance is claimed for a **profile**, in a **role**. A profile is a named, bounded part of this
specification with the vectors that decide it. A role is a side: `caller` or `server`. A host claims
"profile `core`, role `caller`", "profile `core`, role `server`", or both, and nothing wider than what it
ran. A profile other than `core` is claimed in the same words, by a host that also claims `core` in that
role.

### 8.2 The core profile

The profile `core` is sections 2 to 7: the contract document and its identity (section 3), the value
encodings (sections 2 and 4), a call over HTTP for a method of shape `call` (section 5), the error envelope
(section 6) and version negotiation (section 7).

It is bounded so that a host certifies with no batching, no streaming, no jobs and no binary encoding:

- A `core` server registers methods of shape `call`. It does not register a method of shape `stream` or
  `job`, and answers a request for one as it answers any route it has not registered (section 5.6).
- A `core` caller calls methods of shape `call`. It still reads a contract document that declares the other
  shapes, and computes its identity: the fixture contract declares all three.
- One request carries one call, and one reply answers it.
- Every document is JSON. A `core` server answers a request in another encoding at check 3 of section 5.6,
  and a `core` caller never sends one.

### 8.3 The further profiles

Each of these profiles adds to `core` and replaces none of it. A server of one of them serves every request a
`core` server serves, with the same answer, and a caller of one of them calls as a `core` caller calls
whatever it does besides. Each is claimed on its own; none needs another but `core`.

| Profile | Is | Adds |
|---|---|---|
| `binary` | Section 10 | The binary encoding of a method's arguments document and of its result, and the rule by which a request chooses it. |
| `batching` | Section 11 | Several calls of shape `call` in one request, answered in one reply, and the idempotency key. |
| `streaming` | Section 12 | The wire of a method of shape `stream`: one request, and its results as a sequence of frames. |
| `jobs` | Section 13 | The wire of a method of shape `job`: a call that answers a handle at once, and the watch that follows the job by its handle. |

A `binary` server serves the binary encoding of the methods it serves in JSON as well, and a `binary` caller
can send a call in either encoding, reads a failure in JSON, and falls back as section 10.5 says when a server
does not serve the profile. A `batching` caller falls back as section 11.7 says when a server does not serve
batches. A `streaming` or `jobs` server registers the methods of its shape (section 5.6, check 1); a `core`
server does not, and answers a request for one as it answers any route it has not registered. A `jobs` host
reads and writes the frames of section 12.3 for its watch whether or not it claims `streaming`.

No profile name is reserved by this version. A later version that adds a profile names it here.

### 8.4 The corpus

The corpus is the directory `corpus/`. It holds `manifest.json` and the vector files, grouped in one
directory per **family**:

| Family | Each file is |
|---|---|
| `contract` | A contract document, or one a host must refuse as one (section 3.6). |
| `request` | The body of a request: an arguments document, or bytes a server must refuse. |
| `reply` | The body of a successful reply: a result. |
| `error` | An error envelope, or bytes a caller must refuse to read as one. |
| `negotiation` | A table of cases for a rule of section 7 or of section 10.5. |
| `binary` | A binary document (section 10): an arguments document or a result, or bytes a host must refuse to read as one. |
| `batch` | A batch (section 11.2) or a batch reply (section 11.5), or bytes a side must refuse to read as one; or a table of how a server answers the calls of a batch. |
| `stream` | The body of a reply to a method of shape `stream` (section 12.3), or of a job's watch (section 13.5): a sequence of frames, or bytes a caller must refuse to read as one. |
| `job` | A job document (section 13.3) or a handle document (section 13.4), or bytes a side must refuse to read as one. |

A vector file's bytes are the wire document, exactly: nothing is added, and there is no trailing line feed
unless the vector exists to show one. A file of the `binary` family ends in `.cbor` and is bytes. A file of the
`stream` family ends in `.seq`: it is a sequence of frames (section 12.3), each of which ends in a line feed,
and holds no carriage return. Every other file ends in `.json` whatever its bytes are, and holds no carriage
return. A `reply` vector of a method that declares `nothing` is an empty file: the reply has no document
(section 5.4).

A `binary` vector of kind `round-trip` is a **pair**: beside the binary document lies the canonical text of
the same value, in a file of the same name ending in `.json`. The pair is what holds the two encodings to
one meaning. `corpus/.gitattributes` is the one file of the corpus that is not a vector: it tells a checkout
that a `.cbor` file and a `.seq` file are not text to be rewritten.

Every `request`, `reply`, `binary`, `batch`, `stream` and `job` vector is of methods of the fixture contract
`contract/catalogue`. A `contract` vector other than the fixture is a contract of its own, and no vector
of another family is of its methods. The manifest is the only index: a host's harness reads it and never
lists the directory.

### 8.5 The manifest

`corpus/manifest.json` is an ordinary JSON text (RFC 8259), indented for reading. Every number in it is also
readable by section 2.6.

| Member | Holds |
|---|---|
| `formatVersion` | The manifest format version: `1`. |
| `specification` | `Fuaran.RPC`. |
| `specificationVersion` | The version of the text the corpus was cut with. |
| `profiles` | The profiles the corpus decides, each `{"name": ..., "roles": [...]}`. |
| `contract` | The fixture contract: `vector` (its vector's id), `file`, and `identity` (section 3.8). |
| `vectors` | The vectors, in a stable order. |

A version of this text that adds a profile, a family or a member of a vector keeps `formatVersion`. A harness
ignores a member it does not know, and never opens the file of a vector whose profile it does not run.

Each vector has these members:

| Member | Holds |
|---|---|
| `id` | The vector's name, `<family>/<name>`. Unique. This text cites vectors by it. |
| `family` | The family (section 8.4). |
| `kind` | `hash`, `round-trip`, `accept`, `reject` or `table` (section 8.6). |
| `profile` | The profile the vector belongs to. |
| `roles` | The roles that run it. |
| `clause` | The section of this text that states the rule the vector holds. |
| `file` | The vector's file, relative to `corpus/`, with `/` between parts. |
| `sha256` | The lower-case hexadecimal SHA-256 digest of the file's bytes. |
| `description` | What the vector shows, for a person. |

and, by family and kind:

| Member | On | Holds |
|---|---|---|
| `identity` | `contract` | The identity the document has. |
| `method`, `schema` | `request`, `reply`, `binary` | The method's name, and the schema version of the request. |
| `http` | `request`, and `binary` when `document` is `arguments` | `route`: the path after `{base}/`. `headers`: the request's `Content-Type` and `Fuaran-Rpc-Schema` fields. |
| `document` | `binary` | `arguments` or `result`: which of the two documents of section 10.4 the file is. |
| `document` | `batch` | `batch` or `replies`: a batch (section 11.2) or a batch reply (section 11.5). Absent on a `table`. |
| `document` | `stream` | `stream` or `watch`: the frames of a call to `method` (section 12.3), or of the watch of a job of `method` (section 13.5). |
| `document` | `job` | `job` or `handle`: a job document of a job of `method` (section 13.3), or a handle document (section 13.4). |
| `method`, `schema` | `stream`, and `job` when `document` is `job` | The method's name, and the schema version of the request that called or started it. |
| `methods` | `batch`, when `document` is `replies` | The method of each call the reply answers, in order: the types its results are read at, and how many replies there must be. |
| `json` | `binary`, `round-trip` | The paired text: `file`, relative to `corpus/`, and `sha256`, the digest of its bytes. |
| `value` | `round-trip`, and `accept` except in `contract` | The value the bytes encode, in the notation below. Absent on a `reply` vector of a method that declares `nothing`, which encodes no value. |
| `canonical` | `accept` | The id of the `round-trip` or `hash` vector that is the canonical text of the same value. |
| `expected` | `reject` except in `contract` | `code` and `path`: the refusal of section 4.13. A contract is refused whole, with no code or path (section 3.6). |
| `status` | `error`, `round-trip` | The default status of a reply that carries the envelope (section 6.8). Absent when only a caller constructs the envelope. |

**The value notation.** A `value` states what a vector's bytes mean without repeating the bytes. A `str`, an
`int`, a `bool` and an enumeration case are themselves. A `float` is a JSON number in the canonical text of
section 2.5, or one of its three strings. An `int64`, a `decimal`, a `timeOfDay` and a `duration` are their
canonical text, in a string. `bytes` are lower-case hexadecimal, two digits a byte. A record is an object
keyed by field, with every `omitDefault` field present. A union is `{"case": <tag>, "fields": {...}}`. A
list and a tuple are arrays. A map is an object. A set is an array **in any order**, and a keyed map an array
of `[key, value]` pairs **in any order**: putting them in canonical order is the host's work. An arguments
document is an object keyed by argument name, with every `omitDefault` argument present. An error envelope
is a union in this notation.

The documents of sections 11 to 13 are written in the same notation. A batch is `{"calls": [...]}`, each
call an object with `method`, `schema`, `arguments` (an arguments document in this notation) and, when it
has one, `key`. A batch reply is `{"replies": [...]}`, each reply a union: `result` with `value`, `done`, or
`error` with `error`, an error envelope. A stream is an array of frames, each a union: `item` with `id` and
`value`, `end` with `id`, or `error` with `error` and `id`; in a watch an item's `value` is a job document. A
job document is a union of the four states of section 13.3, each with `handle`, and `progress` (a float),
`result` or `error` as its state has them. A handle document is `{"handle": <handle>}`.

### 8.6 What a harness does

A host certifies by running, from the manifest, every vector of the profile whose `roles` include the role
it claims. By kind:

| Kind | The harness |
|---|---|
| `hash` | Computes the identity of the document in the file (section 3.8) and compares it with `identity`. |
| `round-trip` | Encodes `value` and compares the bytes with the file; and decodes the file, encodes the result, and compares the bytes with the file. |
| `accept` | Decodes the file, encodes the result, and compares the bytes with the file of the vector `canonical` names. For a `contract` vector: computes the identity and compares it with `identity`. |
| `reject` | Decodes the file and compares the refusal's code and path with `expected`. A decode that succeeds fails the vector. For a `contract` vector: reads the file as a contract document, and passes when the host refuses it. |
| `table` | Reads the file, a canonical JSON array of cases, and runs its rule on every case. |

A `request` vector is decoded and encoded as the arguments document of `method`; a `reply` vector as that
method's result; an `error` vector as an error envelope. A `binary` vector is decoded and encoded, in the
binary encoding, as what `document` names: the arguments document of `method`, or its result. A `batch`
vector is decoded and encoded as a batch, its calls' arguments at their methods, or as a batch reply to calls
of the methods `methods` lists. A `stream` vector is decoded and encoded as the frames of a call to `method`,
its items at the method's result, or of a watch of a job of `method`, its items job documents of `method`. A
`job` vector is decoded and encoded as a job document of a job of `method`, or as a handle document. For a
`reject` vector of these three families, `expected.path` is the path from the root of the whole file, and
in a `stream` vector its first step is the frame's position (section 12.4).

A `reply` vector of a method that declares `nothing` has no value to decode. A server writes the reply to a
call of it as no document, which is the empty file. A caller reads the empty file as the body of a `204` and
as the body of a `200`, and both are success (section 5.7). A `reply` vector of kind `reject` is read as the
body of a `200`; when its file is empty, a caller also reads it as a `204`, with the same refusal.

For a `binary` vector of kind `round-trip` the harness also crosses the pair. Where its role writes the
document, it encodes `value` in both encodings and compares each with its file of the pair. Where its role
reads the document, it decodes the binary file and writes the canonical text of what it read, which is the
paired file byte for byte. A host that has both directions also decodes the paired file and writes the
binary document, which is the binary file byte for byte. A host that passes holds one value for the two
files.

For a `round-trip` vector a role runs at least the direction it performs on the wire: a caller encodes a
request and decodes a reply and an error envelope; a server decodes a request and encodes a reply and an
error envelope. A host that has both directions of a document runs both.

The cases of `negotiation/header` are `{"field": <field value>}` with `version` when the value states one
(section 7.2). The cases of `negotiation/field-lines` are `{"line": <field line>}` with `version` when the
line states one: the line is a `Fuaran-Rpc-Schema` field line as it arrived, name and colon included. The
harness removes the spaces and horizontal tabs after the colon and at the end of the line, as HTTP's layer
does (section 5.6), and nothing else, then reads what is left by section 7.2. The cases of `negotiation/choose` are `{"spoken": [...], "served": [...]}` with `chosen` when
the two have a version in common (section 7.4). The cases of `negotiation/encoding` are `{"serves": <bool>}`
with `contentType` and `accept` when the request carries those fields, and either `encoding`, `json` or
`binary`, or `status`, `415` or `406` (section 10.5); `serves` is whether the server serves the binary
profile. The rule is a function of the three, and a harness runs it on every case: with the profile served
where `serves` is `true`, and not served where it is `false`.

The cases of `batch/calls` are `{"call": <a call of a batch>}` with either `arguments`, the canonical text of
the arguments the server runs the call with, as a document in this notation, or `error`, the error envelope
it answers the call with instead of running it (section 11.3). A server's harness runs the rule on every case
against the fixture contract, as a server that has registered every method of shape `call` it declares. It
compares an `error` as an envelope whose sentences are free: the case and every member but `message` and an
error's `expected` and `message` are compared, and those three are not.

A harness MUST fail when the number of vectors it ran is not the number the manifest lists for its profile
and role, counted from the manifest when it runs. A harness that can only pass proves nothing: a host SHOULD
show that its harness fails on a changed copy of a vector.

### 8.7 A claim

A claim of conformance states the specification version, the profile, the role or roles, and the identity of
the fixture contract the harness computed. A host that implements more than a profile covers claims only the
profile.

## 9 Extension and reserved names

- **Header fields.** Every HTTP field name that begins `Fuaran-Rpc-` is reserved to this specification.
  `Fuaran-Rpc-Schema` is defined in section 7.2 and `Fuaran-Rpc-Idempotency-Key` in section 11.4.
- **Routes.** A first path segment after `{base}` that is not an identifier (section 3.9) is reserved to
  this specification. A host MUST NOT mount anything of its own there. This version defines two: `$batch`
  (section 11.1) and `$watch` (section 13.5).
- **Envelope members and cases.** The cases, reasons, categories, subjects and codes are closed. A later
  version may add a member to a case, which callers of this version ignore (section 6.9). A new case, reason
  or category is never sent to a caller that has not asked for a profile that defines it.
- **Member names.** `$type` is the discriminator of every union and is never a field name.
- **Media types.** The media type of a request's body names its encoding. This version defines two:
  `application/json` (section 5.2) and `application/cbor` (section 10.5). A later profile that adds an
  encoding names its media type, and a server answers a media type it does not serve at check 3 of section
  5.6. The body of a reply that is a sequence of frames is `application/json-seq` (section 12.3).

## 10 The binary encoding

The profile `binary` (section 8.3) gives a second encoding of two documents: a method's arguments document
and its result. It is deterministic CBOR (RFC 8949, section 4.2.1), narrowed until a value has exactly one
sequence of bytes.

A connection that does not ask for it is unchanged. Every rule of sections 2 to 7 stands as it is written,
and a host that does not serve this profile needs nothing in this section but the answer section 5.6 already
gives.

### 10.1 What it encodes

The binary encoding is of the arguments document of a request (section 5.3) and of the result in the reply
to a call that ran (section 5.4). Each is called a **binary document** here.

Everything else stays the canonical text of section 2:

- **The contract document and its identity.** A contract has one identity (section 3.8), computed over its
  canonical text, whichever encoding its calls cross in. No binary form of a contract document is defined.
- **The error envelope.** A call that fails is answered as section 5.5 says, in JSON, whatever encoding the
  request was in. A caller of this profile therefore reads two encodings: the binary one for a result, and
  the text for a failure.
- **The manifest**, and every table of the corpus.
- **A batch, a stream and a job.** A batch and its reply (section 11), a frame (section 12) and a job
  document and a handle document (section 13) are canonical text. A server of the profile `binary` answers a
  request in `application/cbor` to the batch route, to a method of shape `stream` or `job`, or to the watch,
  at check 3, with status `415`: those requests are JSON alone in this version.

A binary document is the **image** of a JSON document. Each binary document that is read stands for exactly
one canonical text, and each canonical text of an arguments document or a result has exactly one binary
document. Two things follow, and a host may rely on both:

- A value means the same in the two encodings. Whatever a host derives from a call's arguments (the key
  under which a caller reuses an answer, for one) it derives from the canonical text, and a call sent in
  either encoding gives the same one.
- A fault is the same fault. A host that reads a binary document gives, for a fault sections 4 and 5.3
  describe, the code and the path those sections give for the same fault in the text. Sections 10.2 and
  10.3 add the faults that only bytes can have.

### 10.2 Items and their bytes

A binary document is one CBOR data item, an **item** here, of one of seven kinds:

| Item | In CBOR |
|---|---|
| An integer | Major type 0 or 1: a value from -2^64 to 2^64 - 1. |
| A float | Major type 7 with additional information 25, 26 or 27: an IEEE 754 value in 16, 32 or 64 bits. |
| A text string | Major type 3. |
| A byte string | Major type 2. |
| `true`, `false` | The simple values 21 and 20. |
| An array | Major type 4: items in order. |
| A map | Major type 5: entries, each a key that is a text string and a value that is an item. |

Each item has one spelling, and a host MUST write that spelling and MUST refuse every other:

- **Heads.** The argument of a head (an integer's value, a string's length, an array's or a map's count) is
  in the fewest bytes that hold it: in the head byte itself below 24, then in one, two, four or eight bytes.
- **Lengths.** Every string, array and map states its length. There is no indefinite length and no break.
- **Floats.** A float is in the shortest of the three widths that holds its value exactly. Not-a-number is
  the three bytes `f9 7e 00` and no other. Zero is `f9 00 00`: there is no negative zero, as there is none in
  section 2.5. The infinities are `f9 7c 00` and `f9 fc 00`.
- **Text.** A text string's bytes are well-formed UTF-8. They are the characters themselves: nothing is
  escaped and nothing is normalised.
- **Maps.** The entries of a map are in ascending order of the bytes of their keys' spellings, compared byte
  by byte. A key's spelling begins with its length, so a shorter key stands before a longer one, and keys of
  one length are in the order of their UTF-8 bytes. A key appears once. **This is not the member order of
  section 2.3**: a host orders the entries of a map for this encoding and the members of an object for the
  text by two different rules.
- **Nothing else.** No tag (major type 6). No simple value but `true` and `false`: `null` and `undefined`
  have no place, because no value stands for absence (section 4.12). No map key that is not a text string.
- **One item.** A binary document is exactly one item. No byte follows it, and no bytes at all is not a
  document.

Bytes that are not one item in this spelling are not read, and the refusal is the one section 2.6 gives a
text that is not read: the code `InvalidJson`, at the empty path. The code keeps its name in this encoding;
it means that the document has no inside to point into (Appendix A).

Arrays and maps nest at most 512 deep, counting the outermost as one, as section 2.6 bounds a text. A host
MUST read a document nested that deep and MUST refuse a deeper one with the code `LimitExceeded`, at the path
of the first array or map that exceeds the bound.

Unlike section 2.6, nothing more is read than is written. A binary document has no white space, no escape
and no second spelling of a number, so there is nothing for a reader to tolerate.

Corpus: `binary/reject-empty`, `binary/reject-truncated`, `binary/reject-trailing-bytes`,
`binary/reject-indefinite-length`, `binary/reject-head-not-shortest`, `binary/reject-integer-not-shortest`,
`binary/reject-float-not-shortest`, `binary/reject-negative-zero`, `binary/reject-not-a-number-payload`,
`binary/reject-text-not-utf8`, `binary/reject-map-order`, `binary/reject-map-repeat`,
`binary/reject-map-key-kind`, `binary/reject-null`, `binary/reject-tag` and `binary/reject-nesting`.

### 10.3 The item of each type

The item of a value is fixed by the value's declared type. An item of another kind than the table gives is
refused `WrongKind` at the value. No item is read as another: an integer is not read where a float is
declared, a text string is not read where an integer is, and the reverse.

| Type | Item | Refused |
|---|---|---|
| `str` | A text string of the string's characters. | |
| `int` | An integer from -2147483648 to 2147483647. | An integer outside that range: `WrongKind`, as section 4.2 refuses the token. |
| `float` | A float. Never an integer, whatever the value. | |
| `bool` | `true` or `false`. | |
| An enumeration | A text string that is one of the cases. | Another text string: `UnknownTag`. |
| `int64` | An integer from -9223372036854775808 to 9223372036854775807. | An integer outside that range: `OutOfRange`. |
| `decimal` | A text string holding the one spelling of section 4.6. | A text string that is not that spelling: `OutOfRange`. |
| `bytes` | A byte string of the bytes. | |
| `timeOfDay` | An integer: the time since midnight in units of 100 nanoseconds, from 0 to 863999999999. | An integer outside that range: `OutOfRange`. |
| `duration` | An integer: the duration in units of 100 nanoseconds, from -2^63 to 2^63 - 1. | An integer outside that range: `OutOfRange`. |
| A record | A map with one entry for each field that is present, keyed by the field's name. | As section 4.7. |
| A union | A map with the entry `$type`, a text string naming the case, and the case's fields as a record's, in the same map. | As section 4.8. |
| A list | An array of the elements' items, in order. | |
| A tuple | An array with exactly one item per component, in order. | As section 4.9. |
| A map | A map with one entry per entry, keyed by the key. | |
| A set | An array of the elements' items, in the canonical order of section 4.10. | As section 4.10. |
| A keyed map | An array of entries, each an array of two items, the key's and the value's, in the canonical order of section 4.10. Not a map. | As section 4.10. |

**The numeric rule.** A number is an integer item or a float item, and the declared type says which. An
`int`, an `int64`, a `timeOfDay` and a `duration` are integer items; a `float` is a float item, in the
shortest width, with the one not-a-number and the one zero of section 10.2; a `decimal` is neither, and
keeps its digits in a text string, because no item of this encoding holds an arbitrary decimal exactly. So
the three strings by which the text spells a float that is not finite do not exist here, nor do the strings
by which it carries an `int64`, `bytes`, a `timeOfDay` and a `duration`: each of those types has an item of
its own.

**Presence** is the text's. A `required` field is always written, an `optional` one is left out when it has
no value, and an `omitDefault` one is left out at its default and read when it is written there (section
4.7). `nothing` has no item, as it has no text (section 4.11).

**Order.** The canonical order of a set and of a keyed map is section 4.10's and no other: ascending by the
canonical *text* of each element or key, in this encoding as in the text. It is not the order of the items'
bytes. A host that writes a set here orders it exactly as it orders it for the text, so a value has one
order whichever encoding carries it; the keys 1, 2 and 10 stand in the order 1, 10, 2 in both.

A refusal is at the path section 4 gives it: member names and array indices from the document's root, where
an entry of a map is named by its key.

Corpus: `binary/probe`, `binary/probe-low` and `binary/probe-high` each hold one value of every type in the
table. `binary/probe-float-half`, `binary/probe-float-single`, `binary/probe-float-subnormal`,
`binary/probe-float-integral`, `binary/probe-float-not-a-number` and `binary/probe-float-infinity` are the
float in each of its widths. `binary/reject-int-float`, `binary/reject-int-range`,
`binary/reject-float-integer`, `binary/reject-bool-integer`, `binary/reject-bytes-text`,
`binary/reject-int64-text`, `binary/reject-int64-range`, `binary/reject-time-of-day-text`,
`binary/reject-time-of-day-range`, `binary/reject-duration-range`, `binary/reject-decimal-spelling`,
`binary/reject-enum-case`, `binary/reject-tuple-arity`, `binary/reject-set-order`,
`binary/reject-keyed-map-order`, `binary/reject-keyed-map-entry`, `binary/reject-keyed-map-map` and
`binary/reject-map-value` are refused.

### 10.4 The two documents

**The arguments document** is a map with one entry for each argument that is present, keyed by the
argument's name. It is read and written exactly as the map of a record whose fields are the method's
arguments, and every rule of section 5.3 holds of it: arguments are bound by name and never by position, a
method with no argument takes the empty map (the one byte `a0`), an entry that names no argument is refused,
and an argument's constraint is checked after its value is read. An item that is not a map is refused
`WrongKind` at the empty path.

**The result** is the value's item, at the method's declared result type, with no wrapper: a string result
is a text string, an integer result an integer, a list result an array. A method that declares `nothing`
answers no body, as section 5.4 says.

A host MUST write the one binary document a value has. There is nothing else for it to read.

Corpus: `binary/arguments-get`, `binary/arguments-count`, `binary/arguments-find-defaults`,
`binary/arguments-find-all` and `binary/arguments-put` are arguments documents; `binary/result-get`,
`binary/result-find`, `binary/result-find-empty`, `binary/result-count` and `binary/result-probe` are
results. `binary/reject-positional`, `binary/reject-missing-argument`, `binary/reject-undeclared-argument`,
`binary/reject-argument-kind`, `binary/reject-constraint-length`, `binary/reject-constraint-int`,
`binary/reject-union-missing-tag`, `binary/reject-union-tag-kind`, `binary/reject-union-unknown-case`,
`binary/reject-union-undeclared-member`, `binary/reject-record-missing-field`, `binary/reject-result-kind`,
`binary/reject-result-truncated` and `binary/reject-result-undeclared-member` are refused.

### 10.5 Asking for it

The encoding is chosen by the request, one call at a time. Nothing is agreed beforehand and nothing is
remembered by the server.

**A caller asks** by sending the request of section 5.2 with these two parts changed:

| Part | Value |
|---|---|
| `Content-Type` | `application/cbor`, with no parameter. |
| `Accept` | Optional. When present it admits `application/cbor`. |
| Body | The binary document of the method's arguments (section 10.4). Always present. |

`Fuaran-Rpc-Schema` is sent as section 7.2 says and means what it means there: the schema version is of the
arguments and the result, not of their encoding.

**A server that serves the profile** reads checks 3 and 4 of section 5.6 so:

3. The `Content-Type` is `application/json` as section 5.2 says, or `application/cbor` with no parameter. If
   not: `rejected`, category `user`, status `415`. The media type decides the **encoding of the request**.
4. An `Accept` field, when present, admits the media type of the encoding of the request. If not:
   `rejected`, category `user`, status `406`.

An `Accept` field admits a media type when one of its comma-separated ranges is that media type,
`application/*` or `*/*`, and that range's weight is not zero. A range is compared without its parameters
and case-insensitively; a weight is the parameter `q`.

The reply is in the encoding of the request, and in no other:

| The call | The reply |
|---|---|
| Ran, and the method's result is a type | `200`, `Content-Type: application/cbor`, the binary document of the result. |
| Ran, and the method declares `nothing` | `204`, as section 5.4 says. |
| Failed, at any check | As section 5.5 says: the status of section 6.8, `Content-Type: application/json`, the canonical text of one error envelope. |

So the encodings are never mixed in a call that ran: a request in JSON is answered in JSON whatever its
`Accept` field lists, and one in the binary encoding is answered in it. Checks 6 and 7 read the body in the
encoding of the request; a body that is not read is `decode`, subject `arguments`, as it is in the text.

**A server that does not serve the profile** needs no rule of its own. `application/cbor` is not the
`Content-Type` of section 5.2, so check 3 answers `rejected`, category `user`, status `415`, in JSON.

**A caller that asked** reads the reply as section 5.7 says, with step 2 so: status `200` with
`Content-Type: application/cbor` is read as the binary document of the result, and a fault in it is `decode`
with subject `reply`; status `200` with any other `Content-Type` is `decode` with subject `reply` and
`InvalidJson` at the empty path, because the body is not a document of the encoding the caller asked for.
Every other status is read as before, as an error envelope in JSON.

When the answer is `rejected` with category `user` and the HTTP status is `415`, the caller knows that the
call was not run, since check 3 comes before the call is admitted. It MAY send the call again as a request
of section 5.2, in JSON, whatever the method declares, and it MAY remember the answer and send JSON to that
server first next time. It MUST NOT send the same call in the binary encoding again. A server MUST NOT
answer status `415` to a request it ran or may have run.

A caller that never asks sends, and is answered, exactly as sections 5 to 7 say, by a server of either kind.

Corpus: `negotiation/encoding`.

## 11 Batches

The profile `batching` (section 8.3) carries several calls of shape `call` in one request and answers them in
one reply. Each call in a batch is the call it would have been alone: the same method, the same arguments,
the same checks and the same answer. What the batch adds is one route, two documents and an order.

### 11.1 The request

A batch is sent by one HTTP request to

```
POST {base}/$batch
```

The segment `$batch` is not an identifier, so no contract shadows it (section 9).

| Part | Value |
|---|---|
| Method | `POST`. |
| `Content-Type` | `application/json`, as section 5.2 says. |
| `Accept` | Optional. When present it admits `application/json`. |
| Body | The batch (section 11.2). |

The request carries no `Fuaran-Rpc-Schema` field, and a server reads none: each call states the schema
version its arguments are written under, because the calls of one batch may be of methods that serve
different versions. A batch has no binary form in this version (section 10.1).

A server checks a batch request as section 5.6 checks a call, with these differences. Check 1 asks whether
the server serves the profile `batching`; one that does not answers `refused`, reason `unknownMethod`, as for
any route it has not registered. Check 5 is not made of the request: it is made of each call (section
11.3). Check 7 reads the body as a batch (section 11.2) and refuses it as a whole, with `decode`, subject
`arguments`, when it cannot. A request refused at any of these checks ran nothing.

### 11.2 The batch

A **batch** is one JSON object with one member, `calls`: an array of one to 32 calls, in the order the
caller wants them run. Each **call** is an object of these members:

| Member | Holds | When absent |
|---|---|---|
| `method` | The method's name (section 3.9): two identifiers joined by a full stop. | Never absent. |
| `schema` | The schema version the arguments are written under: a positive integer, as section 7.2 states it in the field. | Never absent. |
| `arguments` | The method's arguments document (section 5.3), as a JSON value. | Never absent. |
| `key` | The call's idempotency key (section 11.4). | The call has none. |

A caller writes the canonical text of the batch. The arguments document inside a call is then its canonical
text too, since section 2 gives a document inside a document no other spelling.

A server reads a batch by section 2.6 and then strictly. A fault in the batch refuses the batch as a whole,
before any call runs, at the path of the fault from the root of the batch:

- A body that is not an object: `WrongKind` at the empty path. A member other than `calls`:
  `UndeclaredMember` at that member.
- `calls` absent: `MissingField` at `["calls"]`; not an array: `WrongKind` there; empty: `OutOfRange` there;
  of more than 32 calls: `LimitExceeded` there.
- A call that is not an object: `WrongKind` at the call. A member the table requires that is absent:
  `MissingField` at that member; one of the wrong JSON kind: `WrongKind` there. A member the table does not
  name: `UndeclaredMember` there.
- A `method` that is not a method's name, a `schema` that is not positive, a `key` that is not of the form
  of section 11.4: `OutOfRange` at that member.

What the server cannot know from the batch alone (whether the method exists, whether it serves the version,
whether the arguments read) is not a fault of the batch. It is the call's own answer (section 11.3).

Thirty-two is the bound for every host: a caller MUST NOT send a longer batch, and a server MUST read one of
32 calls and MUST refuse one of 33. A caller with more calls sends more batches.

Corpus: `batch/request-three` and `batch/request-one` are batches; `batch/reject-request-not-object`,
`batch/reject-request-undeclared`, `batch/reject-request-calls-missing`, `batch/reject-request-empty`,
`batch/reject-request-too-long`, `batch/reject-request-call-kind`, `batch/reject-request-method-missing`,
`batch/reject-request-method-name`, `batch/reject-request-schema`, `batch/reject-request-key` and
`batch/reject-request-call-undeclared` are refused.

### 11.3 How a server runs a batch

A server that has read a batch answers each call in it, in order, with the answer the same call would have
had alone. For each call it makes, in this order, the checks of section 5.6 that belong to a call:

1. The method is one the server has registered, and is of shape `call`. If not: `refused`, reason
   `unknownMethod`. A method of shape `stream` or `job` is never run in a batch, whatever the server serves.
2. The method serves the version `schema` states (section 7.3). If not: `versionUnsupported`, with
   `requested` set to it and `served` to the method's `serves`.
3. The arguments are read as the method's arguments document (section 5.3), at paths from the root of the
   arguments document. If not: `decode`, subject `arguments`.
4. The call is admitted and run, as check 8 of section 5.6 says: the caller's authority, the host's policy,
   any approval, the method's rate limit, and the method itself.

A call that fails a check is answered with that envelope and the server goes on to the next call. One call's
failure is never another's.

The calls run in the order of the batch, each after the one before it has finished. A server MAY overlap
calls only where the result cannot differ from running them one after another; a caller that puts a write
before a read in one batch relies on the read seeing the write.

Corpus: `batch/calls`.

### 11.4 The idempotency key

An **idempotency key** names one call across every attempt to send it. It is one to 256 characters, each an
ASCII letter, a digit, `-`, `.`, `_` or `~`.

A caller that gives a call a key MUST give it a key no other call of its has been given, and MUST send that
key on every attempt of the call. In a batch the key is the call's member `key`, so each call of a batch
carries its own; a key shared by two calls of one batch would make one of them the other. On a call sent
alone, the key is the field

```
Fuaran-Rpc-Idempotency-Key: <key>
```

with the same meaning. A field value not of this form is no key.

A server MAY keep the keys it has been sent, and need keep none. A server that keeps a key keeps it for the
caller that sent it, as the host identifies callers, with the method, the canonical text of the arguments
and the answer the call was given. When it is sent a call bearing a key it keeps, from the same caller:

- of the same method with the same arguments, it answers what it answered the first time, and does not run
  the method again;
- of another method or with other arguments, it answers `rejected`, category `user`, and runs nothing.

How long a server keeps a key is the host's. A server never answers one caller's call with the answer it
recorded for another's.

A key does not widen section 5.7's rule of when a call may be sent again. A caller cannot learn from the wire
whether a server keeps keys, so a key makes a second attempt cheaper for a server that keeps it and never
makes one safe that was not.

### 11.5 The reply

A server that read the batch answers it with status `200`, `Content-Type: application/json`,
`Cache-Control: no-store`, and a body that is the **batch reply**: one JSON object with one member,
`replies`, an array of exactly one reply for each call of the batch, in the order of the calls. Each reply is
a union, tagged by `$type` as section 4.8:

| `$type` | The call | Members |
|---|---|---|
| `result` | Ran, and its method's result is a type. | `value`: the result, as a JSON value. |
| `done` | Ran, and its method declares `nothing`. | None. |
| `error` | Failed. | `error`: the error envelope (section 6), as a JSON value. |

The status `200` says that the batch was read, and nothing about any call. Each call's answer is its reply;
no call's reply carries an HTTP status, and no reply carries `415`.

A caller reads a batch reply by section 2.6 and then as follows, knowing the methods of the calls it sent.
A member a reply does not define is ignored, as section 6.9 ignores one in an envelope. Every path is from the
root of the batch reply.

- A body that is not an object: `WrongKind` at the empty path. `replies` absent: `MissingField` at
  `["replies"]`; not an array: `WrongKind` there; of another length than the calls sent: `OutOfRange` there.
- A reply that is not an object: `WrongKind` at the reply. No `$type`: `MissingField` at its `$type`; a
  `$type` outside the table: `UnknownTag` there. A `result` with no `value`, or an `error` with no `error`:
  `MissingField` at that member.
- A `value` is read at the result type of its call's method, as section 5.7 reads the body of a `200`. An
  `error` is read as an error envelope, as section 6.9 reads one.

Corpus: `batch/reply-three` is a batch reply; `batch/reject-reply-not-object`, `batch/reject-reply-length`,
`batch/reject-reply-case`, `batch/reject-reply-value-missing`, `batch/reject-reply-value` and
`batch/reject-reply-error` are refused.

### 11.6 What a caller does with the answer

A caller sent `n` calls in one batch, and the answer decides the outcome of each:

1. No HTTP response arrived: the outcome of every call is `transport` with no `status`, or `cancelled` if the
   caller abandoned the batch.
2. Status `200`. A fault in the batch reply that is not inside one reply's `value` or `error` makes the
   outcome of every call `decode`, subject `reply`, with that refusal. Otherwise each call's outcome is its
   own reply: `result`, the value read at its method's result type; `done`, success; `error`, that envelope.
   A fault inside a reply's `value` or `error` makes that call's outcome `decode`, subject `reply`, with the
   refusal at its path from the root of the value or the envelope, and no other call's. A `done` for a
   method that declares a type is `decode`, subject `reply`, with `InvalidJson` at the empty path; a `result`
   for a method that declares `nothing` is success, and its value is not read.
3. Any other status: the body is read as an error envelope, as section 5.7 says for a call, and that one
   outcome is the outcome of every call. An envelope `refused`, reason `unknownMethod`, at this status means
   that the server serves no batches and ran nothing (section 11.7).

### 11.7 Sending again, and a server without batches

The rule of section 5.7 holds of each call of a batch as of a call sent alone. A call whose outcome the
caller does not know (`transport`, or `cancelled` by the server) may be sent again only if its method is
declared `idempotent`. A call the caller knows did not run (`versionUnsupported`, `decode` with subject
`arguments`, `refused`) may be sent again whatever its method declares. A call that is sent again keeps its
key. So a whole batch may be sent again only when every call in it may be: otherwise the caller sends again
the calls that may be, in a new batch or alone, and the others keep their outcome.

A call answered `versionUnsupported` is sent again under the version section 7.4 chooses, once, as a call of
a later batch or alone.

A server that does not serve the profile answers the batch with `refused`, reason `unknownMethod`, at check 1,
so a caller knows that nothing ran. It MAY then send each call alone (section 5), whatever the methods
declare, and MAY remember not to send that server a batch again.

### 11.8 What goes in a batch

A caller decides which calls travel together. Two rules bound the choice.

- Only calls of methods of shape `call` go in a batch.
- A batch of one call is a batch, and a server answers it as one. A caller that has one call to send SHOULD
  send it alone (section 5), since a call alone is a request every server of the core profile reads. A
  caller that keeps a method out of batches sends each call of it alone.
- A caller MUST NOT put a call of a method that declares `alone` (section 3.3) in a batch: it sends each
  call of it alone, by section 5. Where it sends other calls in a batch at the same moment, the calls it
  sends alone keep their place among them in what it reports to its own code. A server reads a batch that
  holds such a call as any other batch, and answers the call in it: the member binds the caller, and a
  server of `0.3.0` reads no such member.

## 12 Streams

The profile `streaming` (section 8.3) is the wire of a method of shape `stream`: a caller sends one request,
and the server answers with the method's results, any number of them, in order, as a sequence of
**frames**. A stream ends once, with a frame that says how.

### 12.1 The request

A method of shape `stream` is called at the route of section 5.1 by the request of section 5.2, with one part
changed:

| Part | Value |
|---|---|
| `Accept` | Optional. When present it admits `application/json-seq`. |

A server makes the checks of section 5.6, with check 4 asking that an `Accept` field, when present, admit
`application/json-seq`. Every check, and the admission of check 8, is made before the first frame: a request
that fails one is answered as section 5.5 says, with the status of section 6.8 and one error envelope, and
is not a stream. A stream has no binary form in this version (section 10.1).

### 12.2 The reply

A server that admits the call answers it with status `200`, `Content-Type: application/json-seq`,
`Cache-Control: no-store`, and a body that is a sequence of frames, written as the method produces its
results. The body ends when the last frame has been written.

### 12.3 Frames

The body is a JSON text sequence (RFC 7464) whose texts are canonical: each **frame** is the byte `1E`, the
canonical text of one frame document, and the byte `0A`. A canonical text holds neither byte (section 2.4),
so each byte marks a frame's edge and nothing else.

A **frame document** is a union, tagged by `$type` as section 4.8, with three cases:

| `$type` | Is | Members |
|---|---|---|
| `item` | One result. | `id`, `value`: the result, as a JSON value at the method's result type. |
| `end` | The stream ended, and every result was sent. | `id`. |
| `error` | The stream ended in failure. | `error`: an error envelope (section 6), as a JSON value; `id`. |

`end` and `error` are **terminal**. A stream is any number of `item` frames followed by exactly one terminal
frame, and nothing after it. A stream with no result is one `end` frame.

The **frame id** `id` is the frame's position in the stream, from zero: the first frame has `id` `0`, and a
terminal frame's `id` is the number of items before it. It lets a caller check that it has read every frame
in order, and it is not a point a stream can be resumed from (section 12.6).

An `error` frame's envelope is the one section 6 defines, with the meaning it has for a call: `cancelled`
when the server abandoned the stream, `rejected` or `declined` when the method failed, and so on. It is sent
only after the stream has begun. A failure before then is answered as section 12.1 says.

Corpus: `stream/items`, `stream/empty` and `stream/error` are streams of `Catalogue.watch`.

### 12.4 Reading frames

A caller reads a stream as it arrives, frame by frame. Each refusal is at a path whose first step is the
position of the frame it is in, from zero, and whose other steps are inside that frame's document:

- Bytes before the first `1E`, or a frame whose text does not end with `0A`, or whose text is not read by
  section 2.6: `InvalidJson` at the frame's position.
- A frame document that is not an object: `WrongKind` at the frame. No `$type`: `MissingField` at its
  `$type`; one outside the table: `UnknownTag` there. A member the case requires that is absent:
  `MissingField` there; an `id` that is not an integer: `WrongKind` there; an `id` that is not the frame's
  position: `OutOfRange` there. A member a frame does not define is ignored, as section 6.9 ignores one.
- An item's `value` is read at the method's result type; an `error` frame's `error` as section 6.9 reads an
  envelope.
- A frame after a terminal frame: `OutOfRange` at that frame's position.
- A body that ends with no terminal frame: `MissingField` at the position the terminal frame would have had.

Corpus: `stream/reject-not-framed`, `stream/reject-frame-text`, `stream/reject-case`, `stream/reject-id`,
`stream/reject-value`, `stream/reject-error`, `stream/reject-after-end` and `stream/reject-unterminated` are
refused.

### 12.5 What a caller does with a stream

1. No HTTP response arrived: the outcome is `transport` with no `status`. Any status but `200`: the body is
   read as section 5.7 says, and that is the outcome. Status `200` with another `Content-Type` than
   `application/json-seq`: `decode`, subject `reply`, `InvalidJson` at the empty path.
2. Status `200`: each item is delivered to the caller's code as it is read, in order. The stream's outcome is
   success at an `end` frame, and the envelope at an `error` frame.
3. A refusal of section 12.4: the caller stops the stream (section 12.6). The items before the refusal have
   been delivered; the outcome is `decode`, subject `reply`, with the refusal, except a body that ended with
   no terminal frame, whose outcome is `transport` with no `status`: the connection ended early, and nothing
   in the frames was wrong.

A caller MAY call a stream again when its outcome is one it does not know the end of (`transport`, or
`cancelled` by the server) only if the method is declared `idempotent`. A stream called again is a new
stream: it begins again from its first frame.

### 12.6 Stopping a stream

A caller stops a stream by abandoning its request: it closes the response, or the connection under it. No
frame says so. A server that sees its reply abandoned MUST stop producing the stream's results and writes
nothing more. To the caller that stopped it, the stream's outcome is `cancelled`.

A server that abandons a stream it began (it is shutting down, or its own time limit passed) writes an
`error` frame with the envelope `cancelled` if it can, and then ends the body.

This version does not resume a stream, does not carry one over a WebSocket, and does not put one in a batch.

## 13 Jobs

The profile `jobs` (section 8.3) is the wire of a method of shape `job`: work that outlasts the request that
starts it. A **job** is a call that answers at once with a handle; the result comes later, to whoever
watches the job by that handle.

### 13.1 Starting a job

A method of shape `job` is called at the route of section 5.1 by the request of section 5.2. A server makes
every check of section 5.6, and admits the call as check 8 says, before it starts the job: a request that
fails one is answered as section 5.5 says, and no job exists. A server that admits the call starts the job
and answers at once with status `202`, `Content-Type: application/json`, `Cache-Control: no-store`, and a
body that is the job document (section 13.3) of the job as it stands. A job has no binary form in this
version (section 10.1).

A caller reads a `202` to a method of shape `job` as a job document; any other status as section 5.7 says.
Starting a job is a call: the rule of section 5.7 says when it may be sent again, and a key (section 11.4)
names it across attempts. Two starts are two jobs unless the server keeps the key.

### 13.2 The handle

A **handle** names one job. It is one to 128 characters, each an ASCII letter, a digit, `-` or `_`. The
server mints it; to a caller it is opaque. A server MUST make a handle that cannot be guessed from other
handles: one that holds at least 128 bits drawn at random meets this.

A handle is the caller's. A server answers a watch of a handle by a caller other than the one that started
the job, as the host identifies callers, exactly as it answers a handle it does not hold, so a handle that
leaks tells another caller nothing.

### 13.3 The job document

A **job document** is a union, tagged by `$type` as section 4.8, with four cases. Each carries the job's
`handle`.

| `$type` | The job | Members besides `handle` |
|---|---|---|
| `queued` | Has not begun. | None. |
| `running` | Has begun. | `progress`, optionally: a float from 0 to 1, how much of the work is done. |
| `succeeded` | Ended, and its result is ready. | `result`: the result, as a JSON value at the method's result type. Absent for a method that declares `nothing`. |
| `failed` | Ended without a result. | `error`: an error envelope (section 6), as a JSON value. |

`succeeded` and `failed` are **terminal**: a job that reaches one never leaves it. Before then a job is
`queued` or `running`, and moves from `queued` to `running` once. A server that abandons a job ends it
`failed` with the envelope `cancelled`.

A caller reads a job document by section 2.6 and then strictly in what it requires; a member it does not
define is ignored, as section 6.9 ignores one. The refusals, at paths from the root of the document:

- Not an object: `WrongKind` at the empty path. No `$type`: `MissingField` at `["$type"]`; one outside the
  table: `UnknownTag` there.
- No `handle`: `MissingField` at `["handle"]`; one that is not a string: `WrongKind` there; one that is not
  of the form of section 13.2: `OutOfRange` there.
- A `progress` that is not a number: `WrongKind` at `["progress"]`; one outside 0 to 1: `OutOfRange` there.
- A `succeeded` of a method that declares a type, with no `result`: `MissingField` at `["result"]`. A
  `result` is read at the method's result type, at paths below `["result"]`; of a method that declares
  `nothing`, it is not read.
- A `failed` with no `error`: `MissingField` at `["error"]`. An `error` is read as section 6.9 reads an
  envelope, at paths below `["error"]`.

Corpus: `job/queued`, `job/running`, `job/running-progress`, `job/succeeded` and `job/failed` are job
documents of `Catalogue.export`; `job/reject-not-object`, `job/reject-state`, `job/reject-handle-missing`,
`job/reject-handle`, `job/reject-progress`, `job/reject-result-missing`, `job/reject-result` and
`job/reject-error` are refused.

### 13.4 The handle document

A **handle document** is one JSON object with one member, `handle`, a handle: `{"handle":H}`. It is the body
of a watch (section 13.5). A server reads it by section 2.6 and then strictly: a body that is not an object is
refused `WrongKind` at the empty path; no `handle`, `MissingField` at `["handle"]`; one that is not a string,
`WrongKind` there; one not of the form of section 13.2, `OutOfRange` there; another member,
`UndeclaredMember` at that member.

Corpus: `job/handle` is a handle document; `job/reject-handle-document-missing` and
`job/reject-handle-document-undeclared` are refused.

### 13.5 The watch

A caller follows a job by **watching** it, with one HTTP request to

```
POST {base}/$watch
```

| Part | Value |
|---|---|
| Method | `POST`. |
| `Content-Type` | `application/json`, as section 5.2 says. |
| `Accept` | Optional. When present it admits `application/json-seq`. |
| Body | The handle document of the job (section 13.4). |

The request carries no `Fuaran-Rpc-Schema` field: the job's result is written under the schema version of
the request that started it. A server checks a watch as section 5.6 checks a call, with these differences:
check 1 asks whether it serves the profile `jobs`; check 4 asks that an `Accept` field, when present, admit
`application/json-seq`; check 5 is not made; check 7 reads the body as a handle document, and refuses it with
`decode`, subject `arguments`; and check 8 asks whether the caller holds the handle (section 13.2), and
answers `rejected`, category `notFound`, when it does not.

A watch the server admits is answered as a stream is (section 12.2), with the frames of section 12.3, whose
items are job documents of the job. The first item is the job as it stands. After it the server sends an
item at each change of the job's state, a change of `progress` included; it MAY leave out a state that a
later one has already replaced, and MUST NOT leave out the terminal one. The terminal state is the last item,
and an `end` frame follows it. An `error` frame ends a watch the server abandons, and says nothing of the job.

Corpus: `stream/watch` is a watch of a job of `Catalogue.export`.

### 13.6 Stopping a watch, and watching again

A caller stops a watch as it stops a stream (section 12.6), and **stopping a watch never cancels the job**:
the job runs on, and its handle still names it. A caller that watches again with the same handle is
answered with the job as it then stands, so a caller that kept the handle (in its model, across a reload of
its own) takes up the job where it is. Watching is a read: a caller MAY watch a job again whenever it likes.

How long a server holds a job after it ends is the host's. A handle the server no longer holds is answered
`rejected`, category `notFound`.

This version gives a caller no request that cancels a job.

## Appendix A Decode codes

The codes of a refusal (section 4.13). The set is closed, and the names are written exactly so. They are the
codes of `DecodeCode` in the published `Fuaran.Core.Wire` package.

| Code | Means |
|---|---|
| `InvalidJson` | The document was not read at all: a text (section 2.6), or the bytes of a binary document (section 10.2). Always at the empty path. |
| `MissingField` | A member that is required is absent. At the path the member would have. |
| `WrongKind` | A value of another JSON kind than the type takes, or an item of another kind (section 10.3). At the value. |
| `UnknownTag` | A string outside a closed set: an enumeration's cases, a union's cases, a closed set of the envelope. At the string. |
| `OutOfRange` | A value of the right kind that is not a value of the type: a spelling that is not canonical, a set out of order, a tuple of the wrong length, a value outside a constraint. At the value. |
| `UndeclaredMember` | A member that names nothing declared. At the member. |
| `LimitExceeded` | The document is past a bound: the nesting bound of sections 2.6 and 10.2, or a size the host reads. |
| `NotAdmitted` | The value is of a kind the reader's vocabulary does not admit. No rule of this version gives it; a host carries it when a decoder beneath it does. |
| `SchemaFault` | The declaration the document was read against is itself at fault. No rule of this version gives it; a host carries it when a decoder beneath it does. |

## Appendix B Changes

| Specification version | Change |
|---|---|
| `0.1.0` | The first version: the contract document and its identity, the value encodings, the HTTP binding of a call, the error envelope, version negotiation, and the profile `core`. |
| `0.2.0` | The profile `binary` (section 10), which was a reserved name: a binary encoding of the arguments document and the result, and how a request asks for it. The corpus gains the family `binary`, the vector `negotiation/encoding`, and the vector members `document` and `json`. No vector of `0.1.0` changed its bytes, and a host that conformed to `core` still does, with one rule of `0.1.0` narrowed: the status `415` is now the status of check 3 of section 5.6 alone (section 6.8), where a host might have sent it for another failure. |
| `0.3.0` | The profiles `batching` (section 11), `streaming` (section 12) and `jobs` (section 13), which were reserved names: a batch of calls and its reply, the idempotency key and the field `Fuaran-Rpc-Idempotency-Key`, the frames of a stream, a job's handle, its document and its watch. The corpus gains the families `batch`, `stream` and `job` and the vector members `methods` and, on those families, `document`. No vector of `0.2.0` changed its bytes, and a host that conformed to `core` or `binary` still does. One rule of `0.2.0` changed: the field `Fuaran-Rpc-Idempotency-Key`, which a host of `0.2.0` neither sent nor gave meaning, now has the meaning of section 11.4, and a server that keeps no keys still need give it none. |
| `0.4.0` | Five open points closed, each an addition. A method gains two members of this specification's own, `alone` (section 3.3, section 11.8) and `author` (section 3.3), whose defaults are never written, so a contract that declares neither keeps its identity. A contract whose methods reach a member of the language that changes the wire form (section 3.5), such as an inline record or a union keyed by presence, is not well-formed (section 3.6): `0.3.0` gave such a type no wire form. A path index below zero in an error envelope is refused at the item (section 6.9), which `0.3.0` could be read to place at `path`. Section 5.6 says who removes the white space around a field value. The corpus gains the kind `reject` in the family `contract`, with no `expected`; the reply of a method that declares `nothing`, an empty file with no `value`; and the vectors `negotiation/field-lines` and `error/reject-path-index-negative`. No vector of `0.3.0` changed its bytes, and a host that conformed to a profile of `0.3.0` still does, save in two things: it must now refuse the contracts of section 3.6 it may have read, and read a contract that writes `alone` or `author`, which it may have refused. |

Until `1.0.0` a version may change a rule of an earlier one, and this table says so when it does. From
`1.0.0`, a change that makes a conforming host stop conforming, or a vector change its bytes, raises the
first number.
