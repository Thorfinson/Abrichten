# Example project: example-kitchen

The example the web page of Abrichten opens ("Open the example"). It is published on purpose: the project file as it is, and the decisions about the piece, without who decided, when, from which source and in which words.

This folder is produced by `node scripts/publish-example.mjs` and is never edited by hand. To change it, change the project in the app and run the script again.

| File | What it is | SHA-256 |
|---|---|---|
| `example-kitchen.abrichten.json` | the project file as it was read, its acceptances on a person's word without who, when and the words | `a3fe8b756e03cd53be6988df5b603d541a8be8ad48df9acf81fe33cbc807ee65` |
| `example-kitchen.abrichten.entwurf.json` | the entries beside it (decisions, requirements, questions, findings), without provenance | `56f116db0bb60c8538da58b1cf8dda32e1a40f7a249998bd18d74e3ab7d2916f` |
| `decisions-log.md` | the entries as a page to read, without provenance (en) | `814575c47a5258da8f7571aa84c09f148d4a650eaffce3d06629638357aad764` |
| `decisions-log.de.md` | the entries as a page to read, without provenance, in the other language (de) | `5566a9e38c5a2bfd4bfc610d903d7a4c3b7ac60a78e888c4114c4b887f27c719` |

The decisions log in each language: [English](decisions-log.md), [Deutsch](decisions-log.de.md).

Made from:

- the project file with SHA-256 `c2437dc02d2f17f7537c4401d0d5ea9b35ba9824055da1b095fd78c896a19ea8`
- the entries file with SHA-256 `c8189a34129a35bf25d24805029dde29543a6a626b22789205bd54babf4a399c`, as it was before its provenance was left out
- by Abrichten 1.0.0

What counts as provenance is one rule of the app: `docs/dev/design-module-format.md`, section "Without provenance", in the repository of Abrichten.
