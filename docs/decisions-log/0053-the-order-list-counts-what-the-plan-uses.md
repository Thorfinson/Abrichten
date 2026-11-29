# 0053. The order list counts what the plan uses, groups by article number, and a missing price stays missing

- **Status:** Accepted, 2026-11-28
- **Code:** `utils/orderList.ts` (`orderList`, `orderLineCells`, `orderCsvRows`, `orderPrintParts`), shown in `components/panels/OrderListPanel.tsx`
- **Guard:** `tests/unit/order-list.test.mjs`, `tests/e2e/73-order-list.spec.ts`

## Context

Hardware reached the cost list as count × price (`utils/usage.ts`). Nothing listed what to buy by article number, with the accessories bought with an item, next to the sheets and bars that the sheet layout and the cut list plan. Spec [04](../specs/04-drawer-runners.md) asks for "an order list: items grouped by article number, with accessories and quantities"; the task added sheet material and bar stock, with unit, quantity and price where known.

## Decision

- **What counts.** The assemblies that count (the tick, [decision 0004](0004-tick-counts-eye-hides.md)), as in every list.
- **Grouped by article number.** Items and accessories with the same article number are one line, whatever their names; the others are named in the line. Without one, an item is its own line, and an accessory one line per item it belongs to.
- **Accessories per piece.** An accessory's quantity is per piece of its item; the order list multiplies by the item's count and rounds a share up to whole pieces, and says so.
- **Quantities from the plans.** Sheets are the sheets of the sheet layout (`utils/nesting.ts` `nestBoards`) at the sheet size typed in the panel; bars are the bars of the bar plan (`utils/barCutting.ts` `planBars`) at the bar length typed. Parts that fit on no sheet, or are longer than a bar, are not counted, and the list says so. Fasteners are summed as in the cut list; parts that are not sawn are listed as items.
- **Prices.** A hardware item's unit price; an accessory's price when it has one; a sheet's price as price per m² × the sheet's area, with a guide price marked. Bars, fasteners and items have no price in the app. A price the app does not have reads "no price", is never 0, and the total of the lines with a price says it is too low. Different prices under one article number give the line no price.
- **One table.** Screen, print and CSV take their cells from `orderLineCells`, as the cost list does ([W25](../known-defects.md)).

## Consequences

- The sheet size and the bar length are panel fields, as in the sheet layout and the cut list. They are not stored in the project. The backlog item "Order list with raw and finished sizes" (stock per material, stock on hand, waves, order readiness) stays open.
- Edge banding, glue and finishes are not in the list, and the list says so.
- Waste is in the whole sheets and bars. The list does not split a sheet between projects.
