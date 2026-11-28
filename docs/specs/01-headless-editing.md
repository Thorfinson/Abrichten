# 01 — Headless editing

Source: `esany/Abrichten#1` · Depends on: nothing · Unblocks: 06, 07, 09

## User story

As someone who generates or batch-edits project files with scripts, I want to open a project, run the app's own editing commands with their validation and rules, and save through the same path, without a window, so that scripted edits cannot bypass the rules the UI applies.

## Why

A script that writes the project JSON directly skips everything the store does on load and on edit. The file and the app then drift apart. One visible case: boards get their part numbers when the app loads a project. So a script-written file has none until someone opens and saves it in the app, and that save changes every board.

## Today (checked against the code in this repository)

- Saving and opening exist only as IPC handlers behind native dialogs: `src/main/index.ts:130` (`file:save`) and `:146` (`file:open`).
- The editing logic lives in the renderer's store: `src/renderer/src/store/useProjectStore.ts:293` (`loadProject`). Validation is in `src/renderer/src/utils/validateProject.ts:45`.
- The store already runs without a window. It is zustand + zundo without React, and the unit tests drive it directly in Node (`tests/unit/store-actions.test.mjs:1-17`).
- The safe write (`src/main/safeWrite.ts:130`, `safeWriteFile`) imports nothing from Electron, so a command-line entry point can use it as it is.
- The UI serialises with `JSON.stringify(project, null, 2)` in `src/renderer/src/services/projectFile.ts:54`. Nothing else shares that line.
- Formulas are evaluated again only when a parameter changes or is renamed, never on load (`useProjectStore.ts:95-104, 578-585, 598-606`). A script that changes a parameter in the file leaves the sizes stale ([E19](../known-defects.md)).
- Part ids are not checked for uniqueness across assemblies, and a part with an empty id gets a new one on load ([E16, E17](../known-defects.md)). A script that addresses a part by id can hit two parts, or one that changes on every load.
- What the load simulation reads is one function, `staticInputs` (`src/renderer/src/utils/activeParts.ts:46-65`). A script can call it to get the same scope as the window.
- No entry point in this repository ties these together. An implementation candidate exists in the fork but is not published (next section).

## Implementation candidate in the fork

An implementation candidate for this spec and spec [02](02-outside-changes.md) exists in the fork but is not published. It shares guarded project writes between scripts and the window, and reloads the bound file in Electron (25 files, +1177/−308). What follows describes it; paths named "in the candidate" do not exist in this repository.

What it does for this spec:
- `scripts/edit-project.mjs preview|commit FILE REQUEST` loads the file through the store's `loadProject`. It refuses a file that the loader would repair, applies the change through the store, and refuses a change that changes nothing. It reports the part numbers that the load gave out, and in `commit` mode writes the result.
- The request names the project id, the assembly and board ids, and the SHA-256 of the input it expects. A file that changed since is refused (`scripts/edit-project.mjs:26-46` in the candidate).
- The write goes through `writeProjectFile` in the candidate's `src/main/safeWrite.ts`, shared with the window. It takes an exclusive claim file next to the target, checks the hash before the rename, and reads the result back. Its own comment states the limits: a claim left behind by a crash refuses all later writes, independent writers can still race the last check, and it is "not a filesystem CAS".
- Tests in the candidate: `tests/unit/project-file-edit.test.mjs`, `tests/integration/project-file.mjs`. The fork reports 394 unit and 20 end-to-end tests, typecheck and build passing, and a native run on macOS. None of this was run here.

Against the acceptance criteria below:

| Criterion | Candidate |
|---|---|
| Entry point without a display | yes, but for one action only: `updateBoard` with a new position |
| Same validation and same write path as the UI save | loads through the store; writes through the guarded write shared with the window |
| Test: headless edit equals the UI's save | tests exist; what exactly they compare was not checked |
| Same message as the UI for a rule violation | no: the script throws messages of its own |
| A failed run leaves the target unchanged | intended (hash check, claim, temp file and rename) |
| Dry run | yes (`preview`) |

Open in the candidate: a general list of actions by name, the design lock question, how `updatedAt` is set. It also leaves open the failure case a review raised in the window's file switch (see spec [02](02-outside-changes.md)).

## What to build

1. One function that turns a project into file content, used by the UI save and by the headless path.
2. A module entry point: open a file, apply a list of store actions by name with arguments, write the result.
3. A command-line wrapper around it. It reads the action list as JSON and has a dry-run mode that reports what would change and writes nothing.
4. The load report (`utils/loadChanges.ts`) is printed whenever loading changed something.

## Acceptance criteria

- A command-line or module entry point opens a project file, applies store actions by name, and writes the result without a display.
- Writing uses the same validation and the same `safeWriteFile` as the UI save.
- A test applies one edit headless and checks that the file equals what the UI would have saved for the same edit.
- A rule violation is reported with the same message as in the UI, and the file is not changed.
- A failed run leaves the target file byte-identical.
- Dry run: exit code and report as for a real run, target untouched.

## Further requirements from the fork review

Source: fork review, and the plan behind the candidate. Not yet acceptance criteria.

- **Fixed list of actions.** The actions a script may call are a fixed list; anything else is refused.
- **A no-op is an error.** A request that changes nothing fails instead of rewriting the file.
- **Expected input.** A request names the hash of the file it was written against. A different file on disk is refused, never edited.
- **One write claim.** Window and scripts take the same claim on the target. What happens to a claim left behind by a crash is stated, not left to a manual delete.
- **Read-back.** The written file is read back and compared.
- **Ids first.** A run refuses a file with duplicate part ids, or one whose parts lack ids, instead of editing one of them at random ([E16, E17](../known-defects.md)).
- **Formulas.** A run that changes a parameter evaluates the formulas again, as the UI does. A run that loads a file says when its formulas and sizes disagree ([E19](../known-defects.md)).
- **Scope and version.** A headless evaluation (statics, lists) names its scope (`staticInputs`) and the code version in its result. A script that falls back to "all boards" when an import fails must stop, not report a different scope with exit code 0.

## Out of scope

- A network API or a long-running server.
- New editing rules. The entry point exposes what the store has.

## Open questions

- Which store actions form the stable, documented set a script may call?
- Does the design lock of assembly mode apply to headless edits, or is headless always "design"?
- The auto-save (IndexedDB) does not exist in Node. The headless path must never read or write it; confirm no store action depends on it.
- How `updatedAt` is set, so that a headless run with no edits leaves the file unchanged.
- Whether the fork's candidate is taken as the start, once published, and in which order its parts are reviewed: the guarded write first, then the script, then the window binding of spec 02.
