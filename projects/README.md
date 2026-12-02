# Projects

One folder per project planned with the app:

```
projects/<name>/
  <name>.abrichten.json            the project file
  <name>.abrichten.entwurf.json    its entries: decisions, requirements, questions, findings (optional)
  attachments/                     the files the entries rest on: data sheets, photos, each under the hash of its bytes
  documents/                       printed documents, generated (never read back)
  decisions-log.md                 the entries as a page to read, generated from the entries file
  …                                whatever else belongs to the project
```

The first four are the layout the app knows. The same folder as one zip file, `<name>.abrichten.zip`, is the project's bundle: the desktop app writes it with "Save as bundle" and unpacks it on "Open", the [web page](../README.md#web-page) opens and downloads it, and `node scripts/bundle.mjs pack | unpack | list | attach` does the same without a window. A bundle holds the project file, the entries, the attachments and, when asked for, the documents; whatever else lies in the folder stays in the folder. A file is added to an entry in the entries panel ("Add file…"), never by copying it into `attachments/` by hand: the entry names it by its hash ([decisions 0354](../docs/decisions-log/0354-a-project-is-a-folder-and-the-same-folder-as-one-zip-file-is-its-bundle.md), [0355](../docs/decisions-log/0355-an-entry-names-the-files-it-rests-on-by-hash-and-type-and-none-is-dropped-silently.md)).

Nothing in this folder but this page is in git: projects are private. An example published on purpose is the exception: `example-kitchen/`, the project the [web page](../README.md#web-page) opens.

The example is never copied or edited by hand. `node scripts/publish-example.mjs <project folder>` produces it from a private project folder: the project file as it is, the entries and the decisions log without provenance (who, when, source, wording), a README with the hashes, and nothing else of the folder. The project file and the entries carry both languages themselves where the project's texts are translated; the decisions log is one page per language: `decisions-log.md` in the language the project's texts are written in, `decisions-log.de.md` or `decisions-log.en.md` in the other (`--lang en,de`, the default; `--lang de` or `--lang en` alone writes one page). It carries no attachments: a maker's data sheet is not the project's to publish, and the published entries name no file. It prints what in the published files still looks like provenance or the way of working, and changes none of it: what should not be published is changed in the app, and the script is run again. Git takes exactly those files of `example-kitchen/` (decisions [0241](../docs/decisions-log/0241-the-example-project-is-produced-by-a-script-and-published-without-provenance.md), [0426](../docs/decisions-log/0426-the-page-opens-in-the-language-its-address-or-the-browser-names-the-examples-log-is-published-in-both.md)).

`decisions-log.md` comes from the app: "Decisions log (.md)" in the entries panel, or `node scripts/export-documents.mjs <project file> <folder> --only decisionsLog`, which writes it into a documents folder of its own. It is never edited by hand; a decision is changed in the entries.

The decisions in a project's log are about the piece that is built. Decisions about the app are in [docs/decisions-log](../docs/decisions-log/README.md).
