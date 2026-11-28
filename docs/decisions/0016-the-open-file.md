# 0016. The open file is its path and its content, and the main process is asked first

- **Status:** Accepted
- **Code:** `src/main/lastFile.ts` (`LastFile`), `src/main/index.ts` (the `file:*` handlers), `src/renderer/src/services/projectFile.ts` (`takeFile`, `assess`, `reconnect`), `src/renderer/src/utils/changedFile.ts`
- **Guard:** `tests/unit/file-changed.test.mjs`, `tests/e2e/36-changed-file.spec.ts`, `tests/integration/app.spec.ts`

## Context

- The window tied its file to the project id. Copies of a project share that id, so a backup and the working file were one to the app, and the title showed only the file name.
- The main process compared the file with its last known hash once, at startup. A change made while the app ran was noticed only at the next start, and a save overwrote it before that.
- The startup question said the file was "newer" although the app knew only that it differed, and its answer acknowledged whatever had been reported last, not the version the question showed.
- A switch to another file loaded the new model, cleared undo and closed the question before the main process had accepted the file. When the main process refused, the window showed the new model as clean while the main process still held the old file.

## Decision

- **Identity.** The file is its path as chosen, the file that path resolves to (symbolic links followed) and the hash of its content. The project id plays no part, except once for an auto-save of an older build, which recorded no file.
- **Only the main process names paths.** They come from the native dialogs or from its memory of the file last held. The page refers to a revision it was shown by a token.
- **Watching.** While a file is held, the main process watches its folder (an atomic replace gives the file a new identity, which a watch on the file would lose), checks the file's state on a timer as fallback (some sync and network folders send no events) and on window focus. Each only notifies the page, which then asks for a check by content hash: a touch, or the app's own save, is no change.
- **Answers are bound to what was shown.** Load and keep name the token of the revision the page showed. The main process reads the file again and refuses when it holds something else; the page then asks again.
- **The main process accepts first.** Opening a file, a reload and an answer are one transaction: the main process accepts, then the page loads. Refused, the page keeps its model, its file, its unsaved marker and its undo history. A reply that arrives after a newer edit in the page is taken back, and nothing is loaded.
- **What the page does with a change.** Nothing unsaved, nothing being edited, and the file loads without repairs: it reloads and says so in the status bar. Otherwise it asks: load the file, keep the app's state, compare (in the words of the load report), or decide later. "Keep" makes the app's state unsaved and lets the next save replace exactly the version shown. "Later" is not asked again for that version.
- **Say "changed", not "newer".** The app knows only that the file differs from the version it read or wrote.
- **After a restart** the auto-save records its file (path and the hash of its saved version), and the page holds that file again when the main process remembers the same path.
- **Telling files apart.** The title names the file and its folder; opening another file, also a copy with the same id, starts the eye and the X-ray afresh.

## Consequences

- A file that is missing, half written or a sync placeholder is said once, and the app keeps its state and its file; when the file is back, the next check sees it.
- Undo history does not survive a reload, as it does not survive opening a file.
- A file that would need repairs on loading, or a change while a text field has focus or a drag runs, is asked about rather than reloaded.
- Not built: telling outside tools which file the app holds and whether it has unsaved work.
