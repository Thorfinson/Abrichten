# 02 — Detect outside changes to the open file

Source: `esany/Abrichten#2` · Depends on: nothing · Makes 01 safe next to a running app

**Status: built** (see [Built](#built) below). The "Today" section describes the code before it.

## User story

As a user whose project file is also changed by a script, another program or a sync service, I want the app to notice a change to the open file while it runs, so that I never keep working on, or overwrite, an outdated state.

## Today (checked against the code in this repository)

- **One check, at startup.** `src/renderer/src/services/projectFile.ts:132-145` asks the main process, which compares a stored content hash with the file (`src/main/lastFile.ts:67-82`, `changed()`).
- **Nothing watches the file afterwards.** There is no `fs.watch` or `watchFile` anywhere under `src`.
- **A change made while the app is open is noticed only at the next start.** Until then a save overwrites it.
- **The app starts from its auto-save, not from the file**, so the window can show a state the file no longer has.
- **The startup question says "newer" but knows only "different".** "Die Datei ist neuer als der gespeicherte Stand" (`i18n/de.json:526`) appears for any content difference. An older version brought back by a sync service is offered as newer ([E22](../known-defects.md)).
- **The answer is not bound to what the dialog showed.** `seen()` marks as known whatever was reported last (`lastFile.ts:80, 88-93`). "Keep the app's state" also records the file's hash (`projectFile.ts:148-159`). Harmless with one check at startup; a watcher makes it real ([E23](../known-defects.md)).
- **The open file is tied to the project by its id** (`utils/changedFile.ts:18-20`). Copies of a project share that id, and the title shows only the file name (`hooks/useUnsavedChanges.ts:28-31`). So the app cannot tell the working file from a backup copy ([E24](../known-defects.md)).

## Implementation candidate in the fork

The implementation candidate described in spec [01](01-headless-editing.md) covers this spec too. It exists in the fork but is not published; paths named "in the candidate" do not exist in this repository.

What it does for this spec:
- **Watching.** The candidate's `src/main/lastFile.ts` watches the file's folder, not the file. An atomic rename replaces the file, and a watch on the old file would lose it. It also polls every 2.5 s, because some sync folders send no events.
- **Offers bound to revisions.** A changed file is offered with a token for exactly that revision (path, resolved target, hash; `src/shared/projectFile.ts` in the candidate). Accepting a token that is no longer current is refused.
- **No silent overwrite.** A save by the window after a script wrote the file is refused, because the hash the window expects no longer matches (the candidate's guarded write in `src/main/safeWrite.ts`).
- **Tests.** The candidate changes `tests/unit/file-changed.test.mjs`, `tests/e2e/36-changed-file.spec.ts` and `tests/integration/project-file.mjs`.

**Open failure case.** A review raised this case, and it was never answered. In `src/renderer/src/services/projectFile.ts` (`applyFile`, lines 39–46 in the candidate) the window acts before the main process has accepted the takeover (line 44). It binds the new file, loads the model (which clears undo), clears the selection and closes the question. If the main process then refuses:
- the window shows the new model as clean and bound to the new path;
- the main process still holds the old file;
- nothing is saved.

The main process also identifies the file by project id, which copies share. The review asked for a switch that is one transaction: the main process accepts first, then the window loads.

## What to build

1. **Notice changes.** While a project file is open, the main process notices a change to it. It compares content hashes, as `lastFile.ts` already does, so that a touch without a change is ignored. It triggers on a file-system event and again on window focus, because sync folders and network drives do not always deliver events.
2. **No unsaved changes:** reload, and say so in the status bar.
3. **Unsaved changes:** ask. The choices are load the file, keep my version, or compare.
4. **Check before every save.** Compare the file on disk with the version the app last read or wrote. If it differs, ask instead of writing.

## Acceptance criteria

- While a file is open, an outside change is detected within a few seconds, or at the latest on window focus.
- If nothing is unsaved, the app reloads the file and says so briefly.
- If there are unsaved changes, the app asks: load the file, keep my version, or compare.
- Saving never silently overwrites a newer outside version.
- The app's own save does not trigger the notice.
- A test changes the file from outside in both cases (clean and unsaved) and checks the behaviour.

## Further requirements from the fork review

Source: fork review, and the plan behind the candidate. Not yet acceptance criteria.

- **Answers bound to what was shown.** Every answer to the question is bound to the path and hash that the dialog showed. If the file changed again in between, the app asks again.
- **Switching files is one transaction.** The main process accepts the new file before the window loads it. If it refuses, the window keeps its model, its file and its undo history. A late reply must never overwrite newer edits in the window.
- **Identity is path and content, not project id.** Copies share an id. On reload, the resolved path (through symbolic links) is checked again.
- **Watch the folder.** On macOS an atomic rename changes the file's identity, so the watch is on the folder, with a timed fallback.
- **Cases to test:**
  - two replacements in quick succession
  - the echo of the app's own save
  - a switch to another project
  - a file that is missing or half written
  - a symbolic link
  - a sync placeholder that is not yet downloaded
- **Say "changed", not "newer"**, unless the app really knows which version is newer.
- **Tell the files apart.** The window shows enough to tell a working file from a copy, at least its folder ([E24](../known-defects.md)).

## Built

`src/main/lastFile.ts` holds the open file in the main process, `src/renderer/src/services/projectFile.ts` acts on it, `components/onboarding/ChangedFileDialog.tsx` asks ([decision 0019](../decisions-log/0019-the-open-file.md)). The failure case above is closed: the main process accepts first; when it refuses, the window keeps its model, file, unsaved marker and undo history, and a reply that arrives after a newer edit is taken back.

| Criterion | Built | Test |
|---|---|---|
| Detected within a few seconds, at the latest on focus | folder watch (debounced 0.2 s), a timer on the file's state every 2 s, and window focus | `tests/unit/file-changed.test.mjs` (watch and timer, on Windows); `tests/integration/app.spec.ts` |
| Nothing unsaved: reload and say so | yes, unless a text field has focus, a drag runs or the file would need repairs: then it asks | `tests/e2e/36-changed-file.spec.ts`, `tests/integration/app.spec.ts` |
| Unsaved changes: ask (load, keep, compare) | yes, and "decide later"; compare lists the differences in the load report's words | same |
| Saving never silently overwrites a newer outside version | the save is refused (`writeProjectFile`), then the app asks | same; `tests/unit/save-file.test.mjs` |
| The app's own save does not trigger the notice | the write and the new revision are one step in the main process | `tests/unit/file-changed.test.mjs`, `tests/integration/app.spec.ts` |
| A test changes the file from outside, clean and unsaved | yes, in the browser with a stand-in for the main process and in the real app with `scripts/edit-project.mjs` | same |

Further requirements:
- **Answers bound to what was shown:** built (a token per revision; refused when the file changed again, then asked again).
- **Switching files is one transaction:** built.
- **Identity is path and content:** built; the resolved path is checked on every look.
- **Watch the folder:** built, with the timer as fallback.
- **Cases tested:** two replacements in quick succession, the echo of the app's own save, a switch to another project, a missing and a half-written file, a sync placeholder (the file replaced by a placeholder name; a real cloud placeholder was not available), a symbolic link (skipped on Windows without Developer Mode).
- **"Changed", not "newer":** built.
- **Tell the files apart:** the title names the folder; the question shows it, and says when the file now holds another project.

Answers to the open questions, as built:
- Compare shows what loading the file would change in the app, and what keeping the app's state would remove from the file.
- Undo history does not survive a reload, as it does not survive opening a file.
- A file that disappears or is half written is said once; the app keeps its state and checks again.
- Telling outside tools what the app holds: not built.

## Out of scope

- Merging two versions. "Compare" shows the differences; the user picks one side.
- Watching files other than the open project.

## Open questions

- What "compare" shows. The load report (`utils/loadChanges.ts`) describes differences between two project objects and may be reusable.
- Whether undo history survives a reload. Today opening a file starts a fresh history.
- A file that disappears or is replaced by a half-written version during a sync: wait and retry, or report?
- The other direction: should the running app tell outside tools which file it has open and whether it holds unsaved work? Today tools can only guess, from the process list and the remembered path and hash (`src/main/lastFile.ts:16-20`). See the backlog item "Outside tools learn what the app holds".
