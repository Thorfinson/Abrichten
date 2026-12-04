# Example project: example-kitchen

The example the web page of Abrichten opens ("Open the example"). It is published on purpose: the project file as it is, and the decisions about the piece, without who decided, when, from which source and in which words.

This folder is produced by `node scripts/publish-example.mjs` and is never edited by hand. To change it, change the project in the app and run the script again.

| File | What it is | SHA-256 |
|---|---|---|
| `example-kitchen.abrichten.json` | the project file, byte for byte as it was read | `4490ef4a79c8ed35940b196ba5b703a5a1659996af79edbb68c22e5cbac21609` |
| `example-kitchen.abrichten.entwurf.json` | the entries beside it (decisions, requirements, questions, findings), without provenance | `9e7fed5ba0b2a375fe04ff451e526bd536b2d8962de7ab0bda033a58de83d6e4` |
| `decisions-log.md` | the entries as a page to read, without provenance (de) | `4c81f1857d7c586a72a00320d37c230e6911670683605e39688b5a38693a9725` |

Made from:

- the project file with SHA-256 `4490ef4a79c8ed35940b196ba5b703a5a1659996af79edbb68c22e5cbac21609`
- the entries file with SHA-256 `7f7d637c9222c50fad7f52c230ddf0be650e2a55f3f73c64c73c19862e5a044b`, as it was before its provenance was left out
- by Abrichten 1.0.0

What counts as provenance is one rule of the app: `docs/dev/design-module-format.md`, section "Without provenance", in the repository of Abrichten.
