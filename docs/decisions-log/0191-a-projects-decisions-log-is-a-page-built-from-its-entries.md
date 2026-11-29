# 0191. A project's decisions log is a page built from its entries, by one builder

- **Status:** Accepted, 2026-11-29
- **Code:** `design/decisionsLog.ts` (`decisionsLogMarkdown`), `design/designModel.ts` (`withoutProvenance`), `src/shared/designFile.ts` (`DECISIONS_LOG_FILE`), `design/DesignPanel.tsx` (the export in the panel's footer), `utils/documentSet.ts` (`DOCUMENT_KINDS` `decisionsLog`, `DocumentSetContext.decisionsLog`, `DocumentSettings.decisionsLog`), `scripts/export-documents.mjs` (`designInput`)
- **Guard:** `tests/unit/design-decisions-log.test.mjs`, `tests/unit/export-documents.test.mjs`, `tests/unit/design-module-guard.test.mjs`, `tests/e2e/140-design-decisions-log.spec.ts`

## Context

A project keeps one decisions log: its entries file beside the project file ([0190](0190-the-app-and-each-project-keep-a-decisions-log-of-their-own.md)). `AGENTS.md` and `projects/README.md` promise a page `decisions-log.md` "generated from the entries", but the app could not make it: the page came from a script outside the app, with rules of its own about what a superseded entry or an AI's decision looks like. A page kept by hand beside the entries is a second place for the same fact.

## Decision

- **One builder.** `decisionsLogMarkdown` makes the page from the entries file and the model. The entries panel and `scripts/export-documents.mjs` both call it, so the window and the command write the same bytes for the same files, language and switch ([0110](0110-every-workshop-document-has-one-builder-for-window-and-script.md)). No time of the run is in the page.
- **Every entry, in the order written:** its id, kind, status and statement; who decided it and when (the record that set "decided", else "in the model"); who entered it and when, with the source, its kind and the version read; the date of the wording; how it is known; what it points at in the model, by the parts' labels and the field read, never a value; the variants considered and rejected; what it supersedes; its relations to other entries; its criterion; the competence groups; its wording, as a quote.
- **The window's marks.** What is not OK yet about an entry (unchecked, uncertain, outdated, contradictory, with the reasons) stands in the page as in the panel. A decision taken by an AI reads as uncertain there too.
- **A superseded entry stays, marked.** Its heading says "superseded – no longer valid", its statement is struck through, and its first line names what superseded it, with the reason. Nothing of it is evaluated.
- **What provenance is, is one rule.** `withoutProvenance` takes the entries and returns them without it: who (`by`), when (`at`, the entry's `date`), the source (`provenance.source`, `sourceKind`, `version`) and the wording, wherever they stand — the entry, its provenance, every record of its history, its `checked` mark, a bundle's `released` mark. Everything else stays, also the fields the build does not know. The result reads as a valid entries file, so a script can write it as one to publish.
- **The kind of agent is not provenance.** `agent` (person, AI, tool) stays everywhere: it names nobody, and without it a decision an AI took would read as a person's. A mark stays a mark: `checked` and `released` stay without who and when, empty if nothing else is in them, so an entry checked against the model does not read as never checked.
- **"Without provenance"** is that function followed by the same page, which says so in its first lines. The switch is in the entries panel and, for the command, the setting `decisionsLog.provenance` (default true).
- **Markdown, under one fixed name:** `decisions-log.md`. An entry's text is set on one line with the characters that would read as markup escaped. No HTML: the document set prints nothing from this page.
- **A document kind of its own:** `decisionsLog`, the last of the export's kinds. It is no workshop document: nothing is cut or drilled from it, so it carries no release mark and no draft word in its name, and the manifest gives it the release state `null`.
- **Only with entries that read.** Without an entries file, or with one that has problems or cannot be read, the page is not written, the manifest's notes say why, and a page written by an earlier run is removed. The panel offers the export only for a file it can use.
- **The module stays apart.** The builder lives in `design/`; the document set takes the finished page as an input, as it takes the notes per part ([0142](0142-the-design-module-writes-in-the-window-and-marks-the-outputs.md)), and imports nothing of the module.

## Consequences

- The open point of 0190, "the app cannot print a project's log as a document", is closed.
- The page reads the model for the labels and the marks, so it changes when a part is renamed or renumbered, or when a check changes; the manifest names the model's fingerprint beside it.
- The command writes into its own folder with a manifest and refuses a folder that holds other files. So `decisions-log.md` lands in the documents folder, or wherever the window's save dialog puts it, not by itself beside the project file.
- Not in the page: bundles, the full history of every status, and the criterion's result per part. They stay in the panel.
