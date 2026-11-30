# Example project: example-kitchen

The example the web page of Abrichten opens ("Open the example"). It is published on purpose: the project file as it is, and the decisions about the piece, without who decided, when, from which source and in which words.

This folder is produced by `node scripts/publish-example.mjs` and is never edited by hand. To change it, change the project in the app and run the script again.

| File | What it is | SHA-256 |
|---|---|---|
| `example-kitchen.abrichten.json` | the project file, byte for byte as it was read | `f2ee1ac18aae26a662fbc83060ef6d8b92c3cb3ae0c74ed7955a47cf580c1b32` |
| `example-kitchen.abrichten.entwurf.json` | the entries beside it (decisions, requirements, questions, findings), without provenance | `fd0389d86eae706c230fc42f292f9195d3830fb63fdcc7879135b5d0fc177d07` |
| `decisions-log.md` | the entries as a page to read, without provenance (en) | `1ed4e98d043e1ff8669aeaea54a8b3ec3522ce10103caa8c1ad0464ab4cf9e05` |

Made from:

- the project file with SHA-256 `f2ee1ac18aae26a662fbc83060ef6d8b92c3cb3ae0c74ed7955a47cf580c1b32`
- the entries file with SHA-256 `f8e736e90675162c83d07385416c773dc66ad8ff5be9cdf54a7f680ec4ff834b`, as it was before its provenance was left out
- by Abrichten 1.0.0

What counts as provenance is one rule of the app: `docs/dev/design-module-format.md`, section "Without provenance", in the repository of Abrichten.
