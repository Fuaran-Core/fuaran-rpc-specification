# Contributing

This repository is a specification and the corpus that holds implementations to it. The text and the corpus
move together or not at all.

## Developer Certificate of Origin

Contributions are accepted under the [Developer Certificate of Origin](https://developercertificate.org/).
Sign off each commit with `git commit -s`.

## One change, every artefact

A change to any rule (a member, an order, an encoding, a refusal, a status) updates all of these in one
change:

1. the normative text, [`spec/fuaran-rpc.md`](spec/fuaran-rpc.md), and its version and Appendix B;
2. the reference codecs in [`tools/wire.mjs`](tools/wire.mjs) and, for a rule of canonical text,
   [`tools/canonical.mjs`](tools/canonical.mjs);
3. the vector models in [`tools/vectors.mjs`](tools/vectors.mjs), with a vector for the new rule: one that
   is canonical, and one for each spelling it refuses;
4. the corpus and its manifest, regenerated with `node tools/emit.mjs --write`, never edited by hand;
5. where the change closes a choice, an entry in [`DECISIONS.md`](DECISIONS.md) saying why.

Every host that certifies against the corpus then moves its codec. A change that cannot be followed there
is not ready.

## Rules for the text

- Normative statements use the key words of RFC 2119 in capitals, and say who must do what.
- Every vector is cited, by its id, in the section its `clause` names. The gate refuses a vector no clause
  cites and a citation of a vector that does not exist.
- The text never states how many vectors there are. The manifest is the count.
- The text is implemented from the text. If a rule can be read two ways, that is a defect: close it, and add
  the vector that tells the two readings apart.
- Nothing here names a private project, product, repository or tool. The gate sweeps for it.

## Before you open a pull request

```
pwsh ./run.ps1
```
