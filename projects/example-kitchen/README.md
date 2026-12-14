# Example project: example-kitchen

The example the web page of Abrichten opens ("Open the example"). It is published on purpose: the project file as it is, and the decisions about the piece, without who decided, when, from which source and in which words.

This folder is produced by `node scripts/publish-example.mjs` and is never edited by hand. To change it, change the project in the app and run the script again.

| File | What it is | SHA-256 |
|---|---|---|
| `example-kitchen.abrichten.json` | the project file, byte for byte as it was read | `ffde94512143415c31e3057d9346f798109276f78246309253c835e50e26d016` |
| `example-kitchen.abrichten.entwurf.json` | the entries beside it (decisions, requirements, questions, findings), without provenance | `8376078757f06398ffc8f55af6d2a8830b10950eefeda14186bd9e45139ffe58` |
| `decisions-log.md` | the entries as a page to read, without provenance (en) | `c1a93c71a9d8e9a2db06c25c88048b979e5ca69a90a202aa1e5d0c5074894da1` |
| `decisions-log.de.md` | the entries as a page to read, without provenance, in the other language (de) | `f04ceb5bab0bba64e1175169a3d0c3b939506f279bc4d0b19fee456cc7a6db4c` |

The decisions log in each language: [English](decisions-log.md), [Deutsch](decisions-log.de.md).

Made from:

- the project file with SHA-256 `ffde94512143415c31e3057d9346f798109276f78246309253c835e50e26d016`
- the entries file with SHA-256 `877abcd5cf743c3db20470b9454cac49f45ca8b493808fd41aa34fdce63db7e6`, as it was before its provenance was left out
- by Abrichten 1.0.0

What counts as provenance is one rule of the app: `docs/dev/design-module-format.md`, section "Without provenance", in the repository of Abrichten.
