# 0134. Each material says how it is bought; only sheet material is nested

- **Status:** Accepted, 2026-11-29. Superseded in part by [0394](0394-what-is-not-on-sheets-is-one-folded-line-per-reason-in-the-sheet-layout-and-a-count-per-reason-on-paper.md): how the sheet layout says what is left off the sheets (a folded line per reason on the screen, a count per reason with where the parts stand on paper).
- **Code:** `utils/stockForms.ts` (`partSupply`, `stockFormsOf`, `cleanMaterialStock`), `data/materials.ts` (`DEFAULT_STOCK`), `utils/nesting.ts` (`nestBoards`), `utils/barCutting.ts` (`planBars`), `utils/orderList.ts`, `components/panels/StockFormFields.tsx`
- **Guard:** `tests/unit/stock-forms.test.mjs`, `tests/e2e/113-stock-forms.spec.ts`

## Context

The sheet layout and the order list used one sheet size, typed in the panel, for every material, and laid out everything that is sawn as sheets: a granite top became part of a 2800 × 2070 granite sheet, aluminium profiles a sheet of aluminium, shims and cork tiles sheets of their own. The bar plan used one bar length for all. None of it was what is bought.

## Decision

- **Stock forms per material, in the project.** Each material — catalogue and project materials alike — may state how it is bought (`Project.materialStock`, by material id): sheets of a size (length along the grain × width), bars of a length, by the piece, by the m², or cut by the supplier (with the supplier's name). A size left out takes the panel's.
- **By category otherwise.** Without stated forms a material is bought as its category says: solid wood as bars for battens and as sheets for the rest, panels as sheets — exactly as before — and stone, glass and metal cut by the supplier to the finished size. Laying a stone top out as a sheet was never right, so this default changes the sheet layout of older files; nothing in them changes.
- **One rule.** `partSupply` tells for each part how it is supplied; the sheet layout nests only sheet material (on the material's own size, its length along the grain), the bar plan plans only bar material (on its own length), and the order list lists sheets, bars, pieces (counted per finished size), m² (summed, priced per m² where a price is known) and a cut order per supplier with the finished sizes. What is left off the sheets is named with why.
- **In the release.** The stock forms belong to the materials' hash of a release, only where any are set, so a sheet size changed after the release voids it, and an older release still holds.

## Consequences

- An older build keeps the field unread and nests every material as before.
- The panel's sheet size and bar length stay the size for materials that state none.
- Not modelled: several sheet sizes of one material chosen by the layout, stock on hand set against the need, offcuts.
