# Example project: example-kitchen

The example the web page of Abrichten opens ("Open the example"). It is published on purpose: the project file as it is, and the decisions about the piece, without who decided, when, from which source and in which words.

This folder is produced by `node scripts/publish-example.mjs` and is never edited by hand. To change it, change the project in the app and run the script again.

| File | What it is | SHA-256 |
|---|---|---|
| `example-kitchen.abrichten.json` | the project file, byte for byte as it was read | `4091ce5e50f3dbf2a5c3db63ac6c95cdedf530d8ccf8a479c5c1aede2b2b108b` |
| `example-kitchen.abrichten.entwurf.json` | the entries beside it (decisions, requirements, questions, findings), without provenance | `f7659da5d850097b5d434275a42a6698a3741c8a8c016ec3e42fd3364d541457` |
| `decisions-log.md` | the entries as a page to read, without provenance (en) | `7519f3720a80913c9141b064696ca2e52446eaa2c79207ef784e0946d1dc567c` |
| `decisions-log.de.md` | the entries as a page to read, without provenance, in the other language (de) | `8b7ae2e1519a207e429aff25219fecc51e9c8f69f8cf5d6a9af65416a2a76933` |

The decisions log in each language: [English](decisions-log.md), [Deutsch](decisions-log.de.md).

Made from:

- the project file with SHA-256 `4091ce5e50f3dbf2a5c3db63ac6c95cdedf530d8ccf8a479c5c1aede2b2b108b`
- the entries file with SHA-256 `9c256b5078c0121d3022e5bea30484c4fee323a0f17c8e631955f963d74aa8c2`, as it was before its provenance was left out
- by Abrichten 1.0.0

What counts as provenance is one rule of the app: `docs/dev/design-module-format.md`, section "Without provenance", in the repository of Abrichten.
