# Example project: example-kitchen

The example the web page of Abrichten opens ("Open the example"). It is published on purpose: the project file as it is, and the decisions about the piece, without who decided, when, from which source and in which words.

This folder is produced by `node scripts/publish-example.mjs` and is never edited by hand. To change it, change the project in the app and run the script again.

| File | What it is | SHA-256 |
|---|---|---|
| `example-kitchen.abrichten.json` | the project file, byte for byte as it was read | `e47d3c92d53d2ce2ea81257b52aaaba27c68561d45c33fbb70f90a5b64a1db5c` |
| `example-kitchen.abrichten.entwurf.json` | the entries beside it (decisions, requirements, questions, findings), without provenance | `3c68855425200a776ab3d4404edbc4310cb86f034a5b196f97884450e99288ec` |
| `decisions-log.md` | the entries as a page to read, without provenance (en) | `31151534e9693f39e95a0f3a4d218c30f438b1213d9705cd73923793d16252de` |
| `decisions-log.de.md` | the entries as a page to read, without provenance, in the other language (de) | `341eae723cc74408c858d2edcd37fe0380bf58d5625b03c10217024cbc036bbf` |

The decisions log in each language: [English](decisions-log.md), [Deutsch](decisions-log.de.md).

Made from:

- the project file with SHA-256 `e47d3c92d53d2ce2ea81257b52aaaba27c68561d45c33fbb70f90a5b64a1db5c`
- the entries file with SHA-256 `3c68855425200a776ab3d4404edbc4310cb86f034a5b196f97884450e99288ec`, as it was before its provenance was left out
- by Abrichten 1.0.0

What counts as provenance is one rule of the app: `docs/dev/design-module-format.md`, section "Without provenance", in the repository of Abrichten.
