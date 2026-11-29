# Projects

One folder per project planned with the app:

```
projects/<name>/
  <name>.abrichten.json            the project file
  <name>.abrichten.entwurf.json    its entries: decisions, requirements, questions, findings (optional)
  decisions-log.md                 the entries as a page to read, generated from the entries file
  …                                whatever else belongs to the project: manuals, measurements, printed documents
```

Nothing in this folder but this page is in git: projects are private. An example published on purpose is the exception: `example-kitchen/`, the project the [web page](../README.md#web-page) opens.

The example is never copied or edited by hand. `node scripts/publish-example.mjs <project folder>` produces it from a private project folder: the project file as it is, the entries and the decisions log without provenance (who, when, source, wording), a README with the hashes, and nothing else of the folder. It prints what in the published files still looks like provenance or the way of working, and changes none of it: what should not be published is changed in the app, and the script is run again. Git takes exactly those four files of `example-kitchen/` ([decision 0241](../docs/decisions-log/0241-the-example-project-is-produced-by-a-script-and-published-without-provenance.md)).

`decisions-log.md` comes from the app: "Decisions log (.md)" in the entries panel, or `node scripts/export-documents.mjs <project file> <folder> --only decisionsLog`, which writes it into a documents folder of its own. It is never edited by hand; a decision is changed in the entries.

The decisions in a project's log are about the piece that is built. Decisions about the app are in [docs/decisions-log](../docs/decisions-log/README.md).
