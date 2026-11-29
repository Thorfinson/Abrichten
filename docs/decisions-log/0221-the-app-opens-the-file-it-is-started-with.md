# 0221. The app opens the file it is started with, through the window's guarded open

- **Status:** Accepted, 2026-11-29
- **Code:** `src/main/startFile.ts` (`startFileFrom`), `src/main/index.ts` (`file:start`, `open-file`), `src/preload/index.ts` (`startFile`, `onStartFile`), `services/projectFile.ts` (`openStartFile`)
- **Guard:** `tests/unit/start-file.test.mjs`, `tests/integration/start-file.spec.ts`

## Context

The main process read no argument. The app always started with what it held last, so a start script, a shortcut or a double click on a project file could not open a given project: the file had to be found again in the open dialog. Scripts that prepare a project and then hand it to a person had no way to say "this one".

## Decision

- **The first `.json` argument is the start file.** The main process takes the first argument of its command line that is no switch and names a `.json` file, relative to the folder the app was started in. On macOS a file the system hands to the app (a double click, "open with") is the same thing, also while the app runs.
- **Main offers, the window takes.** The path never comes from the page. The main process reads the file once and offers it as it offers the open dialog's choice (`file:start`, nothing is held yet); the window validates it, the main process accepts the revision, and only then the project is loaded: the open dialog's own path from there on, with the same messages when the file is missing, does not load or changed meanwhile.
- **After the startup restore, and never over unsaved work.** The auto-save is restored first. A window with unsaved changes (a crash recovery, edits not saved yet) keeps them: the start file is not opened, and the status line says so and how to open it. The file the restore holds again anyway is not loaded a second time; its own question asks when it changed outside.
- **Once.** The start file is handed to the window one time; a reload of the page does not open it again.

## Consequences

- `npm start -- FILE` runs the built app with a file; any command line that starts the app with a file does the same.
- Not built: a single running instance. On Windows and Linux a second start with a file is a second app on the same profile, as a second start without a file already was; a file association in an installer (the app has none).
