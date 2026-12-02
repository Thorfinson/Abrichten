# 0241. The example project is produced by a script and published without provenance

- **Status:** Accepted, 2026-11-29. Superseded in part by [0426](0426-the-page-opens-in-the-language-its-address-or-the-browser-names-the-examples-log-is-published-in-both.md): the decisions log is published in both languages, `decisions-log.md` in the project's text language and `decisions-log.<other>.md` beside it, so the folder holds up to five files; one language named writes the four as before.
- **Code:** `scripts/publish-example.mjs` (`publishExample`, `lookOver`), `scripts/lib/example.mjs`, `scripts/build-pages.mjs` (`exampleToPublish`), `scripts/privacy-scan.mjs`, `.gitignore`, `.gitattributes`
- **Guard:** `tests/unit/published-example.test.mjs`, `tests/unit/build-pages.test.mjs`, `tests/e2e/180-web-page.spec.ts`

## Context

The [intent page](../intent.md) says the app is shown with an example project, "published on purpose, with the decisions about the piece itself and nothing about the app or the way of working". Everything else about projects says the opposite, and rightly: `projects/` is not in git, `*.abrichten.json` and `*.entwurf.json` are ignored wherever they lie, and the privacy scan reports the terms of a private list.

There was no way from a private project folder to a published one. Copying by hand would take the entries as they are, with who decided, when, from which source and in which words, and whatever else lies in the folder. And once the example was in git, the privacy scan would report all of it: its part names are what a private list names.

## Decision

- **One folder, four files.** `projects/example-kitchen/` holds the project file, the entries file beside it, `decisions-log.md` and a `README.md`, each named after the example (`scripts/lib/example.mjs`). `.gitignore` lets in exactly these four; anything else put into the folder stays out of git. `.gitattributes` keeps them byte for byte.
- **Only the script writes it.** `node scripts/publish-example.mjs PROJECT_FOLDER` reads the private folder through the app's own loaders and writes the example:
  - the project file, byte for byte. It is read and checked as on opening; one that loading would change is refused;
  - the entries without provenance, through the design module's one rule (`withoutProvenance`, [decision 0191](0191-a-projects-decisions-log-is-a-page-built-from-its-entries.md));
  - the decisions log through the export's document kind `decisionsLog` with `{ "decisionsLog": { "provenance": false } }`, made from the published pair, so it names the published entries file;
  - a README that says what the folder is, which script wrote it, and the hashes of the files and of what they were made from.
  Nothing else of the folder is copied. The same input gives the same bytes: nothing written holds a time or a path.
- **It reports and never changes.** The script prints what in the two published files still looks like provenance or the way of working: a mention of a chat or an assistant, an issue number, version control, how something was agreed, a date, an address, a form of address before a name, a name given with `--names`. It names the times and persons the format itself keeps, and lists every name and every free text for a person to read. What should not be published is changed in the app, and the script is run again.
- **The page takes it only as the script wrote it.** `scripts/build-pages.mjs` puts the four files into `examples/example-kitchen/` of the folder to publish, after it has checked them: every file has the hash the README states, the project file loads without a change, and the entries carry no provenance by the one rule. Without the folder the page is published with no example and offers none.
- **The page opens it as a file.** "Open the example" in the welcome and in the command palette, and the link `?example=example-kitchen`, load the project file and its entries through the opening the app uses for a file, with the load report ([decision 0240](0240-the-web-page-keeps-nothing-and-one-workflow-publishes-it.md)).
- **The privacy scan leaves out exactly that folder and says so,** in every outcome, with the number of files. What the example may hold is looked at where it is produced.

## Consequences

- The project file is published as it is: its part names, notes, the times it keeps and a release mark. The report shows them; the script does not decide.
- The published entries keep the kind of agent and the door (person, AI, tool; window, script). Without them a decision an AI took would read as a person's.
- The look-over is a list of patterns. It cannot know a name it was not given, and a sentence can tell of the way of working without matching any of them. Reading the report and the files stays a person's part.
- This change holds no example. The real one is produced from the kitchen's folder and committed by its owner after he has read the report.
- Not built: more than one example in git. The script takes another name, and says that only `projects/example-kitchen/` is published.
