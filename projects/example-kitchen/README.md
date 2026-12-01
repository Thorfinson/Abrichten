# Example project: example-kitchen

The example the web page of Abrichten opens ("Open the example"). It is published on purpose: the project file as it is, and the decisions about the piece, without who decided, when, from which source and in which words.

This folder is produced by `node scripts/publish-example.mjs` and is never edited by hand. To change it, change the project in the app and run the script again.

| File | What it is | SHA-256 |
|---|---|---|
| `example-kitchen.abrichten.json` | the project file, byte for byte as it was read | `14d3de69cd61f84fbd5c8686af0dc63a62c3d1bf95d3a6d5bc9c5a01cd3f2adf` |
| `example-kitchen.abrichten.entwurf.json` | the entries beside it (decisions, requirements, questions, findings), without provenance | `db96d570b6f5b3cd5e51861c2380b68fdd4f4df7bddc85a255411d958a41ff7f` |
| `decisions-log.md` | the entries as a page to read, without provenance (en) | `a71a1fcc80dd7af23c3ba7ab244529aaba27f8615304202f5b890df56c81f14b` |

Made from:

- the project file with SHA-256 `14d3de69cd61f84fbd5c8686af0dc63a62c3d1bf95d3a6d5bc9c5a01cd3f2adf`
- the entries file with SHA-256 `2300463a94337f72d521a4c5f341991f3c3651ebaba9afdc14257670bc684f24`, as it was before its provenance was left out
- by Abrichten 1.0.0

What counts as provenance is one rule of the app: `docs/dev/design-module-format.md`, section "Without provenance", in the repository of Abrichten.
