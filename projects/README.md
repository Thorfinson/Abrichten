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

The decisions in a project's log are about the piece that is built. Decisions about the app are in [docs/decisions-log](../docs/decisions-log/README.md).
