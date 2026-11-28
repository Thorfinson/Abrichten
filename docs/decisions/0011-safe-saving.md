# 0011. Saving is atomic and never replaces what it may not write

- **Status:** Accepted
- **Code:** `src/main/safeWrite.ts` (`safeWriteFile`, `writeTarget`)
- **Guard:** `tests/unit/save-file.test.mjs`
- **Partly superseded by [0015](0015-guarded-project-writes.md):** a refusal that may pass is tried again before it counts, a file still refused then is "in use", a folder that refuses new files by a protection is said as such, and a project file is written only over the version the writer read.

## Context

- A failed save could leave a half-written file.
- Saving over a symbolic link replaced the link with a plain file, while the real file kept its old content and the app said "saved".
- A write-protected file was replaced without a word.
- A failed export vanished without a message, and the cutting list said "Exportiert" even when nothing was written.

## Decision

- The project and every export are written to a hidden temporary file in the same folder, flushed to disk, then renamed over the target. If anything fails, the old file stays and the temporary file is removed.
- A symbolic link is followed: the file it points to gets the new content, and the link stays a link.
- The new file keeps the old file's permission bits, and on macOS also its access list, flags and extended attributes (Finder tags among them).
- A file without write permission, a locked file, or a folder the app may not write is refused before anything is written, with a sentence in the status bar. The project stays unsaved.
- Every export goes the same way and reports a failure in the status bar.

## Consequences

- Not kept: the old file's owner, when another user owned it, and its creation date.
- On macOS the flush is a full one (F_FULLFSYNC).
