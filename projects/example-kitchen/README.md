# Example project: example-kitchen

The example the web page of Abrichten opens ("Open the example"). It is published on purpose: the project file as it is, and the decisions about the piece, without who decided, when, from which source and in which words.

This folder is produced by `node scripts/publish-example.mjs` and is never edited by hand. To change it, change the project in the app and run the script again.

| File | What it is | SHA-256 |
|---|---|---|
| `example-kitchen.abrichten.json` | the project file, byte for byte as it was read | `c0310cebd844b0f06cd52487bb8780d3721fe60edd3b6e68a2fea6eaf58aed32` |
| `example-kitchen.abrichten.entwurf.json` | the entries beside it (decisions, requirements, questions, findings), without provenance | `d9191a2719a04ca66f5015e767022cce3e8e592f72a8d7db45391f63b80ad801` |
| `decisions-log.md` | the entries as a page to read, without provenance (en) | `79c904884f0b6d49ea51777cc92fbbc283f87cd6b5f35d1d91834e827af016cc` |
| `decisions-log.de.md` | the entries as a page to read, without provenance, in the other language (de) | `c34b9b4a14517916541c2d18788664aaeddeb838d9657d74c483e6cad8e99018` |

The decisions log in each language: [English](decisions-log.md), [Deutsch](decisions-log.de.md).

Made from:

- the project file with SHA-256 `c0310cebd844b0f06cd52487bb8780d3721fe60edd3b6e68a2fea6eaf58aed32`
- the entries file with SHA-256 `a5c23318c13d0c5bf0625ef67d39fc8c6dd06d700cacbd29a37679be1d080ee0`, as it was before its provenance was left out
- by Abrichten 1.0.0

What counts as provenance is one rule of the app: `docs/dev/design-module-format.md`, section "Without provenance", in the repository of Abrichten.
