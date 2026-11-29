# Projects

One folder per project planned with the app:

```
projects/<name>/
  <name>.abrichten.json            the project file
  <name>.abrichten.entwurf.json    its entries: decisions, requirements, questions, findings (optional)
  decisions-log.md                 the entries as a page to read, generated from the entries file
  …                                whatever else belongs to the project: manuals, measurements, printed documents
```

Nothing in this folder but this page is in git: projects are private. An example published on purpose is the exception.

`decisions-log.md` comes from the app: "Decisions log (.md)" in the entries panel, or `node scripts/export-documents.mjs <project file> <folder> --only decisionsLog`, which writes it into a documents folder of its own. It is never edited by hand; a decision is changed in the entries.

The decisions in a project's log are about the piece that is built. Decisions about the app are in [docs/decisions-log](../docs/decisions-log/README.md).
