# 0202. Bars may be bought rough, and the order list names the model it was made from

- **Status:** Accepted, 2026-11-29
- **Code:** `StockForm.allowanceMm`, `StockForm.lengthAllowanceMm`, `utils/stockForms.ts` (`cleanStockForm`), `utils/barCutting.ts` (`planBars`, `rawSection`), `utils/orderList.ts` (`OrderLine.rough`, `OrderList.model`), `utils/cutListDocument.ts` (`barRawText`), `utils/orderListDocument.ts` (`orderModelLine`), `components/panels/StockFormFields.tsx`
- **Guard:** `tests/unit/stock-forms.test.mjs`, `tests/unit/order-list.test.mjs`, `tests/e2e/152-rough-bars.spec.ts`

## Context

The model holds finished sizes. Solid wood is often bought rough and planed: the bar must be thicker and wider than the part, and each piece is cut longer than its length before it is planed and trimmed. The order list ordered the finished section, and the bar plan packed the finished lengths, so the list named stock that is too thin and counted too few bars ([decision 0134](0134-each-material-says-how-it-is-bought.md) gave a material its bar length, not its allowance).

A printed order list did not say which state of the model it was made from. The release mark says draft or released ([decision 0080](0080-outputs-are-a-draft-until-released.md)); two drafts printed a week apart looked the same.

## Decision

- **An allowance per material.** A material's bar form may state a planing allowance on the section (`allowanceMm`, up to 100 mm) and an allowance in length per piece (`lengthAllowanceMm`, up to 1000 mm). They are the workshop's values for that material, stored in the project with its other stock forms.
- **The bar plan cuts rough lengths.** Each piece takes its length and the allowance on its bar, so fewer pieces fit; a piece that fits a bar only without its allowance is too long for it. The plan lists the finished lengths and says the raw section and the allowance per piece.
- **The order list orders the raw section.** A bar line's unit is the section to buy, and the line names the finished one and the allowances. The line keeps its place: it is still the bars of that finished section, as the bar plan and the cross-checks count them.
- **Only bars.** Sheets, pieces and supplier cuts are bought at their finished thickness. The cut list keeps the finished sizes; the model is not changed.
- **The model state.** The order list carries the fingerprint a release of the model as it is would keep (`utils/release.ts`), and prints it in the print and the CSV with the sentence that the list holds for that state only. It is the same number a release shows, so a list can be held against a release, the binder or the manifest.

## Consequences

- Files without the fields order and plan as before. An older build keeps them unread and orders the finished section.
- Not built: stock on hand as quantities set against the need (a part still says that it comes from stock, [decision 0135](0135-where-a-part-comes-from.md)), an allowance per part or per quality, pieces ripped from wider stock, quality groups, whether a line is ready to order.
- The cost list is unchanged: it prices face area, not bars.
