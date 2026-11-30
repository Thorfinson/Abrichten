# 0357. The desktop app unpacks a bundle into a folder and packs the folder as it is on disk

- **Status:** Accepted, 2026-11-30
- **Code:** `src/main/bundleIpc.ts` (`registerBundleIpc`: the channels `attachment:list`, `attachment:add`, `attachment:read`, `attachment:open`, `attachment:remove`, `bundle:save`, and `open`), `src/main/bundleFolder.ts`, `src/preload/bundle.ts`, `src/shared/bundle.ts` (`BundleAPI`), `components/bundle/SaveBundleDialog.tsx`, `components/bundle/bundleDocuments.ts`, `scripts/bundle.mjs`, i18n `bundle.save.*`, `bundle.opened.*`
- **Guard:** `tests/unit/bundle-folder.test.mjs` (the main process's functions and channels with what Electron brings stood in, and the command), `tests/unit/bundle-documents.test.mjs` (the documents generated for a bundle are the export command's, byte for byte), `tests/unit/design-module-guard.test.mjs`

## Context

The desktop app works on a project file on a disk: the guarded open, the entries beside the file, a change made outside noticed ([decisions 0018](0018-guarded-project-writes.md), [0019](0019-the-open-file.md), [0070](0070-design-entries-live-beside-the-project-file.md)). A bundle is the same project as one file ([decision 0354](0354-a-project-is-a-folder-and-the-same-folder-as-one-zip-file-is-its-bundle.md)). The app could have worked inside the zip, as the web page works in its tab. It would then have had two ways to hold a project, and every rule about the open file twice.

## Decision

- **The app never works inside a bundle.** "Open" offers bundles beside project files. A chosen file that is a zip is read as a bundle; the app asks for a folder and unpacks it there; the project file in that folder is then opened as any project file is. From there on it is a project folder like any other.
- **Where it is unpacked:** into the folder the person chooses when that is empty or not there yet, else into a new folder inside it, named after the project. Nothing is written over a file that is there: when one of the files exists, nothing is written at all and that is said. Where it went, and what the zip held besides a project, is said after loading.
- **"Save as bundle" packs the folder of the held project file as it is on disk:** the project file and the entries file byte for byte, and every file of `attachments/` that is named as an attachment is, also one no entry names. It needs a project file the window holds and nothing unsaved: what is packed is what is on disk, never the window's state. It is written through the safe write, to a name the person chooses in a save dialog, and never over a file of the project itself. What the entries name and the folder lacks is said, not packed around.
- **`documents/` only when the person ticks it**, generated then by the one builder of every workshop document (`utils/documentSet.ts` `documentSet`, [decision 0110](0110-every-workshop-document-has-one-builder-for-window-and-script.md)) for the window's project with the panels' start settings, with what the entries say read as the export command reads them, and with the decisions log. The instruction's pictures are the line pictures. The folder's own `documents/` is not taken: documents are made from the model, each time.
- **Never in a bundle:** a key, the settings, the window's own marks. Packing reads the layout's files and nothing else of the folder, the profile or the window.
- **The page names no path.** As for the entries file, every channel is for the project file the window holds, which the page names by its resolved target; the file an attachment call means is found beside it by a name that is checked. Only a file named as an attachment is, is handed to the system to open, and a file is removed into the system's bin, not deleted.
- **What Electron brings is handed in** (`registerBundleIpc` takes the dialogs, the shell's calls and `ipcMain.handle`), so the unit tests run the channels with stand-ins. `src/main/index.ts` registers them with one call and passes the chosen file of "Open" through `open`.
- **The command does the same without a window:** `node scripts/bundle.mjs pack | unpack | list | attach`, with the functions the main process calls. `pack --documents` takes the folder's `documents/` as it is, which `scripts/export-documents.mjs` writes.

## Consequences

- Every rule about the open file holds for a project that came as a bundle: it is a file in a folder.
- A bundle saved from the window and one packed by the command hold the same project file, entries and attachments. Their documents differ in one point: the command takes the export folder with its manifest, the window writes the set without one.
- Generating the documents runs every check on the window's thread and takes a moment; the dialog says that it works. It is loaded only when asked for.
- The channels are held by unit tests with stand-ins for Electron's dialogs and shell. They have not been run in the real app by a test: `tests/integration` has no case for the bundle yet.
