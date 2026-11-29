# 0170. A project file names its format; a newer one is read only, a file for an older app leaves out what it does not know

- **Status:** Accepted, 2026-11-29
- **Code:** `src/shared/projectFile.ts` (`FORMAT_VERSION`, `formatState`, `projectFileContent`), `src/renderer/src/utils/fileFormat.ts` (`FORMAT_FIELDS`, `projectForFormat`), `src/renderer/src/utils/validateProject.ts`, `src/renderer/src/utils/loadChanges.ts` (`fileFormatLine`, kind `format`), `src/renderer/src/services/projectFile.ts` (`saveFile`, `exportForFormat`), `scripts/edit-project.mjs`
- **Guard:** `tests/unit/file-format-version.test.mjs`, `tests/e2e/131-file-format.spec.ts`

## Context

- A project file did not say which version of the format it was written in. A reader could not tell an old file from a foreign or a newer one.
- Unknown fields are kept and named since [decision 0017](0017-unknown-fields-are-kept-and-named.md), so a newer file's new fields survive an open and a save. But a newer file may also carry a new value of a field this app knows (a joint type it reads as `butt`, a role it drops), and loading repairs it; one save then writes the repaired file over the newer one, with no way back.
- The other direction had no answer: a file meant for someone with an older build carried every field of this one, which the older build only names as unknown and carries along unread.

## Decision

- **The file names its format.** `projectFileContent`, the one serialisation of the window and the scripts, writes `"formatVersion"` first, with this app's `FORMAT_VERSION` (2). A file without the field is format 1: every build before the field.
- **What the version describes.** It is about the file, not the project: a file of a format this app reads (none, 1, its own) loads as before, the field is not kept in the project and not reported, and the next save writes this app's.
- **A newer or an unreadable format is read only.** The field stays on the project (so an auto-save restored at the next start is read only too), the load report says so in its first line, and nothing counts as changed. The window does not save it (the status bar says why, and that a newer app is needed); `projectFileContent` refuses it (`ReadOnlyFormatError`); `scripts/edit-project.mjs` refuses it (`newer-format`), the file byte-identical. Editing in the window stays possible, as a view; it cannot be written.
- **The load report names the version** in a line of its own at its head whenever it is shown: "Dateiformat 1 (ohne Angabe) · diese App liest und schreibt Format 2".
- **A file for an older app.** "Für eine ältere App speichern (Format 1) …" (command palette) and `scripts/check-project.mjs --write-for 1` write a copy for an app of an older format: every field that format does not know is left out and named, a field this app does not know either is kept and named, and format 1 gets no format field (it knows none). The copy goes through the export dialog, so it never replaces the file the window holds.
- **When the format is raised.** When a file of this build could be misread by the build before: a new value of a known field, a changed meaning. The fields of the format before are then frozen in `FORMAT_FIELDS` (a test fails while one is missing). A new field that an older build keeps as unknown needs no new format: it is left out for every older format automatically, because it is not in that format's list.

## Consequences

- The first save of an older file adds the format field, as it adds part numbers ([file format](../dev/file-format.md#part-numbers)). Both are intended; reopened, the project is the same.
- A field another change adds is format 2 until the format is raised; the file for format 1 leaves it out and names it, with no list to keep up.
- Not covered: a value of a known field that an older format did not have (a new joint type) is not converted or left out in a file for an older app; such a change must raise the format and say what the older one makes of it. The upstream app, which knows neither the field nor many of the fork's fields, is no target: it drops unknown fields on fasteners, cutouts and loads.
