# Example project: example-kitchen

The example the web page of Abrichten opens ("Open the example"). It is published on purpose: the project file as it is, and the decisions about the piece, without who decided, when, from which source and in which words.

This folder is produced by `node scripts/publish-example.mjs` and is never edited by hand. To change it, change the project in the app and run the script again.

| File | What it is | SHA-256 |
|---|---|---|
| `example-kitchen.abrichten.json` | the project file, byte for byte as it was read | `35f82b8a7e4d0fcd06247acec327ac16697d40307c5fb2b2026dd2fd97cc7808` |
| `example-kitchen.abrichten.entwurf.json` | the entries beside it (decisions, requirements, questions, findings), without provenance | `20a19c1b81df7ae23134c43f0ba43e8db9d9890e2b7f3c32048c17ba4cd4f43f` |
| `decisions-log.md` | the entries as a page to read, without provenance (en) | `6311490d2472e2388599e3a02ee98e3578e5065eed14ac88c96578608f423f23` |

Made from:

- the project file with SHA-256 `35f82b8a7e4d0fcd06247acec327ac16697d40307c5fb2b2026dd2fd97cc7808`
- the entries file with SHA-256 `7d7dedaa76ac0ab3adb27900c336e0daebb0e99fb07a7dd0507418b17e4427bf`, as it was before its provenance was left out
- by Abrichten 1.0.0

What counts as provenance is one rule of the app: `docs/dev/design-module-format.md`, section "Without provenance", in the repository of Abrichten.
