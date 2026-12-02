# Example project: example-kitchen

The example the web page of Abrichten opens ("Open the example"). It is published on purpose: the project file as it is, and the decisions about the piece, without who decided, when, from which source and in which words.

This folder is produced by `node scripts/publish-example.mjs` and is never edited by hand. To change it, change the project in the app and run the script again.

| File | What it is | SHA-256 |
|---|---|---|
| `example-kitchen.abrichten.json` | the project file, byte for byte as it was read | `22e2966d3dd2360c94d0863a978f529125a790cc680e54beb20f9637ae7b7d5a` |
| `example-kitchen.abrichten.entwurf.json` | the entries beside it (decisions, requirements, questions, findings), without provenance | `8c66bd47c296bd5d9f7127e2fb9e363b9db5dc2a5bdd0f63b7d3e293f4f009c1` |
| `decisions-log.md` | the entries as a page to read, without provenance (de) | `ad9c15c34152ef8e4d3d54c91d3ac8884977102498a0224c4b241df67f54c663` |

Made from:

- the project file with SHA-256 `22e2966d3dd2360c94d0863a978f529125a790cc680e54beb20f9637ae7b7d5a`
- the entries file with SHA-256 `ff299c319d57159bc4013154f74dc67e2972e3bfad0bfb03632e6d47a544f5e3`, as it was before its provenance was left out
- by Abrichten 1.0.0

What counts as provenance is one rule of the app: `docs/dev/design-module-format.md`, section "Without provenance", in the repository of Abrichten.
