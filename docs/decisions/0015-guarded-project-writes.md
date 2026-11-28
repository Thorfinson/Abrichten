# 0015. A project file is written only over the version the writer read

- **Status:** Accepted
- **Code:** `src/main/safeWrite.ts` (`writeProjectFile`, `takeClaim`, `safeWriteFile`, `isTransientRefusal`), `src/shared/projectFile.ts` (`projectFileContent`), `scripts/edit-project.mjs`
- **Guard:** `tests/unit/save-file.test.mjs`, `tests/unit/project-file-edit.test.mjs`
- **Extends:** [0011](0011-safe-saving.md), which stays in force for everything not said here

## Context

- The window's save replaced the file whatever it held by then. A script or a sync client that had written the file since lost its change without a word.
- Scripts wrote the JSON themselves, past the store's rules, with a serialisation of their own.
- On Windows a virus scanner, a sync client or the indexer holds a file that was just written for a moment. A rename over a file that another handle holds open fails with `EPERM` (measured), and the save called such a file read-only.
- A folder that refuses new files by a protection (macOS privacy settings, Windows controlled folder access, an access list) was called read-only, with Finder advice.

## Decision

- **One serialisation.** The window's save and `scripts/edit-project.mjs` turn a project into file content with `projectFileContent`.
- **The expected version.** A project file is written only when it still holds a version the writer knows: for the window the version it read or wrote, or the one the user chose to keep the app's state over ([0016](0016-the-open-file.md)); for a script the SHA-256 its request names. A file that holds something else is refused (`abrichten:project-file-changed`), and nothing is written. A file that is not the held one may be replaced only after the save dialog asked.
- **One claim.** The writer takes an exclusive claim file `.abrichten-<key>.lock` next to the resolved target, holding its process id, computer and time. Window and scripts take the same claim. A claim that exists is refused as busy, unless it was left by a crash: its process is gone (same computer) or it is older than 60 s. Such a claim is removed and taken again, so a crash never needs a manual delete.
- **Checked twice, read back.** The version is checked under the claim and again just before the rename. After the rename the file is read back; if its hash is not that of what was written, the save is refused as `readback` and the project stays unsaved.
- **Refusals that pass.** A rename or a clean-up refused with `EPERM`, `EACCES` or `EBUSY` on Windows, or `EBUSY` anywhere, is tried again for about 1.6 s. Still refused, the file is "in use" (`abrichten:in-use`), not read-only. Creating the temporary file refused with `EPERM` means the folder lets the app create no file (`abrichten:no-new-files`); `EACCES` stays "read-only folder".
- **Said, not only logged.** A save that could not keep the old file's attributes (macOS tags, access list, flags, or even the permission bits) or that leaves other hard links with the old content says so in the status bar. A temporary file that could not be removed after a failure is named.

## Consequences

- A window that saves after a script wrote the file is refused and then asks ([0016](0016-the-open-file.md)); a script whose request was written against an older file is refused.
- This is no compare-and-swap of the file system. A writer that takes no claim (an editor, a sync client) can still replace the file between the last check and the rename, or after the read-back.
- The claim file is visible for the moment of the write; on Windows a dot does not hide it.
- Still not kept, as before: the owner when another user owned the file, and its creation date. On macOS the attribute copy (`/bin/cp -p`) reads the old file's data too, which may download a sync placeholder.
