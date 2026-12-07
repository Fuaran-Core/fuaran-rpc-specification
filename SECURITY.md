# Security policy

## Reporting

Please report a suspected vulnerability privately, through GitHub's private vulnerability reporting on this
repository (the **Security** tab, then **Report a vulnerability**). Do not open a public issue.

## Scope

This repository is a specification and a corpus of test vectors. It runs nothing in production and holds no
credential. The failures that matter here are failures of the text, because every implementation inherits
them:

- a rule that does not determine the bytes, so that two conforming hosts disagree about one document;
- a document the text should require a host to refuse and does not, or requires only by implication;
- a reading of the text under which a request reaches a method, a schema version or an authority its
  declaration does not give it;
- a vector whose digest does not match its file, or a file the manifest does not list.

The behaviour of a particular implementation belongs with that implementation's own policy.

## Supported versions

The specification is before `1.0.0`. Fixes are made to the latest revision on `main`.
