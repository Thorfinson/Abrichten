# Example project: example-kitchen

The example the web page of Abrichten opens ("Open the example"). It is published on purpose: the project file as it is, and the decisions about the piece, without who decided, when, from which source and in which words.

This folder is produced by `node scripts/publish-example.mjs` and is never edited by hand. To change it, change the project in the app and run the script again.

| File | What it is | SHA-256 |
|---|---|---|
| `example-kitchen.abrichten.json` | the project file, byte for byte as it was read | `3bbc3588d4ff4f0cac20ace02aeffbd041d51bb5dd8b23691ccfbc0cc5358d78` |
| `example-kitchen.abrichten.entwurf.json` | the entries beside it (decisions, requirements, questions, findings), without provenance | `67979d9ef1f8e7cc9a29c3f616f932c17ba36347f76d8fe4fe2b8a5e1e4f6a88` |
| `decisions-log.md` | the entries as a page to read, without provenance (en) | `25a9603fbf72d133d8ac6f0f5752a008b745b1472a5e80b3b1e63e3df92c5c59` |

Made from:

- the project file with SHA-256 `3bbc3588d4ff4f0cac20ace02aeffbd041d51bb5dd8b23691ccfbc0cc5358d78`
- the entries file with SHA-256 `2baafcc56f61441c385ed082b36efc78df99e24bf53abab95dc7303778f6f3aa`, as it was before its provenance was left out
- by Abrichten 1.0.0

What counts as provenance is one rule of the app: `docs/dev/design-module-format.md`, section "Without provenance", in the repository of Abrichten.
