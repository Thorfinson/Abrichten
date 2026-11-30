# 0269. One title key per workshop document, shared by the hub, the dialog and the binder; the binder's dialog as every output's

- **Status:** Accepted, 2026-11-29. Superseded in part by [0385](0385-the-bar-plan-is-the-stangenplan-and-a-bar-a-stange-everywhere.md): the bar plan's title is "Stangenplan".
- **Code:** `utils/binder.ts` (`BINDER_SECTION_TITLE`), `utils/binderDrawings.ts` (`shopDrawingsHtml`), `components/panels/BinderPanel.tsx`, the title keys `cutting.title`, `nesting.title`, `cutting.barPlan`, `boring.title`, `shopDrawings.title`, `planSet.title`, `order.title`, `binder.title` in `i18n/de.json` and `i18n/en.json`
- **Guard:** `tests/unit/binder.test.mjs`, `tests/unit/part-sheet.test.mjs`, `tests/e2e/209-binder-chrome.spec.ts`

## Context

One document had up to four names. The drilling list was "32mm-Raster" in its dialog, "Bohrbild (32mm)" in the panel hub and "Bohrliste" in the binder, though it lists every hole of the piece, most of them screw holes; the shop drawings were "Werkstattzeichnung", "Bauteilzeichnungen" in their own preview and "Teilzeichnungen" in the binder; the bar plan "Stabplan" and "Zuschnitt Stangenware". The words were kept in several places: the hub's own strings, the dialog's title key, the binder's section keys. The binder was also the only output dialog without the release mark and the way to the release gate in its bar, and its "nur dieser" and "Alle" did not look like buttons.

## Decision

- **One title key per document,** its dialog's title: Zuschnittliste (`cutting.title`), Plattenbelegung (`nesting.title`), Stabplan (`cutting.barPlan`), Bohrliste / Drilling list (`boring.title`), Werkstattzeichnungen / Shop drawings (`shopDrawings.title`), Plansatz (`planSet.title`), Bestellliste (`order.title`), Werkstattmappe (`binder.title`). The binder's sections take these keys (`BINDER_SECTION_TITLE`) for their heads and its contents; its cover, assembly instruction and labels are sections of the binder only and keep its keys. The shop drawings' document heads its drawings and its cutting list with the same keys. The panel hub is to read the same keys (another branch's file).
- **The binder's dialog is an output dialog like the others:** the release mark in its bar, with "Zur Freigabe …" (`ReleaseMark`), read once for the bar and the pages; "nur dieser", "Alle" and "Keine" are buttons.

## Consequences

- Renaming a document is one value in each language. A test that found a dialog by its old title ("32mm") finds it by the one name now.
- The old keys `binder.section.cutList`, `.nesting`, `.bars`, `.drawings`, `.drillings`, `.planSet` are no longer read; they are left in the files for another branch to remove with the hub's own strings.
