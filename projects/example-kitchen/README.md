# Example project: example-kitchen

The example the web page of Abrichten opens ("Open the example"). It is published on purpose: the project file as it is, and the decisions about the piece, without who decided, when, from which source and in which words.

This folder is produced by `node scripts/publish-example.mjs` and is never edited by hand. To change it, change the project in the app and run the script again.

| File | What it is | SHA-256 |
|---|---|---|
| `example-kitchen.abrichten.json` | the project file, byte for byte as it was read | `99495ac7be235d3e68cf715058e5a8c742a5d809623243ccf6cac32423544b81` |
| `example-kitchen.abrichten.entwurf.json` | the entries beside it (decisions, requirements, questions, findings), without provenance | `752073e6ee74ed3d38ae925d997acfb9ba096f0e83438325ee1c14994e9cb2be` |
| `decisions-log.md` | the entries as a page to read, without provenance (en) | `6803ea85c70eb97882a33b9e6861738122b50da510420d9829bf6f4477ec021c` |
| `decisions-log.de.md` | the entries as a page to read, without provenance, in the other language (de) | `516d29a386009aada4a406d81ae8aa07a3fe5df4908ded6a8d82478a8da1ac3d` |

The decisions log in each language: [English](decisions-log.md), [Deutsch](decisions-log.de.md).

Made from:

- the project file with SHA-256 `99495ac7be235d3e68cf715058e5a8c742a5d809623243ccf6cac32423544b81`
- the entries file with SHA-256 `3cccafa63cf9317f1f0561cee0733a1eab5a85b4abd44862b1a4b59ea5cfa94c`, as it was before its provenance was left out
- by Abrichten 1.0.0

What counts as provenance is one rule of the app: `docs/dev/design-module-format.md`, section "Without provenance", in the repository of Abrichten.
