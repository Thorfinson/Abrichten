# 0017. A field the app does not know is kept and named

- **Status:** Accepted, 2026-11-28
- **Code:** `utils/validateProject.ts` (`KNOWN_FIELDS`, `FIELD_KINDS`), `utils/loadChanges.ts` (kind `unknown`, `isLoadChange`), `store/useProjectStore.ts` (`loadProject`, `unknownOnce`)
- **Guard:** `tests/unit/load-unknown-fields.test.mjs`; the typecheck fails when a field of `types/furniture.ts` is missing from `KNOWN_FIELDS`

## Context

On most objects a field the app did not know was kept and written back, but never reported: the report compared the file with the checked project and saw nothing. So a misspelt `widhtFormula` passed silently, and the board kept its size. On a fastener, a cutout and a placed load such fields were dropped, because these are rebuilt field by field, and were reported as removed. A file written by a newer version lost its new fastener or cutout data after one open and save.

## Decision

- A field the app does not know is kept on every object, written back on save, and listed in the load report: „Seite: Ausschnitt 1, chamfer – unbekanntes Feld, bleibt unverändert erhalten (2)“.
- Which fields the app knows is one list per kind of object, `KNOWN_FIELDS`. Every field of the types in `types/furniture.ts` must be in it; the typecheck says which one is missing.
- A kept unknown field changes nothing, so on its own it does not make the project unsaved.
- Each unknown field is listed the first time a project shows it, not again: the auto-save keeps the field too, and otherwise every start of the app would list it. The app remembers what it listed per project id in its local storage (`abrichten-unknown-fields-seen`); where it cannot remember, it lists them every time.

## Consequences

- Whoever adds a field to the file format adds it to `KNOWN_FIELDS` (and to the check). Otherwise the field is listed as unknown on loading.
- An older build that knows this rule keeps a newer build's fields and says so; a build before it drops those on fasteners, cutouts and loads.
- A misspelt field stays in the file until it is fixed outside the app; the app names it once.
