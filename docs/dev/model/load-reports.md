# Model sheet: What loading changes in a file

History at the end. Ground truth: the file as it was read.

| Field | Content |
|---|---|
| Assumption | The check on loading (`utils/validateProject.ts`) may remove or correct what is invalid, but never silently. What it changes is not in the file: the state then counts as unsaved. |
| Home | `utils/loadChanges.ts` `describeLoadChanges` (compares read ↔ checked), called in `store/useProjectStore.ts` `loadProject`; report in `services/projectFile.ts` `reportLoadChanges` for all three ways in (opening a file, the auto-save at startup, the startup question „Datei laden“ ("Load file")). |
| Rule | Every removed field, every changed value and every duplicate id is reported, per part or assembly with its name from the file, in words („Arbeitsplatte: Last 1 entfernt (30 kg)“ ("Worktop: load 1 removed (30 kg)"), „Boden: Ausschnitt 1, Tiefe 80 → 50“ ("Bottom: cutout 1, depth 80 → 50")). Lists with ids are compared by id, lists without in order (the check only removes; it never reorders). Not reported: what the check only adds (default values, part numbers), values that are null in the file, and fields retired on purpose (`highlight`). The list is shown in a window that stays until you close it and that can be copied. After that the project counts as unsaved; „Verwerfen“ ("Discard") on closing keeps a version. |
| Guard | `tests/unit/load-changes.test.mjs` (load over the edge, name with leading or trailing spaces, joint pointing to nothing, valid project without a report), `tests/e2e/45-load-changes.spec.ts` (unsaved after a change). A large real project (two copies): 0 changes. |
| Limits (not checked) | The check itself is unchanged: it still drops a load that sticks out over a board that has become narrower, instead of carrying it along (how a load should move along when a board shrinks is an open decision). Duplicate ids are reported but not resolved. So that the app's own saves load again without a report, the app writes names the way the check keeps them (part name without leading or trailing spaces) and no longer cuts saved short words to 16 characters (a long short word used to come back cut off, and its labels changed with it). The report is a notice, not a question before loading. Wrong reports, reproduced with a script (see [file-format.md](../file-format.md#reported)): a reversed range (`bridgesMm: [13, 12.5]`) is only sorted, but reported as "removed"; a board with an empty id is kept with a new id, but reported as removed; the same board id in two different assemblies is not reported at all (only duplicates within one list are). |
| Findings | From a review of the fork's data handling: loading changed the file without a word; a load sticking out over a narrowed board was dropped; duplicate ids went unnoticed. |

History:
- Created with the fix "Loading reports what it changes".
- After a second review: the startup question reports too; lists without ids in order; duplicate ids; the containing assemblies named in the path; words instead of field names; a window instead of a notice line; Discard no longer deletes the auto-save; the app's own saves load without a report.
