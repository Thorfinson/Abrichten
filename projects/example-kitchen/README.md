# Example project: example-kitchen

The example the web page of Abrichten opens ("Open the example"). It is published on purpose: the project file as it is, and the decisions about the piece, without who decided, when, from which source and in which words.

This folder is produced by `node scripts/publish-example.mjs` and is never edited by hand. To change it, change the project in the app and run the script again.

| File | What it is | SHA-256 |
|---|---|---|
| `example-kitchen.abrichten.json` | the project file, byte for byte as it was read | `087f46047c3cebc4b88fc8d50f4e587bc744daf587df2014d61fd9a1f7b1582a` |
| `example-kitchen.abrichten.entwurf.json` | the entries beside it (decisions, requirements, questions, findings), without provenance | `f4438d0ef7c7fc22d396c90efd49ad7871510024d920f47a46d73b26731dec52` |
| `decisions-log.md` | the entries as a page to read, without provenance (en) | `c21d90b5a264a0b85d53ec9a898253fe067536088a97d8babb67aa784c156c0f` |
| `decisions-log.de.md` | the entries as a page to read, without provenance, in the other language (de) | `a118ec8f4f174abf8104a2d22f5548aae41afdd6a507e554d6a6975e305e0bfb` |

The decisions log in each language: [English](decisions-log.md), [Deutsch](decisions-log.de.md).

Made from:

- the project file with SHA-256 `087f46047c3cebc4b88fc8d50f4e587bc744daf587df2014d61fd9a1f7b1582a`
- the entries file with SHA-256 `c76ca6a3ba07b3b43f13c3a1598d8953f954d3037e5cbae14f17846d3f6198c3`, as it was before its provenance was left out
- by Abrichten 1.0.0

What counts as provenance is one rule of the app: `docs/dev/design-module-format.md`, section "Without provenance", in the repository of Abrichten.
