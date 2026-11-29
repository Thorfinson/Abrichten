# 0205. A glued sheet may be planed to thickness, and its parts cut out oversize

- **Status:** Accepted, 2026-11-29
- **Code:** `StockForm.allowanceMm`, `lengthAllowanceMm` on a sheet form, `utils/stockForms.ts` (`cleanStockForm`), `utils/nesting.ts` (`NestingGroup.allowanceMm`, `trimMm`), `utils/nestingDocument.ts` (`sheetGroupNotes`), `utils/orderList.ts` (`OrderLine.rough` on a sheet line), `utils/outputCrossCheck.ts`, `components/panels/StockFormFields.tsx`
- **Guard:** `tests/unit/sheet-allowance.test.mjs`, `tests/e2e/154-glued-sheet-allowance.spec.ts`

## Context

Bar stock can be bought rough: an allowance on the section and in length per piece ([decision 0202](0202-bars-bought-rough-and-a-list-that-names-its-model.md)). Boards of solid wood are often cut from a glued sheet in the same way: the sheet is bought or glued up thicker than the finished board, each board is cut out longer and wider, planed to thickness and then trimmed to size. The app ordered the finished thickness and laid the boards out at their finished size, so the order named a sheet that is too thin, and the layout fitted more boards on a sheet than can be cut from it.

## Decision

- **The same two fields, on a sheet form.** `allowanceMm` on a sheet is the planing allowance on the thickness; `lengthAllowanceMm` on a sheet is what each part is cut out longer and wider by. They are the workshop's values for that material, entered with its stock form. No new field: a sheet form takes the fields a bar form has, read for a sheet.
- **The sheet layout lays the rough parts out.** Each part takes its finished size and the allowance in both directions, so fewer fit, and the placed sizes are the rough cuts. Every sheet of the group says so, with the raw and the finished thickness, in the panel, the exported sheet and the binder.
- **The order list orders the raw thickness.** The line's unit is the sheet to buy; the line names the finished thickness and the allowances. It keeps its place as the sheets of that finished thickness, as the layout and the cross-checks count them.
- **The model and the cut list keep finished sizes.** The cross-check of the cut list against the layout compares the finished size with the placed size less the allowance.

## Consequences

- Files without the fields on a sheet form lay out and order as before. A file an older build wrote never has them on a sheet (it dropped them); an older build that reads a newer file keeps them unread and orders the finished thickness.
- The price of a sheet stays price per m² × sheet area; a thicker sheet has no other price unless the project states one.
- Not built: an allowance per part (a filler strip scribed on site, a top trimmed after fitting), which would override the material's for that part in the layout and the bar plan; the rough size in the cut list's rows; an allowance on a supplier's cut.
