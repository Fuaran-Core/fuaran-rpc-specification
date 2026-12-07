# Decisions

Why this repository is shaped as it is, and why the text says what it says where it had a choice. Each entry
is numbered and dated, and a later entry that changes an earlier one says so. Section numbers are those of
[`spec/fuaran-rpc.md`](spec/fuaran-rpc.md).

## D1. The specification lives in a public repository of its own (2026-12-07)

**Decision.** The Fuaran.RPC specification and its conformance corpus live here, in a public Apache-2.0
repository that holds nothing else. No implementation's repository defines them.

**Why.** A host in any language certifies against the text and the corpus. If they sat inside one
implementation's repository, that implementation would be the specification in practice: its tests would be
the oracle, its release rhythm would be the specification's, and a second host would be certifying against a
neighbour rather than a standard. A repository of its own makes the text the thing that is versioned, makes
a change to a rule visible as a change here before it is a change anywhere else, and lets a host fetch the
corpus with no credential and no dependency on another host's build.

**What follows.** The repository carries its own gate (`run.ps1`; `verify.ps1` forwards to it), which runs
on PowerShell and Node's standard library with nothing to install: the emitter reproduces the corpus from
its models, the manifest describes the tree and every fixture is cited by a clause, and a publication sweep
finds nothing private. `gate-reads.json` records that the gate reads every file, because the sweep does.

## D2. Arguments are bound by name (2026-12-07)

**Decision.** A request's body is one JSON object with a member per argument, named by the argument
(section 5.3). It is never an array in declared order.

**Why.** Four reasons, any one of which would do.

- The interface definition language already says the name is the address: its own text calls an argument's
  name "the address a caller binds the value at", and classes adding an optional argument as an additive
  change. That is true only on a wire that names arguments. On a positional wire an argument added anywhere
  but the end moves every argument after it.
- A canonical document has no `null` (section 2.2), so an array cannot leave a middle argument out. Absence
  is a member that is not written, and only an object can not write a member.
- A refusal's path names the argument (`["limit"]`) instead of its position, which is what a person fixing
  the call needs and what does not change when the declaration is reordered.
- One rule serves twice: the arguments document is read and written exactly as a record is (section 4.7), so
  a host has one codec for both.

**Cost.** A caller written for a positional wire must change how it writes a request. Section 7.5 says so.

## D3. A request states one schema version, in `Fuaran-Rpc-Schema` (2026-12-07)

**Decision.** The request header `Fuaran-Rpc-Schema` carries exactly one positive integer, and is required
(section 7.2). There is no list of acceptable versions, no version echoed on the reply, and no second header
for a protocol version.

**Why one version.** The body exists in one form, so the request can truthfully state only one. A list would
make the server choose how to read bytes that were already written. Negotiation is therefore a second
request, which is safe because the first was not run (section 7.4), and it is a pure function of two sets,
which a table in the corpus holds (`negotiation/choose`).

**Why this name.** Every header of this specification begins `Fuaran-Rpc-`, so the prefix can be reserved
whole (section 9). A new name also keeps this wire apart from any earlier one a host still serves: which
header a request carries says which wire it is on, with no guessing from the body (section 7.5).

**Why required.** A server that guessed a version for a request that stated none would be reading bytes under
rules their writer may not have followed. The answer to an unstated version names what is served, so the
caller can correct itself in one step.

## D4. Identity is of the declaration, over the whole document (2026-12-07)

**Decision.** A contract document's identity is the SHA-256 digest of its canonical text; a contract's
identity is that digest with the contract's name (section 3.8). A host given another spelling of the same
declaration computes the same identity.

**Why the whole document.** A method's wire form depends on declarations outside the contract: the records,
enumerations and unions its arguments use. A digest of the contract alone would stay the same while the bytes
of a request changed. A digest of the contract's closure would be exact and needs a rule for what the closure
is; nothing needs that precision yet, and it can be added later under another name without changing this one.
The cost of the simple rule is that an unrelated edit to the document changes the identity, which errs on the
side of noticing.

**Why of the declaration.** Reformatting a file must not change what it identifies. So the digest is defined
over canonical text, and section 3.7 makes canonicalising a total function: sets are sorted, sequences keep
their order, defaults are left out. The published reference reader of the interface definition language
accepts all of those spellings and writes the same canonical text for them, which is what
`contract/catalogue-respelled` holds a host to.

## D5. The error envelope is one closed union, and a reader ignores what it does not know (2026-12-07)

**Decision.** A failed call is answered with one of seven cases (section 6.1). The cases, reasons, categories
and codes are closed. A reader ignores a member it does not know, and refuses a case, reason, category or
code it does not know (section 6.9).

**Why closed.** A caller's code can then name every way a call fails and a compiler can check that it did.
An open set turns every caller into a guesser.

