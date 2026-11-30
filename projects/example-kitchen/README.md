# Example project: example-kitchen

The example the web page of Abrichten opens ("Open the example"). It is published on purpose: the project file as it is, and the decisions about the piece, without who decided, when, from which source and in which words.

This folder is produced by `node scripts/publish-example.mjs` and is never edited by hand. To change it, change the project in the app and run the script again.

| File | What it is | SHA-256 |
|---|---|---|
| `example-kitchen.abrichten.json` | the project file, byte for byte as it was read | `9654ef0ed2c1a1c86c7edf0ca97526cee67be548d8bca5f0fcec33eabf1bf09e` |
| `example-kitchen.abrichten.entwurf.json` | the entries beside it (decisions, requirements, questions, findings), without provenance | `ab11c3e1abd08c8e8f3c775a4c159b4909e5b58e19d5321b8b4fe2a1098c1d15` |
| `decisions-log.md` | the entries as a page to read, without provenance (en) | `20dd877e11413606b93af3513952bc28e5e83cbc3754405e5711871ad0974fd7` |

Made from:

- the project file with SHA-256 `9654ef0ed2c1a1c86c7edf0ca97526cee67be548d8bca5f0fcec33eabf1bf09e`
- the entries file with SHA-256 `f9d70c26414d9fadae41975849679c9f6f18a352c7a3817ef1bcedb65eb05a3a`, as it was before its provenance was left out
- by Abrichten 1.0.0

What counts as provenance is one rule of the app: `docs/dev/design-module-format.md`, section "Without provenance", in the repository of Abrichten.
