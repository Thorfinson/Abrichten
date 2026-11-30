# 0356. On the web page a project of one's own has its entries written into the tab, and "Save" hands over the bundle

- **Status:** Accepted, 2026-11-30. Supersedes [0237](0237-on-the-web-page-the-entries-are-read-only-and-that-is-said-before-anything-is-typed.md) for a project of one's own, and [0240](0240-the-web-page-keeps-nothing-and-one-workflow-publishes-it.md) in the points "the entries are read, never written, on the web page" and "a file of one's own is opened without the entries beside it" (a bundle brings them)
- **Code:** `services/webFiles.ts` (`isExampleTarget`, `ownFor`, `designWrite`, the attachment calls, `save`, `state`), `design/designSync.ts` (`writesNoEntries`, `notWritable`), `services/projectFile.ts` (`saveFile`, `confirmDiscardChanges`), `hooks/useUnsavedChanges.ts` (`useUnsaved`), `components/web/WebSaveLine.tsx`, i18n `webPage.entriesNotWritten`, `bundle.web.*`
- **Guard:** `tests/unit/web-page-entries.test.mjs`, `tests/unit/web-bundle.test.mjs`, `tests/e2e/293-web-bundle.spec.ts`, `tests/e2e/294-web-old-files.spec.ts`, `tests/e2e/180-web-page.spec.ts`

## Context

The web page keeps nothing, and decision 0237 drew from that: it has no file to write an entry to, so the entries are read only, and that is said before anything is typed. A project of one's own was opened as one file, without its entries, and "Save" handed back the project file. So the page could show a project and not take it further ([spec 11](../specs/11-assistant-and-bundle.md)).

With the bundle ([decision 0354](0354-a-project-is-a-folder-and-the-same-folder-as-one-zip-file-is-its-bundle.md)) the page has a place for entries after all: not a file it keeps, but the download it hands over.

## Decision

- **"Open" takes a project file, as before, or a bundle.** A bundle is told by its bytes. Its project file is opened as any file is: observed, accepted by token, loaded, with the load report. Its entries and its attachments come with it into the tab. What the zip holds besides a project is named, and generated documents are not kept by the page; both are said.
- **In a project of one's own the entries are written, into the tab.** A project of one's own is a project file or a bundle a person opened, or a project saved from the tab. The page's bridge (`services/webFiles.ts`, which stands where the main process is) takes the write as the main process does: only over the version the window read, none expected where there are none. The first acceptance of a finding makes the entries, as in the desktop app. Files are attached the same way ([decision 0355](0355-an-entry-names-the-files-it-rests-on-by-hash-and-type-and-none-is-dropped-silently.md)).
- **The published example stays read only, with its sentence.** The rule has one place: `design/designSync.ts` `writesNoEntries()` answers with the sentence where the page is the web page and the held file is the published example (`services/webFiles.ts` `isExampleTarget`), and null otherwise. `notWritable()` asks it first, the hook that says why a finding cannot be accepted asks it first, and the bridge refuses a write for the example itself, entries and attachments alike. The sentence says what is so and what to do: the published example is shown and not changed; in a project of your own you write entries here, and they stay in this tab until you save.
- **A saved project is held.** After "Save" the tab holds what was downloaded, as a project of one's own, under the project's name. So a new project gets its entries after its first save, and where no file is held the page says what the app says ("save or open the project as a file first"), which now helps there. The example saved is a copy of one's own.
- **"Save" downloads the project file while there is nothing else, and the bundle as soon as the tab holds entries or attachments.** The band says which: its line still says that "Save" downloads the project, and with the bundle a sentence beside it says so ("With its entries and attachments, as one bundle"). The band stays one line ([decision 0279](0279-the-web-page-says-itself-in-one-line-and-offers-no-assistant.md)). The project file in the bundle is the project as "Save" writes it, and the entries are the text the window wrote, byte for byte.
- **What is written in the tab and not yet downloaded is unsaved work.** Nothing else holds it. The status bar and the title say so, the browser asks before the tab is left, and "Open", "New" and the example ask before they replace it (`useUnsaved`, `confirmDiscardChanges`). In the desktop app the entries are in their file at once, and only the project counts.
- **The page warns when what the tab holds passes 100 MB:** once when the size is passed, and in a line of the band for as long as it is so. It holds a bundle in memory; the desktop app works on the folder.
- **The page still keeps nothing.** The entries and the attachments are in the page's memory and end with the tab: nothing goes into the browser's storage, and no request leaves the page's folder for them. The bridge starts no download itself; the page that asked does.

## Consequences

- A project can be taken through the web page whole: opened as a bundle, worked on with its reasons, downloaded again.
- An entry written on the page reads "entered in the window" by a person, as in the desktop app: the page is the window.
- A project file opened alone still comes without its entries: a browser hands a page the file, never its folder. The bundle is how they travel.
- The desktop app's words "reads and writes the entries beside a project file" stay true of it alone; on the page the entries live in the tab and in the bundle.
- Two tabs do not know of each other, and a bundle opened twice is two copies.
- Not built: the first entry of a project without accepting a finding. In the window, as in the desktop app, the entries panel shows once there are entries; the first ones come from an accepted finding, from a bundle, or from a script.