**Why the asymmetry.** The envelope is the part of the protocol most likely to grow: a later profile will
want to say more about a failure. A member can be added without breaking a caller only if callers ignore
members, so they do. A case cannot be ignored: a caller that does not know it cannot act on it. So a new case
is never sent to a caller that has not asked for the profile that defines it (section 9). Records and unions
of a contract stay strict (section 4.7): there the declaration, not this text, says what members exist.

**Why `unknownMethod` is a refusal and `notFound` a rejection.** One is about the route and is known before
anything runs; the other is the method's own answer about its data. A caller retries, reports and caches
them differently, and merging them would make it guess from a message.

**Why `declined` stands beside `rejected`.** A method often has an error of its own to give: its answer is
a value, or its own message saying why not. Without a case for that, the error has to travel inside the
result type, and every caller then unwraps two levels: did the call fail, and if not, did the method. With
`declined` the method's own error is one of the seven ways a call fails, and a call's outcome is one level
deep. It is not folded into `rejected` because `rejected` promises a category a caller may act on, and the
method's unclassified error has none: giving it `user` by default would make that category mean "anything a
method said", and a caller could no longer trust it. A method that can classify its failure uses `rejected`;
one that cannot, or need not, uses `declined` (sections 6.4 and 6.7).

**Why `declined` is answered `422` by default.** The request was well-formed and was read, and the method
could not do what it asked: that is what `422` says, and it is the status `rejected` under `validation`
already has, its nearest neighbour. It is not a `5xx`, because nothing says the host failed (that is
`rejected` under `system`), and not `400`, which this binding keeps for a request that could not be read or
that the method turned down under `user`. The status decides nothing in any case (D6).

**Why the decode entry is exactly `{code, expected, message, path}`.** It is the object the published
reference decoder already writes for a refusal. A host built on that decoder sends what it has, with no
mapping to get wrong.

## D6. The HTTP status is a courtesy; the envelope decides (2026-12-07)

**Decision.** Section 6.8 gives a default status for each envelope. A caller never decides on the status what
the envelope decides, and a reply it cannot read as an envelope is `transport` with that status
(section 5.7).

**Why.** Statuses are rewritten by proxies, gateways and load balancers, and several envelopes share one.
Making the body the only discriminator means a host behind such machinery still conforms, and a caller has
one place to look. The default table exists so that the machinery in between sees something sensible. An
unreadable error body is reported as `transport` and not as a decode failure because it is almost always a
page some intermediary wrote, and the status is then the most useful thing the caller has.

## D7. Canonical text is the published reference's, rule for rule (2026-12-07)

**Decision.** Sections 2 and 4 state the rules of the published `Fuaran.Core` packages exactly, including
where another choice would have been as good: the float layout and its exponent thresholds, an integer token
outside the 32-bit range being a float, an integer token past 2^53 being read only when it is a float's
canonical text, the 512 nesting bound, an unpaired surrogate escape read as U+FFFD, sets ordered by code
point and members by UTF-16 code unit, and `WrongKind` for an integer out of range.

**Why.** A contract is data of that interface definition language, and its values already have one spelling
there with vectors behind it. A second, slightly different canonical form for the same values would be a
permanent source of hosts that pass one corpus and fail the other. Where the reference's rule is surprising
it is stated plainly and a vector pins it (`request/reject-int-range`, `request/reject-integer-past-2-53`,
`request/reject-set-utf16-order`).

