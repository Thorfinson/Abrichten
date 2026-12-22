# 01 — Headless editing

Source: `esany/Abrichten#1` · Depends on: nothing · Unblocks: 06, 07, 09

**Status: built** (see [Built](#built) below). The "Today" section describes the code before it.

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

## Built

`scripts/edit-project.mjs` (module `editProject`, `ACTIONS`, and a command line), the guarded write in `src/main/safeWrite.ts` (`writeProjectFile`, [decision 0018](../decisions-log/0018-guarded-project-writes.md)) and the one serialisation `projectFileContent` in `src/shared/projectFile.ts`. Usage is in the script's head comment.

| Criterion | Built | Test |
|---|---|---|
| Entry point without a display; store actions by name | yes: a module and a command line, a JSON list of actions with their arguments | `tests/unit/project-file-edit.test.mjs` |
| Same validation and same write path as the UI save | the store's actions, the window's own checks before them, the load check on the result; written by `writeProjectFile`, which the window's `file:save` uses too (it builds on `safeWriteFile`) | same, and the guard on both sources |
| Headless edit equals the UI's save | byte-identical for the same edit at the same time; in the real app equal but for `updatedAt` | same; `tests/integration/app.spec.ts` |
| Same message as the UI for a rule violation, file unchanged | the app's own i18n texts (parameter names, a short word in use, the design lock, the load report's words); what the store refuses itself (the design lock, a part beyond the bounds a file may hold) in the sentence the window shows, from the one function both use (`store/designLock.ts` `lockedNoticeText`) | same |
| A failed run leaves the target byte-identical | yes: every check comes before the write; the write itself is atomic and guarded | same; `tests/unit/save-file.test.mjs` |
| Dry run | `--dry-run`: the same report and exit code, nothing written | same |

Further requirements:
- **Fixed list:** built (`ACTIONS`, 47 store actions, with the room's `setRoom`, `setRoomElement`, `removeRoomElement` (spec 07): every one but loading, resetting and marking as saved; a test fails when the store gains an action the list does not name).
- **A no-op is an error:** built, per action.
- **Expected input:** built (`expectedSha256` is required; checked on reading and again under the claim and before the rename).
- **One write claim:** built; a claim left by a crash is taken over when its process is gone or after 60 s ([decision 0018](../decisions-log/0018-guarded-project-writes.md)).
- **Read-back:** built.
- **Ids first:** built: parts without an id or with an id used twice are refused before any edit.
- **Formulas:** a parameter change evaluates them again (the store's own `setParameter`); sizes that disagree with their formula are reported (`formulaMismatch`), not changed. Since loading gives such a size what its formula gives ([decision 0015](../decisions-log/0015-size-and-formula-stay-together.md)), a file with one is a file the loader would change: it is refused (`needs-repair`), with each size in the refusal and in `formulaMismatch`, which is read off the loaded project (the script evaluates no formula itself).
- **Scope and version:** the result names the code version (`version`). The script edits only; it makes no evaluation, so it names no scope.

Built since (wave 4, [decisions 0110](../decisions-log/0110-every-workshop-document-has-one-builder-for-window-and-script.md), [0111](../decisions-log/0111-a-script-names-the-ids-it-creates-and-the-time-of-its-change.md)):
- **Ids a script names.** A request may name the id of a new part, joint, cutout, room element, key dimension, project material or hardware item in the object it gives, and of an assembly, a step or a duplicate on the action (`"id"`, `"ids"`), so one request can create parts and join them. Each named id is 1 to 64 letters, digits, `-` or `_`, used by nothing in the project and not named twice; otherwise the request is refused. The store takes ids and the time from `store/idSource.ts`; the window keeps random ids and the clock. Test: `tests/unit/project-file-edit-ids.test.mjs`.
- **The time of a change.** `"at"` (an ISO time in UTC) stamps `updatedAt`, a release's time and a plan set's date. With every new id named and `"at"` given, the same request on the same file writes the same bytes, and the dry run names the hash the run writes.
- **`updatedAt` stays when nothing changes.** An action that changes only the time, and actions that together change nothing, are refused as no-op; the file is byte-identical.
- **One loader for the scripts.** `scripts/lib/app.mjs` loads the app's TypeScript with every import form the code uses (extensionless, a directory's index, JSON without an attribute) and gives the window's words; `edit-project.mjs`, `edit-design.mjs` and `export-documents.mjs` use it. Test: `tests/unit/script-loader.test.mjs`.
- **Every workshop document without the window.** `scripts/export-documents.mjs` writes a project's documents from the builders the panels call, byte for byte the window's output for the same settings (`tests/e2e/100-documents-headless.spec.ts`, `tests/unit/export-documents.test.mjs`); usage in [features](../user/features.md#scripts-without-a-window).

Answers to the open questions, as built:
- The actions a script may call: the store's editing actions, listed in `ACTIONS`.
- The design lock: a request is "design" unless it says `"workspace": "assembly"`; then the lock applies with the window's message.
- The auto-save: no store action depends on it (`services/autoSave.ts` listens to it from outside); the script never touches it.
- `updatedAt`: set by the store's actions, as in the window, or to the request's `"at"`. A run that changes nothing, or nothing but the time, is refused, so it never rewrites the file.

## Out of scope

- A network API or a long-running server.
- New editing rules. The entry point exposes what the store has.

## Open questions

- Which store actions form the stable, documented set a script may call?
- Does the design lock of assembly mode apply to headless edits, or is headless always "design"?
- The auto-save (IndexedDB) does not exist in Node. The headless path must never read or write it; confirm no store action depends on it.
- How `updatedAt` is set, so that a headless run with no edits leaves the file unchanged.
- Whether the fork's candidate is taken as the start, once published, and in which order its parts are reviewed: the guarded write first, then the script, then the window binding of spec 02.
