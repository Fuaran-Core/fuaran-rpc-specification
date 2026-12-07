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
