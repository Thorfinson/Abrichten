# Example project: example-kitchen

The example the web page of Abrichten opens ("Open the example"). It is published on purpose: the project file as it is, and the decisions about the piece, without who decided, when, from which source and in which words.

This folder is produced by `node scripts/publish-example.mjs` and is never edited by hand. To change it, change the project in the app and run the script again.

| File | What it is | SHA-256 |
|---|---|---|
| `example-kitchen.abrichten.json` | the project file, byte for byte as it was read | `fa8dc367a01b3af4ebb030405795f9c6a5648ab6ff9e0cbbc16f3cf5830570cd` |
| `example-kitchen.abrichten.entwurf.json` | the entries beside it (decisions, requirements, questions, findings), without provenance | `50d977029d9e0f84b69e6df5df879087641ae2f8157d1fd43ba51b28a186c742` |
| `decisions-log.md` | the entries as a page to read, without provenance (de) | `dd85a3713fd47e2647c5cd4770079ed5f72f39abecb0d5b695cc8fa640a34e59` |

Made from:

- the project file with SHA-256 `fa8dc367a01b3af4ebb030405795f9c6a5648ab6ff9e0cbbc16f3cf5830570cd`
- the entries file with SHA-256 `d0f5954cf7d3528d22c9501eac64cfbb55b67a5219ddfc6d5ef14a7957892f9e`, as it was before its provenance was left out
- by Abrichten 1.0.0

What counts as provenance is one rule of the app: `docs/dev/design-module-format.md`, section "Without provenance", in the repository of Abrichten.
