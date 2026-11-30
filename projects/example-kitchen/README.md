# Example project: example-kitchen

The example the web page of Abrichten opens ("Open the example"). It is published on purpose: the project file as it is, and the decisions about the piece, without who decided, when, from which source and in which words.

This folder is produced by `node scripts/publish-example.mjs` and is never edited by hand. To change it, change the project in the app and run the script again.

| File | What it is | SHA-256 |
|---|---|---|
| `example-kitchen.abrichten.json` | the project file, byte for byte as it was read | `fddb716408b7f783d5778848939d3e717ca1e400ab370b0c5f1884c44b16171a` |
| `example-kitchen.abrichten.entwurf.json` | the entries beside it (decisions, requirements, questions, findings), without provenance | `13a0688789fb4b2c7c33211f9978948e3890cf7eb23493fd08c336a777903a16` |
| `decisions-log.md` | the entries as a page to read, without provenance (en) | `7f873977070ae558562b8b7d6642083fdbcae930f903e17ac904bb7c471de4e6` |

Made from:

- the project file with SHA-256 `fddb716408b7f783d5778848939d3e717ca1e400ab370b0c5f1884c44b16171a`
- the entries file with SHA-256 `23c6357986511d118b01a4db969394ea61f1d79f9ce1d62f645ca43de87f8e4e`, as it was before its provenance was left out
- by Abrichten 1.0.0

What counts as provenance is one rule of the app: `docs/dev/design-module-format.md`, section "Without provenance", in the repository of Abrichten.
