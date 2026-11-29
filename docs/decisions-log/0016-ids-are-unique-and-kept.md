# 0016. Part, assembly and joint ids are unique, and a part keeps its id

- **Status:** Accepted, 2026-11-28
- **Code:** `utils/validateProject.ts` (`unique`), `utils/loadChanges.ts` (`partIds`)
- **Guard:** `tests/unit/load-changes.test.mjs`
- **Partly replaces:** [0008](0008-loading-reports-every-change.md), where ids for entries without one were not reported and doubled ids were reported but not resolved

## Context

Joints, assembly steps, the eye, the selection and outside scripts find a part by its id, across all assemblies. The loader kept a part id that another assembly already used, and did not say so; lookups then hit either part, and results keyed by id collapsed (three parts gave two results). A part with an empty id was kept with a new id, but the report compared by id and said the whole part was removed. A part with no id got a new random id on every load, without a word, so nothing that named it survived the next load.

## Decision

- On loading, an assembly, part or joint whose id is already used in the project gets a new id. The first one keeps it, so joints and steps that name the id keep pointing at the first part.
- The report names each such change by the part's name („Deckel: Kennung „b1“ → „…““), and once per id that the id was used twice („Projekt: zwei Einträge in „Teil“ haben dieselbe Kennung „b1““).
- A part with an empty id gets a new one, reported as a changed id, not as a removed part.
- A part with no id gets one, and the report says so („Boden: Kennung ergänzt („…“)“). The project then counts as unsaved, so the next save writes the id into the file. Other entries that get an id filled in (cutouts, loads, fasteners, steps) are still not reported: nothing outside their list names them.

## Consequences

- A file saved by the app has unique ids and loads without a report.
- A script that writes parts without ids gets one report line per part on the first open; after a save the ids are in the file.
- Which of two parts with the same id a joint was meant for cannot be known; it goes to the first, and the report names the other.
