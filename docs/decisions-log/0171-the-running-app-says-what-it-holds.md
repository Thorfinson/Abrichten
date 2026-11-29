# 0171. The running app says what it holds, and a script does not edit over unsaved work

- **Status:** Accepted, 2026-11-29
- **Code:** `src/main/appState.ts` (`AppState`), `src/main/index.ts` (`app:state`, `onHeld`), `src/shared/projectFile.ts` (`AppStateReport`, `AppStateRecord`), `src/renderer/src/services/projectFile.ts` (`reportAppState`), `scripts/lib/appState.mjs` (`appStateDir`, `readAppStates`, `appHolding`), `scripts/app-state.mjs`, `scripts/edit-project.mjs`
- **Guard:** `tests/unit/app-state.test.mjs`, `tests/integration/app.spec.ts`

## Context

- A script that edits a project file (spec 01) could not tell whether the app had the file open, let alone with unsaved work. The guarded write ([decision 0018](0018-guarded-project-writes.md)) protects the file, not the window: the script's write went through, and the app then asked which of the two should hold ([decision 0019](0019-the-open-file.md)), with the person as messenger between two tools.
- Tools guessed from the process list, the remembered path (`last-project-file.json`) and the auto-save; none of them says "unsaved".

## Decision

- **A state file per running app.** `<userData>/app-state/<process id>.json`: the app, its version, process and computer, when it started and last changed, the file the window holds (path, resolved target, the hash of the version its saved state is), `unsaved` (true, false, or null while the window has not said), the last save of this run, and `readOnly` (a newer file format, [decision 0170](0170-a-project-file-names-its-format.md)).
- **Who says what.** The main process knows the file (it holds it, `lastFile.ts` `onHeld`); the window says the rest on every change (`app:state`, from the project store). The file is written whole and atomically, so a reader never sees half of it.
- **Its life.** Written at start, removed when the app quits. A file a crash left behind names a process that is gone: readers skip it, and the next start removes it.
- **Where tools find it.** The app's data folder as Electron names it for "abrichten" (Windows `%APPDATA%\abrichten`, macOS `~/Library/Application Support/abrichten`, Linux `~/.config/abrichten`), or `ABRICHTEN_APP_STATE_DIR` for an app started with `--user-data-dir`. `scripts/app-state.mjs` prints it; `scripts/lib/appState.mjs` reads it for other scripts, matching the file by the path it resolves to.
- **A script does not edit over unsaved work.** `scripts/edit-project.mjs` refuses a file a running app holds with unsaved changes, or before the window has said (`app-unsaved`), unless told otherwise (`--even-if-unsaved`, option `ignoreAppState`); the file stays byte-identical. Held without unsaved changes, it edits, and the result names the app (`appState`), which then reloads the file (spec 02). A dry run says the same.

## Consequences

- Between the app's save and the window's word about it there is a moment in which the state file names the new version and still says "unsaved"; a script then refuses, which errs on the safe side.
- An app on another computer that shares the data folder cannot be checked for being alive; its file counts as running.
- `scripts/edit-design.mjs` (the design entries beside the project file) does not read the state file: the window writes design entries at once, so it holds nothing unsaved of them.
- Not built: the state of a question about a changed file, and of the auto-save, in the state file.
