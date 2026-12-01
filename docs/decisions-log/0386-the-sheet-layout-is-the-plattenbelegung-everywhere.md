# 0386. In German the sheet layout is the "Plattenbelegung", everywhere

- **Status:** Accepted, 2026-12-01
- **Code:** `i18n/de.json` (`crossCheck.output.nesting`, `impact.output.nesting`, `fileChecks.crossIntro`, `stock.oneOffTitle`, `stock.hint`, `order.note.unplaced`, `order.note.supplierCut`, `order.note.roughSheet`, `dlg.grainRequiredTitle`, `bundle.save.documentsTitle`, `nesting.noBoards`), `i18n/en.json` (`partLabel.nrTitle`, `nesting.noBoards`), `components/manufacturing/workshopOutputs.ts` (the search words the command palette finds the sheet layout by)
- **Guard:** `tests/unit/sheet-layout-name.test.mjs`

## Context

One output had three German names. Its panel, the Panels menu and the manufacturing workspace's column call it "Plattenbelegung" (`nesting.title`, [decision 0269](0269-one-title-key-per-workshop-document.md)). The cross-checks, the impact report, the order list's notes and three hints said "Plattenzuschnitt", and the dialog that saves a bundle said "Plattenaufteilung". The panel's own line for a project without sheet parts still said "Keine Bretter für Optimierung vorhanden", from the name the panel had before ("Zuschnittoptimierung"). Someone who read "Zuschnittliste und Plattenzuschnitt: 1 Unterschied" in the cross-checks found no output of that name to open. [Decision 0385](0385-the-bar-plan-is-the-stangenplan-and-a-bar-a-stange-everywhere.md) settled the bar plan's name and left this one written down as open.

The repository's owner approved the one name (2026-12-01).

## Decision

- **German:** the output is the "Plattenbelegung" in every text of the window and of a document, and in any word written in the code. A sentence that names it keeps its grammar ("in der Plattenbelegung", "Die Plattenbelegung dreht es nie").
- **English:** it is the "sheet layout". Two texts still said "nesting" and say "sheet layout" and "to lay out on sheets" now.
- **The keys and the file names stay** (`nesting.title`, `crossCheck.output.nesting`, `<project>_nesting…`).
- **The old names stay search words of the command palette,** in lower case, so someone who types "Plattenzuschnitt" still finds the output.

## Consequences

- **German documents that changed, by their words only:** the order list's print and CSV in three foot notes ("siehe Plattenbelegung", "nichts davon liegt in der Plattenbelegung", "steckt in der Plattenbelegung, die die Rohteile auslegt"); the lines of the cross-checks and of the impact report, in the window, as copied text and from `scripts/check-project.mjs` ("Zuschnittliste und Plattenbelegung, …"); and a finding about a difference between two outputs, which names them. **Both languages:** for a project without sheet parts the sheet layout's panel and the binder's sheet layout section say "Keine Bretter für die Plattenbelegung vorhanden." / "No boards to lay out on sheets."
- A test that found a text by "Plattenzuschnitt" finds it by "Plattenbelegung".
- **Not changed:** in English the cut list is "Cutting List" in its panel's title and "cut list" in sentences, and the order list "Order List" and "order list"; "Sheets are nested at their size" in a hint of the stock forms uses the verb.
