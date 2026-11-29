# 0230. What a map by id holds may be a kind of object: its fields are known, and a copy for an older format leaves out what that format does not know of it

- **Status:** Accepted, 2026-11-29
- **Code:** `utils/validateProject.ts` (`KNOWN_FIELDS.stockForm`, `MAP_KINDS`), `utils/loadChanges.ts` (`describe`), `utils/fileFormat.ts` (`FORMAT_FIELDS[1].stockForm`, `projectForFormat`)
- **Guard:** `tests/unit/file-format-new-fields.test.mjs`, `tests/unit/load-unknown-fields.test.mjs`; the typecheck names a field of `StockForm` that is missing from `KNOWN_FIELDS`

## Context

The fields the app knows are listed per kind of object ([decision 0017](0017-unknown-fields-are-kept-and-named.md)), and a copy of a file for an older format leaves out every field that format does not know and names it ([decision 0170](0170-a-project-file-names-its-format.md)). Both follow the fields of an object into the objects and lists it holds. Neither looked into a map by id: its keys are ids, not fields, and what it held was passed on as a plain value.

`Project.materialStock` is such a map: per material id the forms the material is bought in. While a stock form had only the fields of format 1, nothing was lost. Then a stock form gained three fields: an allowance on the section or the thickness, an allowance in length, and the mark of a material that cannot be bought again. A copy for format 1 handed them on unread and unnamed: the older app ordered a bar at its finished section and said nothing. A misspelt field of a stock form passed unseen on loading. And no type check asked for a new field of a stock form to be listed anywhere.

## Decision

- **A kind of object may live in a map.** `MAP_KINDS` names, per kind of object, the fields that hold a map by id whose values are objects of a kind, or lists of them: the stock forms in `materialStock`. The keys stay ids; what they hold is read as that kind.
- **Its fields are known fields.** A stock form is a kind in `KNOWN_FIELDS`, listed against its type, so the typecheck names a field that is missing. A field of a stock form the app does not know is kept as it is and listed in the load report, like on any other object.
- **A copy for an older format looks into it.** Format 1's frozen list holds the four fields a stock form had then; the copy leaves the others out and names each with its place (`materialStock.<id>[0].allowanceMm`).

## Consequences

- A file that holds a field in a stock form which the app does not know now names it once on loading. Nothing is dropped; the field is written back as before.
- Another object that comes to live in a map by id (a record per part, a grade per material) gets its fields known the same way: a kind in `KNOWN_FIELDS` and a line in `MAP_KINDS`. Until then such a map is passed on whole, as before: `measured`, `materialGrades` and `roleFinishes` are left out of a copy for format 1 as a whole or hold only fields of their format.
- Not built: an edit report or a release reading a map's objects field by field.
