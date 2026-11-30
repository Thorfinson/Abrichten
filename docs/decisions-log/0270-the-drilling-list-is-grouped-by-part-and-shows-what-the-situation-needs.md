# 0270. The drilling list is grouped by part, prints, and folds the row settings no shelf pin needs

- **Status:** Accepted, 2026-11-29. Superseded in part by [0332](0332-the-drilling-list-has-three-levels-parts-like-holes-coordinates.md): on the screen a part's holes are groups of like holes that unfold to their coordinates, its diagram stands beside them, what is not drilled stands with it, and the row settings are one quiet line while no rows are to be expected.
- **Code:** `components/panels/BoringPanel.tsx` (`RowSettings`, the part filter, the groups), `utils/drillingDocument.ts` (`drillingGroups`, `drillingListPrintHtml`, `drillingListPrintFileName`, `diagramScale` with `DIAGRAM_WIDTH_PX`), `utils/documentSet.ts` (the drilling list's print in the set)
- **Guard:** `tests/unit/drilling-list-print.test.mjs`, `tests/e2e/210-drilling-list.spec.ts`, `tests/e2e/60-drillings.spec.ts`, `tests/e2e/100-documents-headless.spec.ts`

## Context

In the published example the drilling list opened with the six fields and the select of a 32 mm shelf-pin row that the project does not use, then a strip of diagrams 280 px high with 180 px empty (one long rail at the scale of the tallest part), so 3 of its 1092 holes were visible. The table was flat: every row repeated the part's assembly path and name, two columns were headed "Nr.", the main button wrote a CSV without saying so, and the list could not be printed although every other workshop list can. It was titled "32mm-Raster" (decision 0269 gives it one name, "Bohrliste").

## Decision

- **Show what the situation needs:** the 32 mm row settings stand open while rows are drilled, asked for in every side panel, or a field is empty; with no shelf-pin rows planned they are one line (the mode, "Auto aus Beschlägen" on or off) with "ändern". What the person opens stays open while the panel is.
- **Grouped by part:** the holes of each drilled part stand under a head row with its label, name, assembly and number of holes; the rows keep the label and drop the repeated assembly and name. The hole's own number is the column "Loch" / "Hole no.", beside the part's "Nr.".
- **A part filter** shows one part's diagram and holes; "Alle Teile" shows them all.
- **Diagrams fit:** their one scale keeps the tallest at most 120 px high and the widest at most 360 px wide, so a long rail does not stretch the strip; sizes still compare.
- **It prints,** grouped as on the screen, with what is not drilled and the guide to the sources and the release mark (`drillingListPrintHtml`); that is the primary action, and the set of a script holds the print beside the CSV. The CSV button says CSV ("Als CSV exportieren").

## Consequences

- The table's cells moved: a test that read the part's name from a row reads it from its group (`tbody[data-part-name]`) now, the diameter by its column (`data-col="diameter"`).
- The CSV keeps its columns (the hole column is named "Loch" there too); the diagram files are drawn at the bounded scale.
