# 0070. Design entries live beside the project file, never in it

- **Status:** Accepted, 2026-11-29
- **Code:** `src/shared/designFile.ts` (`designFileName`, `designFileContent`, `DesignAPI`), `src/main/designFile.ts` (`readDesignFile`, `writeDesignFile`), `src/main/index.ts` (`design:read`, `design:write`), `design/designSync.ts`, `scripts/edit-design.mjs`
- **Guard:** `tests/unit/design-headless.test.mjs`, `tests/unit/design-module-guard.test.mjs`, `tests/e2e/80-design-entries.spec.ts`, `tests/e2e/81-design-writes.spec.ts`

## Context

Spec [06](../specs/06-design-decisions.md) left open where design decisions, requirements and their reasons live: (a) in an optional, typed field of the project file, or (b) beside it. In the fork the reasons lived in notes and side files that copied values and went stale, and in part names with a reference in brackets. A shared project file would carry the designer's own wording, and every reader of the format would have to know the field.

## Decision

- **Beside, not inside.** The entries live in their own file next to the project file: the project file's name with its final `.json` replaced by `.entwurf.json` (`Musterregal.abrichten.json` → `Musterregal.abrichten.entwurf.json`; a name without `.json` gets `.entwurf.json` appended). The project file format does not change: no field, no reference, no version of the module goes into it.
- **Optional.** Without an entries file the app loads, saves and behaves exactly as without the module, and shows nothing of it. Only four places mount it (the app, the properties card, the HUD, the AI chat); the core imports nothing from `design/`.
- **Written as the project file is.** The main process finds the file next to the project file the window holds and writes it with `writeProjectFile` ([0018](0018-guarded-project-writes.md)): over the version the writer read only (none expected: there must be none), under one claim, checked twice, read back. The page names no path; it names the project file it means by its resolved target, and the main process answers only for the file it holds ([0019](0019-the-open-file.md)).
- **The window writes at once.** A change made in the window (checked, a status) is written immediately over the version read; it is not part of the project's undo history or its unsaved marker. A file changed outside is read again (on taking the project file, on focus, on a timer) and said; a write over it is refused and nothing is overwritten.
- **Without a window.** `scripts/edit-design.mjs` applies the same actions with the same checks, names the hash of the entries file it was written against and who writes (person, AI, tool), and reads the project file without writing it. A project file the loader would repair (an id twice or missing) is refused: entries point by id.
- **A file with problems is not used.** It is read and checked as it is; nothing is repaired. With a problem it is shown with its problems and never written, by the window or the script. One of a newer format version is shown and never written. Unknown fields are kept and named ([0017](0017-unknown-fields-are-kept-and-named.md)).

## Consequences

- Two files can drift apart; the entries say so per pointer ([0071](0071-an-entry-points-and-keeps-fingerprints.md)). The file names the project id it was written for, and a different one is said (copies share an id, so it is a hint).
- "Save as" to another name or folder does not carry the entries along: they stay beside the old file, and next to the new one the module is off until an entries file is put there. Conservative: no file is copied unasked.
- Two project files `Regal` and `Regal.json` in one folder would share `Regal.entwurf.json`; the save dialog always writes `.abrichten.json`, so this needs a hand-named file.
- A project file shared without its entries file shares none of the designer's wording.