**How it was checked.** While this corpus was written, every vector was run against the released
`Fuaran.Core.Idl` 0.47.1 from its public package feed: each contract vector was parsed and rendered back,
each request and reply value was decoded at its declared type, and each refusal's code and path compared.
All agreed. The vectors that state a rule of this specification alone (the arguments document's own refusals
and an argument's constraint) have no counterpart there. That check is not part of the gate: see D8.

**One rule without a vector.** The unpaired surrogate escape. It is stated (section 2.6) so that no host is
left to choose, and it is not in the corpus, because a host whose JSON library refuses such an escape should
not fail certification over a text no conforming writer produces.

## D8. One emitter, a reference decoder, and no implementation in the gate (2026-12-07)

**Decision.** The gate runs on Node's standard library alone. `tools/emit.mjs` writes the corpus from models;
`tools/wire.mjs` holds reference codecs written from the text, and the emitter runs every vector through
them, refusals included; `tools/check-manifest.mjs` checks the tree against the manifest and the text without
reading the emitter or its models. There is no JSON Schema directory and no second emitter in another language.

**Why a reference decoder.** A `reject` vector's expected code and path would otherwise be typed in and
believed. With the decoder, the gate fails when the text (as the decoder reads it) does not give the refusal
the vector states, and when a tolerated spelling does not read as the value it names.

**Why no implementation.** D1. If the gate needed a particular host's packages to pass, that host would be
the oracle again. The check against the published reference (D7) was done while writing and is repeated by
the first host that certifies, in that host's own gate, where it belongs.

**Why no schemas.** A schema the gate does not validate against drifts, and validating needs a package this
gate does not otherwise need. The manifest check enforces the manifest's shape directly. A schema can be
added the day something consumes it.

**What this leaves.** One emitter cannot show that two people reading the text separately would write the
same bytes. The first independent host does that. Until one certifies, the corpus has been reproduced by one
program written from the text and checked against one published reference.

## D9. The core profile has no idempotency key (2026-12-07)

**Decision.** This version defines when a caller may send a call again (section 5.7) and nothing more. The
header name `Fuaran-Rpc-Idempotency-Key` is reserved (section 9) and has no meaning yet.

**Why.** A key earns its place where one request carries several calls, some of which ran and some of which
did not; that is the batching profile, and the key's form belongs with it. For a single call the declaration
already says enough: a method declared `idempotent` is safe to send twice, and one that is not is sent again
only when the caller knows it did not run. Defining a key now, before the profile that needs it, would be
defining it twice.

## D10. How many faults a reader reports is not fixed (2026-12-07)

**Decision.** A reader may stop at the first fault or report several, in the order it met them
(section 4.13). The corpus's `reject` vectors hold one fault each, and for those the code and the path are
fixed.

**Why.** Readers are built both ways, and neither is wrong: stopping early is cheaper and safer against
hostile input, reporting everything is kinder to a person. Fixing the count would force one design on every
host for no gain to interoperability, since a caller acts on the first fault in either case. What must not
vary is what a single fault is called and where it is, and that is what the vectors hold.

## D11. A core server does not register streams or jobs (2026-12-07)

**Decision.** Under the core profile a method of shape `stream` or `job` is not registered, and a request
for one is answered `refused` with reason `unknownMethod`, like any other route the server does not have
(section 8.2).

**Why.** The profile has to be bounded so that a host certifies without implementing those wires. The
alternative, a distinct answer that says "this method exists and I do not serve its shape", would be a case
or a reason that exists only for hosts that are incomplete, and would tell a caller about routes the server
has decided not to expose. A core caller still reads the whole contract document, because identity is over
the whole of it (D4): the fixture contract declares all three shapes for that reason.

## D12. The manifest states values, not just bytes (2026-12-07)

**Decision.** Each vector's manifest entry carries the value its bytes encode, in a notation that is
deliberately not the wire form where the two could be confused: bytes are hexadecimal, a union is
`{case, fields}`, a set and a keyed map are in any order, and an `omitDefault` member is always present
(section 8.5). A decimal, an `int64`, a time of day and a duration are their canonical text.

**Why.** A vector that says only "these bytes round-trip" lets a codec pass that decodes to the wrong value
and encodes it back faithfully. Stating the value separately makes ordering, default omission and base64 the
host's work to get right. The four text-carried scalars are given as their text because the text is the
value: no host type holds every decimal, and the published reference binds all four to their canonical text
for that reason.

## D13. Fixture bytes hold no carriage return (2026-12-07)

**Decision.** No vector file holds a carriage return, and the manifest check refuses one.

**Why.** The repository pins line endings so that a checkout on any system reads the bytes the manifest
describes. A file with a carriage return and line feed pair would be rewritten by that rule and stop matching
its digest. So carriage return as white space (section 2.6) is stated in the text and exercised by no vector;
a host's own tests should cover it.

## D14. The specification version starts at 0.1.0 (2026-12-07)

**Decision.** This is version `0.1.0`. Until `1.0.0` a version may change an earlier rule, and Appendix B
says so when it does.

**Why.** No independent host has certified yet (D8), and the profiles that complete the protocol are not
written. Calling this `1.0.0` would promise a stability nothing has tested. A `1.0.0` waits at least for a
second host to certify against the corpus unchanged.

## D15. The binary profile is a transport encoding of two documents (2026-12-07)

**Decision.** The profile `binary` (section 10, version `0.2.0`) encodes a method's arguments document and
its result, and nothing else. The contract document, its identity, the error envelope and the manifest stay
canonical JSON. Every identity, digest and address this specification defines is still computed over
canonical text.

**Why.** The two documents are the whole of what a call carries when it works, so they are where a smaller,
faster encoding pays. Everything else is either read once (a contract document), read by a person as often
as by a program (an error), or the pre-image of an identity that must not have two values.

No decision taken anywhere makes a binary encoding the pre-image of an identity, a digest or a signature.
Whether one ever will be is open, and this profile does not prejudge it: its rules are rules for bytes in
transit. In particular its numeric rule (D17) is chosen for a typed wire and is not offered as the rule of
an identity encoding, which would have to work without a declared type.

**What a batch or a frame is in this encoding.** Nothing, in this version. The profiles `batching`,
`streaming` and `jobs` are still reserved, and section 10.1 says that until one of them rules, a frame of
any of them is canonical text. A later profile that carries several calls in one request decides for itself
whether its frame has a binary form; it inherits the two documents of section 10.4 unchanged if it does.

## D16. A binary document is the image of a JSON document (2026-12-07)

**Decision.** Section 10 defines an item for each type and then says that a binary document stands for
exactly one canonical text, and each canonical text for exactly one binary document. A fault that sections
4 and 5.3 describe has, in the binary encoding, the same code at the same path.

**Why.** Two encodings with two sets of rules drift. Defining the second as the image of the first means
there is one statement of what a record, a union, an optional argument, a constraint or a canonical order
is, and the binary encoding cannot disagree with it. It also lets a host implement the binary reader as a
conversion in front of the decoder it already has, so that one decoder judges both encodings, and whatever
that decoder is known to do is known of both.

It is why the corpus pairs each binary document with its text (D20): the pair is the testable form of the
claim.

**Rejected.** A self-contained definition, with its own optionality and refusal rules. It would have read
more easily in isolation and been a second protocol.

## D17. Each type has one item, and a number's kind is its type's (2026-12-07)

**Decision.** The item of a value is fixed by its declared type (section 10.3). A float is always a float
item, in the shortest of the three widths, with one not-a-number and one zero; an integer type is always an
integer item; no item is read as another. `int64`, `timeOfDay` and `duration` are integers, `bytes` is a
byte string, and `decimal` keeps its digits in a text string.

**Why.**

- *A float is never an integer item.* RFC 8949's deterministic rules leave a choice here and some profiles
  of it write an integral float as an integer. With a declared type that saves a byte or two and costs the
  rule that a value has one item per type: a reader would have to accept two kinds where a float is
  declared. The type is known on both sides, so the kind is fixed and the reader is strict.
- *Not-a-number and the infinities are float items.* The text spells them as strings because JSON has no
  number for them (section 2.5). CBOR has, so the strings are not carried over.
- *No negative zero.* Section 2.5 writes every zero as `0`. A binary document that distinguished the two
  zeros would stand for no canonical text, or for one that reads back differently.
- *The scalars the text carries in strings take their natural item.* They are in strings in JSON because no
  JSON number holds them in every host (section 4.6). A CBOR integer holds an `int64` exactly and a byte
  string holds bytes, so the reason is gone. A time of day and a duration are counts of 100 nanoseconds, the
  unit the text's seven digits already imply.
- *A decimal stays text.* No item used here holds an arbitrary decimal exactly, and the tagged forms CBOR
  offers would bring tags into an encoding that otherwise needs none. The text's one spelling is already a
  canonical form.
- *An `int` outside 32 bits is `WrongKind`, an `int64` outside 64 is `OutOfRange`.* These are the codes
  sections 4.2 and 4.6 give the same faults, kept so that D16 holds.

## D18. One canonical order for a set, in both encodings (2026-12-07)

**Decision.** A set and a keyed map are in the order of section 4.10 in the binary encoding too: ascending
by the canonical *text* of each element or key. The entries of a CBOR map (a record, a union, a map, an
arguments document) are in RFC 8949's order, by the bytes of their keys.

**Why.** The order of a set is part of the value's one spelling, and a host computes it once, from the
value. If the binary encoding ordered a set by its items' bytes, a host would hold two orders for one
value, and converting a document between encodings would mean sorting it again, with the keys 1, 2 and 10
changing places. Under one order a conversion is structural.

The entries of a map are different: their order is not a property of the value but of the spelling of an
object, the text has its own rule for it (section 2.3), and RFC 8949's rule is what every deterministic
CBOR writer already implements. Section 10.2 says in so many words that the two differ.

**Cost.** A host that writes a set in the binary encoding computes the canonical text of its elements to
order them. For the scalar element types a set usually has, that is the value's own spelling.

## D19. The binary reader reads one spelling, and keeps the refusal codes (2026-12-07)

**Decision.** A binary document is read only in the spelling it is written in. Everything else is refused,
with the code `InvalidJson` at the empty path for bytes that are not one item in that spelling, and
`LimitExceeded` for nesting past the bound of section 2.6. No new code is added to Appendix A.

**Why.** Section 2.6 reads more than section 2 writes because JSON is written by hand and by many writers.
A binary document is written by a program from a declaration, so there is no one to be lenient to, and a
second accepted spelling would be a second pre-image for anything computed over the bytes.

The code keeps its name because Appendix A is a closed set shared with a published decoder, and the code
means "this document was not read at all", which is as true of bytes as of text. A second code for the same
event would make every caller handle two.

## D20. The request's media type chooses the encoding, and `415` means "not run" (2026-12-07)

**Decision.** A caller asks for the binary encoding by sending `Content-Type: application/cbor`. The reply
to a call that ran is in the encoding of the request; a failure is always the JSON envelope. A server that
does not serve the profile answers with the check it already has (check 3 of section 5.6: `rejected`,
category `user`, status `415`), and a caller that receives that answer may send the call again in JSON.
Section 6.8 now reserves status `415` to check 3.

**Why.**

- *The media type, not a new header.* HTTP already has the field that says what a body is. A server of
  `0.1.0` refuses `application/cbor` at check 3 without knowing this profile exists, so the profile needs
  no rule from a host that does not implement it, and no discovery step.
- *Symmetric.* A request in one encoding answered in another doubles the cases a caller and every
  intermediary must handle and buys nothing: a caller that can write the binary encoding can read it.
  `Accept` is still honoured, as a check, so a caller that lists only another type learns so with `406`.
- *The error envelope stays JSON.* The first reply a caller of this profile may see is a refusal from a
  server that has never heard of it, and that reply is JSON whatever is decided here. A second, binary
  envelope would be read only by callers that must read the JSON one anyway.
- *The fallback is safe because of the order of checks.* Check 3 comes before the call is admitted, so a
  `415` from it means the method did not run, and the resend is safe for a method that is not idempotent.
  That inference needs `415` to mean check 3 and nothing else, so section 6.8, which lets a host send
  another status than the default, now excludes `415` from that freedom. This narrows a rule of `0.1.0`
  and Appendix B says so. No vector changed.
- *Nothing is remembered by the server.* The choice is per request, so there is no state to lose and a
  connection that does not ask is unchanged by construction.

**Rejected.** Asking with `Accept` alone, for a binary reply to a JSON request: it makes the encodings of a
call independent, which is the doubled case above. A header of this protocol's own: it would need a rule
for servers that predate it.

## D21. The binary corpus is pairs, in files that say what they are (2026-12-07)

**Decision.** The family `binary` holds each document as a `.cbor` file. A vector of kind `round-trip` also
has the canonical text of the same value beside it, named by the manifest member `json`, and a harness
crosses the pair in both directions (section 8.6). `corpus/.gitattributes` marks `.cbor` files as not text.
The manifest's `formatVersion` stays `1`.

**Why.** D16 is a claim about two files, so the corpus holds two files and the manifest digests both. A
host that only round-tripped the binary document could pass with a consistent encoding of the wrong value.

The files end in `.cbor` because the rule that every file ends in `.json` existed to let a checkout treat
the corpus as text (D13), and these files are not text: one carriage-return rewrite inside a byte string
changes a digest. The attribute file is the one file under `corpus/` that is not a vector, and the manifest
check requires it.

The format version stays because nothing a harness of `0.1.0` reads has moved: the new members are on
vectors of a profile it does not run, and section 8.5 now says that additions of this kind keep the number.

## D22. Version 0.2.0 (2026-12-07)

**Decision.** This is version `0.2.0`.

**Why.** A profile was added and a rule of `0.1.0` was narrowed (D20), which is more than a correction and,
before `1.0.0`, is what the second number is for (D14). Every vector of `0.1.0` has the bytes it had, and a
host that conformed to `core` under `0.1.0` conforms under `0.2.0` unless it sent status `415` for
something other than check 3.

## D23. What the three profiles keep of an earlier wire, and what they clean (2026-12-07)

**Decision.** The batching, streaming and job profiles start from what an earlier implementation of the same
ideas did, keep its shape where the shape was right, and clean what was a property of one host rather than
of the wire. Nothing here has to match its bytes: that wire is a legacy schema version (section 7.5).

**Kept.**

- A batch is one request to one route, its calls run one after another in order, and each call passes every
  check it would have passed alone. A failure of one call is that call's answer, not the batch's.
- A batch that names a stream or a job is refused, since neither shape fits in one answer per call; and a
  caller whose batch was refused sends its calls one at a time.
- A stream is one request answered by a sequence of frames: results in order, then one frame that ends it
  normally or with an error. Each frame carries an id, so a reader can tell it has missed nothing.
- A job answers at once with a handle that the server mints, a job's result travels with its terminal state,
  and following a job is a stream of its states that ends at the terminal one. A handle is the caller's: to
  anyone else it is answered as if it did not exist.

**Cleaned, and why.**

- *A batch element was a route and a body held as a string, and its answer an HTTP status and a body.* Here a
  call is a method's name, a schema version and the arguments as a document, and a reply is a result, a
  `done` or an error envelope. A status per element carried nothing the envelope does not, and invited a
  caller to decide on it (section 5.5); a body held as a string inside JSON is a second escaping of the same
  text, with no canonical form.
- *A batch carried one set of request headers for every element.* So an idempotency key sent as a header was
  shared by every call of the batch, and two calls with one key are one call to a server that keeps keys.
  Here each call carries its own key (section 11.4), and the schema version is per call, since one header
  cannot state the versions of calls of different methods.
- *A batch's bound was a host's option.* Here it is 32 for every host, so a caller never has to learn it.
- *A whole batch was refused when it named a stream or a job route.* Here the batch is read, and such a call
  is answered `refused` as an unknown method while the rest run: what decides it is the method's shape, which
  the server knows, and the same check answers a method the server does not register at all.
- *A stream was server-sent events.* That grammar has line-oriented fields, a default event name, comments,
  several line terminators and a payload split across `data:` lines, and its browser reader only sends `GET`.
  Every request here is a `POST`, so none of that helps, and each of it is a rule a reader must get right.
  Here a frame is a JSON text sequence (RFC 7464) of canonical texts: one record separator, one canonical
  text, one line feed, with nothing to normalise.
- *A stream's frame id joined a correlation id and an index, and the end frame carried an empty object.*
  Here the id is the frame's position from zero, the terminal frame's id is the number of items, and the
  two terminal frames are cases of one union with the item. The position is enough to check a stream; a
  correlation id is the host's to log, not the wire's.
- *A stream's error frame carried a message alone.* Here it carries the error envelope of section 6, so a
  stream that ends in failure says why in the same closed set a call does.
- *A job's status was its own union, with a failure carried as a message, a separate cancelled state, and a
  progress with no stated range.* Here a job document has four states; a failure carries an envelope, which
  already has `cancelled`; and progress is a float from 0 to 1.
- *A job had status, progress and cancel requests at routes of their own beside the method's.* Here there is
  one: the watch, at one route for every job, because the handle already names the job and the method. A job
  cannot be cancelled by a caller in this version (D27).

## D24. A batch is a document of calls, and a call in it is the call alone (2026-12-07)

**Decision.** A batch is `{"calls":[...]}` posted to `{base}/$batch`; each call names its method, its schema
version, its arguments and optionally its key. The server reads the batch strictly and refuses it whole only
for a fault in the batch itself; whatever depends on the contract (the method, the version, the arguments) is
each call's own answer. The reply is `{"replies":[...]}`, one tagged reply per call, in order, with status
`200`.

**Why.** The point of the profile is that a call means the same in a batch as alone, so every check that
belongs to a call stays with the call and only the checks of the HTTP request belong to the batch. The route
is a segment that is not an identifier, which section 9 already reserves, so no contract can shadow it. The
document is an object with one member, rather than a bare array, so that a later version can add a member
beside `calls` and a reader of this version refuses it loudly rather than misreading it. A server without the
profile answers `refused` at the route, which tells a caller that nothing ran and that it may send the calls
alone.

**Alternatives.** Answering a refused batch with a status of its own was not taken: the closed envelope
already has the case. Running a batch's calls concurrently by default was not taken: a caller that writes then
reads in one batch must see the write.

## D25. The idempotency key: per call, optional to keep, and never what makes a retry safe (2026-12-07)

**Decision.** A key is one to 256 characters of the URL-unreserved set. It is per call: a member of the call
in a batch, the field `Fuaran-Rpc-Idempotency-Key` on a call alone. A server may keep keys, and one that
does answers a repeat from the same caller with what it answered first, and refuses a reused key with other
arguments. The rule of when a call may be sent again is section 5.7's, unchanged.

**Why.** A caller cannot learn from the wire whether a server keeps keys, so a key cannot be what makes a
second attempt of a method that is not idempotent safe. Making every batching server keep keys would make a
server stateful in a way the core profile never asked for. So the key is what lets a server that keeps keys
answer a repeat cheaply and exactly, and the safety of a retry stays where it was: with the method's
declaration. A whole batch may then be resent only when every call in it may be. The character set admits a
key made of a session's nonce, its incarnation, a step and a position joined by full stops, and fits a header
field without escaping. The field had been reserved since `0.1.0` with no meaning; a server that keeps no keys
still ignores it, so a host of an earlier version stays conforming.

## D26. A stream is a JSON text sequence of three frame cases (2026-12-07)

**Decision.** A stream's body is `application/json-seq` (RFC 7464): each frame is `1E`, a canonical text,
`0A`. A frame is `item`, `end` or `error`, its id is its position, and exactly one terminal frame ends the
stream. Every check and the admission are made before the first frame, so a request that fails is answered
as a call is. A caller stops a stream by abandoning the request; there is no frame for it, and no resumption.

**Why.** The media type is registered and its framing is a byte that a canonical text cannot hold, so a
reader splits frames without parsing them and a frame cannot end early. Canonical text makes each frame's
bytes as fixed as any other document of this text, which is what lets the corpus pin them. Ids that are
positions check that no frame was lost or repeated and need no state but a counter. A body that ends with no
terminal frame is told apart from a malformed one: it is a broken connection, whose outcome is `transport`,
while a malformed frame is `decode` of the reply. Resumption would need the server to keep what it sent and
the frame ids to mean a point to resume from; neither is needed to call a stream once, and the phase that
asked for the profile put it out of scope. A WebSocket binding would be a second framing of the same frames,
and nothing here needs it.

## D27. A job is a call that answers a handle, and its watch is a stream of job documents (2026-12-07)

**Decision.** Starting a job is the method's call, answered `202` with the job document. A job document is
`queued`, `running` (with an optional progress from 0 to 1), `succeeded` (with the result, absent for
`nothing`) or `failed` (with an envelope), each with the handle. The watch is `POST {base}/$watch` with a
handle document, answered with the frames of section 12.3 whose items are job documents, ending after the
terminal state. Stopping a watch never cancels the job, and watching again re-attaches. A caller has no
request that cancels a job in this version.

**Why.** A job's start is an ordinary call, so it is checked, admitted, negotiated and retried exactly as a
call is, and its failures before it starts are ordinary envelopes. Answering with the whole document rather
than a bare handle tells the caller the state the job is in without a second request. One watch route serves
every job because the handle names the job and, through it, the method and the schema version of its result.
Making the watch a stream reuses one framing for both profiles, and its first item being the present state is
what makes re-attaching the same act as attaching. A cancel request would need a decision this text does not
yet have: whether a job a caller cancels may still have run, which is a different outcome from a call's
`cancelled`. A server that abandons a job says so with `failed` and the envelope `cancelled`.

A handle is drawn at random and scoped to its caller because it is a capability: anyone who holds it may read
the result. A handle of another caller is answered as an unknown one so that holding a stolen handle tells
nothing.

## D28. The three profiles are JSON alone in this version (2026-12-07)

**Decision.** A batch and its reply, a stream's frames, a job document and a handle document have no binary
form. A server of the profile `binary` answers such a request in `application/cbor` with `415` at check 3.

**Why.** Each of these documents carries other documents inside it: arguments, results, envelopes. A binary
form would need a framing of its own for each, and would need the binary profile's rule that a binary
document is the image of a canonical text to be extended to documents whose parts may be of either
encoding. The status `415` is the one that tells a caller that nothing ran (D20), so a caller that tried the
binary encoding falls back without risk. A later version can add a binary form beside the text, as section 10
was added beside section 5.

## D29. The corpus of the three profiles (2026-12-07)

**Decision.** Three families: `batch` (batches and batch replies, with a table of how a server answers each
call), `stream` (streams and watches, in `.seq` files of frames) and `job` (job documents and handle
documents). A batch reply vector names the methods of the calls it answers in a manifest member `methods`, and
a `document` member says which document a vector of each family is. A refusal's path in these families is
from the root of the whole file, and in a stream its first step is the frame's position. The table of calls
compares an envelope with its sentences free. The manifest's `formatVersion` stays `1`.

**Why.** A batch reply cannot be read without knowing the types of its calls' results, and the manifest is
where every other such fact is kept. A stream is not one JSON text, so it is a file of its own kind, and
`corpus/.gitattributes` keeps a checkout from rewriting its line feeds. The table of calls holds what a
server decides about each call before it runs any, which is the part of section 11.3 a harness can check
without running a method; the messages are free because section 6 makes every message free. Every addition is
a new family, kind of file or member, which section 8.5 says a harness ignores, so the format version holds.

## D30. Version 0.3.0 (2026-12-07)

**Decision.** This is version `0.3.0`.

**Why.** Three profiles were added, which is what the second number is for before `1.0.0` (D14). Every vector
of `0.2.0` has the bytes it had, and a host that conformed to `core` or `binary` under `0.2.0` conforms under
`0.3.0`. The field `Fuaran-Rpc-Idempotency-Key` gained a meaning (D25); a server that keeps no keys still
gives it none.

## D31. A method's `alone` and `author` are this specification's own members (2026-12-07)

**Decision.** Section 3.3 gains two method members, `alone` and `author`. They are named in this text's own
vocabulary, not the language's: section 11.8 already said a call is "sent alone" when it is kept out of a
batch, and `author` answers "whose content is this answer", which is the question as it was put. The language's
reference does not declare either in this version. A host reads them itself and hands the rest of the document
to the language. Each has a default that is never written (section 3.7): `"alone":false` and
`"author":{"$type":"unstated"}`.

**Why.** Both were points a host had to settle outside the contract: a host took a caller's list of methods to
keep out of batches, and a host's generated code took how far to trust each method's answer as a parameter,
each because the contract did not say. A fact about a method is declared once, in the method (section 3.3).
The language's reader refuses a member it does not declare, so a document that writes either member is not one
a reader built on the reference reads unchanged; the text says so in section 3.1 rather than leave a host to
find it. Because the defaults are never written, a contract that declares neither member is the document it
was, byte for byte, and keeps its identity: `contract/catalogue-unstated-written` holds that, and
`contract/catalogue-declared` holds that a contract that says more is a new identity.

## D32. `alone` binds a caller, and a server answers such a call in a batch as usual (2026-12-07)

**Decision.** A caller of the profile `batching` does not put a call of a method that declares `alone` in a
batch (section 11.8). A server reads a batch that holds one as any other batch and answers the call. Only a
method of shape `call` may declare it (section 3.6).

**Why.** A server that refused such a call would refuse batches a caller of `0.3.0` was entitled to send,
since that caller read no such member: the change would not be an addition. The reasons a method is kept out
of batches (its effect is one a person approves call by call, or its answer is one a caller wants the moment it
is ready) are the caller's to act on, and a server loses nothing by answering. A stream or a job never goes in a
batch, so declaring `alone` on one says nothing and is refused as a mistake.

## D33. `author` says whose content an answer is, and no more (2026-12-07)

**Decision.** `author` is a union of three cases: `unstated` (the default: the contract does not say, and it is
the host's to say), `host` (the host's own content: what it computed, holds or decided), and `party` with a
`name` (content a party beyond the host supplied and the host passes on; the name is the host's vocabulary, as
an authority value is). It does not say how far the content may be trusted.

**Why.** The narrowest meaning that answers the question was chosen. Trust is a judgement a host makes of a
party, and the same party may be trusted by one host and not by another; whose words the answer carries is a
fact about the method, the same for every host. The shape mirrors `destination`, which says that what a call is
given leaves the host: `author` says that what a call answers may have come from beyond it. A party is named
rather than enumerated because the parties are the host's, as its authority values are. Content that a model
writes at run time is not declared as a case of its own: which model answers is a fact of the call, not of the
method, and a host that wants to say so names a party.

## D34. A type the language writes in another wire form is not well-formed for a method (2026-12-07)

**Decision.** Section 3.5 names the members of the language that change how a value of a type is written or
read: a record's `inline`, a union's `byPresence`, `tagRule` and `transparentCase`, a case's `hosted`, a field's
and an enumeration's `aliases`, a field's `presence`, and the document's `wire`. A method that reaches a type
declaring one of them is not well-formed (section 3.6), and "reaches" is defined.

**Why.** Section 4 gives each type one wire form, and these members give some types another, which this text
never stated. A host built on the language's reference would write such a value one way, and a host built from
this text alone could not write it at all, so two conforming hosts would disagree on the wire. Refusing the
contract is the narrowest close: it changes nothing for a contract that uses none of them, and a later version
may give any of them a wire form as an addition. `contract/reject-inline-record` and
`contract/reject-presence-keyed-union` are documents the language reads as well-formed and this text refuses.

## D35. A negative path index is refused at the item (2026-12-07)

**Decision.** In an error envelope, a path item that is an integer below zero is `OutOfRange` at the item,
`["errors", i, "path", j]`. A `served` list with an item that is not positive is still refused at `served`.

**Why.** Section 6.9 listed the negative index among the faults refused "at that member", which could be read
as the member `path`. The item is what cannot name a place, as an item of the wrong kind is refused at the item;
the reference reader and the first host already placed it there. `served` is different: its rule is one about
the list (positive, ascending, one or more), so it stays at the list. `error/reject-path-index-negative` holds
the item.

## D36. HTTP's layer removes the white space around a field value, and nothing else does (2026-12-07)

**Decision.** Section 5.6 says the spaces and horizontal tabs around a field value are removed by the HTTP layer
that parses the request (RFC 9110, section 5.5), and that the checks remove nothing more: a value still holding
white space is read as written, so a schema version or an idempotency key with white space in it is none.
`negotiation/field-lines` gives field lines as they arrived.

**Why.** Section 7.2 read a value "after HTTP has removed the white space", without saying who removes it, and
two hosts that each left it to the other would read `' 2'` differently. Placing it in HTTP's layer, and limiting
it to what HTTP defines as white space, means a check is a function of the value it is handed. A no-break space
and other white space are part of the value, as HTTP says.

## D37. Refused contracts, and the reply of a method that declares nothing, join the corpus (2026-12-07)

**Decision.** The family `contract` gains the kind `reject`. Such a vector has no `expected`: a host passes it
when it refuses the document. The reply of a method that declares `nothing` is a `reply` vector of kind
`round-trip` whose file is empty and which has no `value`; a caller reads it as the body of a `204` and of a
`200`. `reply/reject-empty` is an empty body where a type is declared, refused with `InvalidJson` at the empty
path.

**Why.** A refusal of a contract document does not cross the wire, so a code and a path for it would be a
promise this text has no use for: hosts report it in their own terms. What a harness can hold is that the
document is refused. The empty reply was stated in section 5.4 and had no vector, so a host that wrote `null`
or `{}` for it conformed by every test. An empty file is the reply's bytes exactly, which section 8.4 asks of
every vector; the manifest's check accepts it for a reply with no value, and only for one.

## D38. Version 0.4.0 (2026-12-07)

**Decision.** This is version `0.4.0`.

**Why.** Each of the five points is an addition, which is what the second number is for before `1.0.0` (D14).
Every vector of `0.3.0` has the bytes it had. A host that conformed to a profile of `0.3.0` conforms under
`0.4.0` save in two things Appendix B names: it must refuse the contracts of D34 it may have read, and read a
contract that writes `alone` or `author`, which a reader built on the language's reference refuses until that
reader declares them.
