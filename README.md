# Fuaran.RPC specification

The specification of the Fuaran.RPC invocation protocol and its conformance corpus: the normative text, and the
fixtures a host in any language certifies against. The specification and the corpus are canonical; no single
implementation is.

Fuaran.RPC calls a method that is declared once, as data, in a contract document. The declaration says what
the method takes and answers, what it reads or changes, who may call it and which schema versions it serves.
This repository specifies everything around that declaration that two hosts must agree on: the bytes of a
request and a reply, the one envelope a failed call is answered with, and how a caller and a server settle
on a schema version.

## What is here

| Path | What it is |
|---|---|
| [`spec/fuaran-rpc.md`](spec/fuaran-rpc.md) | The normative text. |
| [`corpus/manifest.json`](corpus/manifest.json) | The index of the corpus, written for a program to read. |
| `corpus/<family>/` | The vectors. A file's bytes are the wire document: JSON in a `.json` file; in the `binary` family CBOR in a `.cbor` file with the JSON text of the same value beside it; in the `stream` family a sequence of JSON frames in a `.seq` file. |
| [`tools/`](tools) | What produces and checks the corpus, on Node's standard library alone. |
| [`DECISIONS.md`](DECISIONS.md) | Why the text says what it says, where it had a choice. |
| `run.ps1` | The gate. `verify.ps1` forwards to it. |

## Certifying a host

A host certifies for a **profile**, in a **role** (caller, server, or both). This version defines five:

- `core`: a single call over HTTP in JSON, with no batching, no streaming and no jobs.
- `binary`: the same call with its arguments and its result in deterministic CBOR, for a caller that asks
  with `Content-Type: application/cbor`. It adds to `core`. A failure is still answered in JSON, a server
  without the profile refuses the request before running it, and the caller may then send it in JSON. A
  connection that does not ask is unchanged.
- `batching`: several calls in one request to `{base}/$batch`, answered in one reply, each call as it would
  have been answered alone; and the idempotency key that names a call across its attempts.
- `streaming`: a method of shape `stream`, answered with its results as a sequence of frames that ends once.
- `jobs`: a method of shape `job`, answered at once with a handle, and the watch that follows the job by it.

Each of the last four adds to `core` and needs nothing else.

1. Clone this repository beside the host, or fetch it in the host's build.
2. Read `corpus/manifest.json`. Never list the directory: the manifest is the only index.
3. Run every vector whose `profile` and `roles` match the claim, as section 8.6 of the text says for its
   `kind`.
4. Fail when the number of vectors run is not the number the manifest lists.

The manifest records each file's SHA-256 digest, the value its bytes encode, and for a document that must be
refused, the code and the path of the refusal. For a binary document that round-trips it also names the
paired JSON text, and a harness converts each of the two files into the other.

A `.cbor` file is bytes, and a `.seq` file ends each frame in a line feed. `corpus/.gitattributes` keeps a
checkout from rewriting either; a host that copies the corpus by another route must copy it byte for byte.

## Running the gate

```
pwsh ./run.ps1
```

It needs PowerShell 7 and Node, and nothing else. It checks that the emitter still reproduces every vector
from its model, that the manifest still describes the tree and every vector is cited by a clause of the
text, that nothing here names what is not public, and that each of those checks fails when it should.

To regenerate the corpus after a change to the text and the models:

```
node tools/emit.mjs --write
```

## Licence

Apache-2.0. See `LICENSE` and `NOTICE`.
