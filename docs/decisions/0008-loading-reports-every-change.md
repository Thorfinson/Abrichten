# 0008. Loading never changes a file silently

- **Status:** Accepted
- **Code:** `utils/validateProject.ts`, `utils/loadChanges.ts` (`describeLoadChanges`), `services/projectFile.ts` (`reportLoadChanges`)
- **Guard:** `tests/unit/load-changes.test.mjs`, `tests/e2e/45-load-changes.spec.ts`
- **Model sheet:** [load-reports.md](../dev/model/load-reports.md)
- **Partly superseded by:** [0016](0016-ids-are-unique-and-kept.md) (ids of assemblies, parts and joints)

## Context

The check on loading dropped what was not valid and tidied names, and nobody was told. Examples: a placed load sticking out over a board that had got narrower, a joint to a missing board, a parameter name with an umlaut. The cleaned state then counted as saved, so the next save or the auto-save made the loss permanent.

## Decision

- Loading may remove or correct invalid data, but never silently.
- The file as read is compared with the checked project, on all three ways in: opening a file, the auto-save at start, and the startup question.
- Every removed entry, changed value and doubled id is listed in words, by part ("Arbeitsplatte: Last 1 entfernt (30 kg)", worktop: load 1 removed). The list stays in a window until it is closed, and can be copied.
- After such changes the project counts as unsaved.
- Not reported: what the check only adds (default values, part numbers), values that are null in the file, and fields abolished on purpose (`highlight`).
- The app saves names as the check keeps them, so a file the app saved itself loads without a message.

## Consequences

- A valid project loads without a message, also a large real one.
- Still open: the check drops a load that sticks out over a narrowed board instead of keeping it. Doubled ids are reported but not resolved.
