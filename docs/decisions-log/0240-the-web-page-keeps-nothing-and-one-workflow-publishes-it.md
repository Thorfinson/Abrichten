# 0240. The web page keeps nothing, and one workflow publishes it

- **Status:** Accepted, 2026-11-29. Superseded in part by [0279](0279-the-web-page-says-itself-in-one-line-and-offers-no-assistant.md): the band is one line, a second one while the example is open; the status bar shows its line only while the band is closed; the assistant has no button on the web page. Superseded in part by [0347](0347-the-assistant-is-on-the-web-page-with-a-persons-own-key-and-the-page-says-what-leaves-it.md): the reading "nothing goes to a server", the published page's policy `connect-src 'self'`, and that the assistant is not on the web page. Superseded in part by [0356](0356-on-the-web-page-a-project-of-ones-own-has-its-entries-written-into-the-tab-and-save-hands-over-the-bundle.md): in a project of one's own the entries are written into the tab; the published example stays read only. Superseded in part by [0426](0426-the-page-opens-in-the-language-its-address-or-the-browser-names-the-examples-log-is-published-in-both.md): the page starts in the language its address names (`?lang=`), else in the first of the browser's languages that is German or English, else in English.
- **Code:** `services/webPage.ts` (the mark, `keepNothing`), `services/webFiles.ts` (files as a browser can), `services/storage.ts`, `components/web/WebPageNotice.tsx`, `scripts/build-pages.mjs`, `.github/workflows/pages.yml`
- **Guard:** `tests/unit/web-page.test.mjs`, `tests/unit/build-pages.test.mjs`, `tests/unit/pages-workflow.test.mjs`, `tests/e2e/180-web-page.spec.ts`

## Context

The [intent page](../intent.md) says: "The web page shows it with the example project and keeps nothing." There was no web page. The built window part did run as plain files in a browser, but only for the end-to-end tests, and it assumed either the desktop app or that harness:

- "Open" did nothing in a browser, without a word.
- The auto-save put the project into the browser's database, and the language, the settings with the assistant's key and the chat into the browser's local storage. On a public page that is keeping what a visitor does.
- The content security policy let the page connect to any https host, for the assistant's endpoint.
- Nothing assembled a folder to publish, and nothing published one. The repository has no CI, on purpose: Abrichten is a local tool, and a change is checked on the machine it is made on ([testing](../dev/testing.md#before-a-commit)).

## Decision

- **The web page is the same build, marked.** `npm run build` writes the window part once. `scripts/build-pages.mjs` copies it into `out/pages` and marks its `index.html` (`<meta name="abrichten-web-page">`, naming the examples published beside it). A page with the mark and without the desktop app's bridge is the web page. The desktop app and the end-to-end harness load the same script without the mark and behave as before.
- **"Keeps nothing" is read as strictly as it can be.** Nothing goes to a server, and nothing goes into the browser's own storage:
  - The published page's policy is `connect-src 'self'`: the browser lets it read its own folder and connect to nothing else. The script refuses a policy it does not know, so a change to the app's policy is looked at before it is published.
  - `services/webPage.ts` is the first module the page loads. On the web page it puts a store that ends with the tab in the place of `localStorage` and `sessionStorage` before any other module reads them. The language, the "welcome seen" mark, the settings and the chat are as on a first start, every time.
  - The auto-save database is never opened (`services/storage.ts`), and nothing says "auto-saved".
  - What follows is said or handled: the page starts in the browser's language (German, or else English); the browser asks before a tab with unsaved changes is left; "Save" hands the project over as a download.
- **The page says once, quietly, what it is.** A band under the toolbar: this is the web page, nothing is uploaded, nothing is kept, on a server or in this browser. On request it lists what only the desktop app does: work on a file on disk with an auto-save, read and write the entries beside a project, the assistant, the scripts. Closed, it stays closed for the visit; one line in the status bar, where the desktop app says "auto-saved", brings it back.
- **Files as a browser can.** On the web page `services/webFiles.ts` stands where the desktop app's bridge is, with the part a browser can keep. "Open" reads a file the person chooses, inside the page. The published example is fetched from the page's own folder. Both go through the opening the app uses for a file: observed, accepted by token, loaded, with the load report. What a browser cannot do is left out of the bridge, and the window falls back by itself as it does in the harness.
- **The assistant is not on the web page.** It needs a key, which the page would not keep, and it sends the design to a service, which the page says it does not do. Its button says so; the settings show no key field.
- **The entries are read, never written, on the web page.** A browser page has no file to write them to. An action on an entry is refused in words.
- **One workflow, and deliberately the only automation.** `.github/workflows/pages.yml` runs on a push to `main` and by hand: install, `npm run verify:quick` (typecheck, unit tests, privacy scan), build, `scripts/build-pages.mjs`, deploy with the Pages actions. One job, no end-to-end suite, no browser, no Electron binary. It says at its top why it is the only one, and `tests/unit/pages-workflow.test.mjs` holds its steps and its permissions.

## Consequences

- What a visitor does on the page ends with the tab unless it is saved as a file. A preference is not remembered between visits.
- A file of one's own is opened without the entries beside it: a browser hands a page one file, never its folder.
- The workflow checks what runs without a browser. A change is still checked locally with `npm run verify`; the workflow failing stops a deployment, nothing else.
- The install leaves out the install scripts (`npm ci --ignore-scripts`): Electron 45 fetches its binary in the package's postinstall and reads no variable that skips it. So that the unit tests pass without the binary, the export asks whether it is installed before it imports `electron`, which would fetch it (`scripts/lib/hidden-window.mjs` `electronInstalled`); the instruction then takes its line pictures and says so, and the one test that prints a PDF is skipped with the reason.
- The unit tests must pass on Linux, where they had run on macOS and Windows.
- To deploy, the repository's Pages source has to be "GitHub Actions". That is a setting of the repository, not of this code.
- Not built: saving into a file from the browser, an offline copy of the page, editing entries on the page, the assistant with a key for one visit.
