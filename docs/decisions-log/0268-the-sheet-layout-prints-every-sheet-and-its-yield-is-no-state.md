# 0268. The sheet layout prints every sheet at once, and its yield is a figure, not a state

- **Status:** Accepted, 2026-11-29. Superseded in part by [0333](0333-the-sheets-label-is-the-parts-number-the-waste-is-the-one-measure-and-the-shop-drawing-is-read-on-the-screen-one-sheet-at-a-time.md): the waste is the one measure; the yield is no longer said beside it.
- **Code:** `utils/documentSet.ts` (`nestingPrintHtml`, `nestingPrintFileName`, the set's nesting document), `utils/nestingDocument.ts` (`nestingSheetSvg` with `withMark`, `percentText`), `components/panels/NestingPanel.tsx`
- **Guard:** `tests/unit/nesting-print.test.mjs`, `tests/unit/state-colors.test.mjs` (the panel off the exception list), `tests/e2e/208-sheet-layout.spec.ts`, `tests/e2e/100-documents-headless.spec.ts`

## Context

The sheet layout's main action, "SVG exportieren", wrote only the sheet on screen — one of fourteen in the published example — and the panel could not print, though every other workshop output can. The yield of each material (5 to 43 %, normal for a one-off piece with one sheet per material) and the waste stood in the critical red, the colour of "does not hold"; "18.4 %" had a decimal point in the German window. The draft mark stood twice on the screen: in the dialog's bar and in bold red under the sheet, which is part of the exported SVG.

## Decision

- **Every sheet in one print** is the primary action ("Alle Platten drucken" / "Print all sheets"): the sheet layout as the binder prints it alone, every sheet of every group with the sheet size it was laid out on and the release mark (`nestingPrintHtml`, one builder for the panel and the set). A script's set holds it as the nesting document beside the file per sheet.
- **The one-sheet export says what it writes:** "Diese Platte als SVG" / "This sheet as SVG", with a tooltip that it is only the sheet shown.
- **The yield and the waste are figures, not states:** neutral text and a grey bar, in the reader's numbers ("18,4 %"). A state colour stays where there is a state: a material that is not known (unknown), parts that fit on no sheet (critical).
- **The draft mark stands once on the screen,** in the dialog's bar; the sheet shown has none of its own. The file and the print keep it on every sheet.

## Consequences

- A low yield no longer looks like a fault. Whether a cheaper sheet format would save a whole sheet is not computed; that would be a warning of its own, not a colour on the yield.
- The set's manifest lists one more nesting document, an HTML print, besides the SVG sheets.
