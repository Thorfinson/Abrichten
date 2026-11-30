# 0354. A project is a folder, and the same folder as one zip file is its bundle

- **Status:** Accepted, 2026-11-30
- **Code:** `src/shared/bundle.ts` (`packBundle`, `unpackBundle`, `bundleFileName`, `isZip`, `BundleRefusal`, `BUNDLE_WARN_BYTES`, `BUNDLE_MAX_BYTES`), `src/main/bundleFolder.ts` (`packProjectFolder`, `unpackInto`, `unpackFolderFor`), `scripts/bundle.mjs`, i18n `bundle.refused.*`
- **Guard:** `tests/unit/bundle.test.mjs`, `tests/unit/bundle-folder.test.mjs`, `tests/unit/web-bundle.test.mjs`, `tests/e2e/293-web-bundle.spec.ts`

## Context

A project was more than the app knew. [projects/README.md](../../projects/README.md) named a folder with the project file, the entries file beside it and "whatever else belongs to the project", and the app opened the first and found the second by its name. A data sheet a decision rests on lay somewhere in that folder, or in a conversation that ended. The web page could show a project and not take it further: a browser hands a page one file, so a project of one's own came without its entries, and "Save" gave back the project file alone ([spec 11](../specs/11-assistant-and-bundle.md), part 9).

The repository's owner settled that the whole project is one download, and that the web page warns when it passes 100 MB.

## Decision

- **One layout, two carriers.** A project is a folder:

  ```
  <name>.abrichten.json            the project file
  <name>.abrichten.entwurf.json    its entries (optional; named by designFileName)
  attachments/<sha256>.<ext>       the files the entries rest on (optional; decision 0355)
  documents/                       generated documents (optional; never read back)
  ```

  The desktop app works on the folder. The same folder as one zip file is the **bundle**, which the web page opens and downloads. `src/shared/bundle.ts` holds the layout's rules once, for the window, the main process and the scripts.
- **Its name is `<name>.abrichten.zip`** (`bundleFileName`: the project file's name with `.abrichten.json` or `.json` replaced). The name is what dialogs filter for. What decides is the content: a file that begins as a zip file does is read as a bundle, whatever it is called (`isZip`), so a download a browser renamed still opens.
- **The project file and the entries file are packed as they are, byte for byte.** Nothing is parsed and written again on the way in or out. An attachment is stored as it is (a PDF and a photo are packed already); text is deflated.
- **A bundle holds the files of the layout and nothing else.** Packing takes the project file, the entries file named after it, the files of `attachments/` that are named as an attachment is, and documents only when asked for. So a key, the settings and the window's own marks are never in a bundle: nothing reads them into one.
- **Reading takes the layout and names the rest.**
  - The project file is the one file at the top named `*.abrichten.json`; where there is none, the one JSON file that is no entries file. None, or several: refused in words.
  - A zip of the project's folder itself (everything under one folder) reads the same, and so does one written with back-slashes in its names.
  - Every other member is named (`leftOut`) and not read: a note, another project's entries, a settings file someone put in. A name that would lead out of a folder is never one of the layout's.
  - `documents/` is unpacked into a folder by the desktop app and never read by the app: documents are made from the model.
- **The same parts give the same bytes.** Members carry no time of their own and are written in a fixed order, so a bundle says nothing about when or where it was made, and a test can compare two.
- **Sizes.** A bundle is packed and read in memory. From 100 MB of unpacked content (100,000,000 bytes) the web page warns ([decision 0356](0356-on-the-web-page-a-project-of-ones-own-has-its-entries-written-into-the-tab-and-save-hands-over-the-bundle.md)); above 1 GB a bundle is neither read nor written, and that is said.
- **One library reads and writes the zip:** fflate, pinned to an exact version, without code loaded at run time. It is imported in one place and only when a bundle is packed or read, so the working view loads nothing for it.
- **A refusal has a code and a sentence** (`BundleRefusal`; the window's words `bundle.refused.*`, the command's in `scripts/bundle.mjs`): not a zip, no project file, several, too large, a name the layout does not have, a file twice, a folder that holds something, a write over a file of the project.

## Consequences

- A project is handed on as one file, and the web page is a place to open it, work on it and take it away again.
- Two project files in one folder share its `attachments/`: each reads the other's files as "named by no entry". A project has a folder of its own.
- A bundle carries no manifest and no version of its own: it is the files it holds, and each says its own format.
- Anything a person adds to a project folder besides the layout (`decisions-log.md`, notes) stays in the folder and is not in a bundle. The decisions log is generated from the entries, and comes with `documents/` when those are asked for.
- Not built: a bundle larger than memory holds (it would have to be streamed), and an encrypted one.
