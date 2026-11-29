# 0204. An order line says whether it is ready to order, and a one-off material says so

- **Status:** Accepted, 2026-11-29
- **Code:** `utils/orderList.ts` (`lineState`, `OrderState`, `OrderLine.partIds`, `oneOff`), `utils/orderListDocument.ts` (`orderText` `state`), `StockForm.oneOff`, `utils/stockForms.ts` (`partSupply`, `cleanStockForm`), `utils/nesting.ts` (`NestingGroup.oneOff`), `utils/barCutting.ts` (`BarGroup.oneOff`), `components/panels/OrderListPanel.tsx`, `components/panels/StockFormFields.tsx`
- **Guard:** `tests/unit/order-line-state.test.mjs`, `tests/e2e/153-order-stock-and-state.spec.ts`

## Context

The order list said as a whole that it is a draft ([decision 0080](0080-outputs-are-a-draft-until-released.md)), and the parts made after a site survey stood in a group of their own ([decision 0135](0135-where-a-part-comes-from.md)). No line said whether it can be ordered as it stands. A line may still wait for something the app knows of: a survey, a part that fits on no sheet and is in no count, a deleted hardware item, a requirement on one of its parts that nobody has checked. A material that cannot be bought again looked like any other, though one wrong cut ends the project.

## Decision

- **Every line has a state,** in a column of its own on the screen, in the print and in the CSV:
  - *ready to order* when the list knows of nothing open on it;
  - *open,* with what it waits for: the site survey, parts in no count, an item not known, stock on hand that is short ([decision 0203](0203-stock-on-hand-is-a-quantity-set-against-the-need.md)), or what the design module says about one of its parts (an entry not OK yet, a requirement not met), in the module's own words;
  - *estimate* for a consumable ([decision 0155](0155-consumables-are-estimated-from-the-model-said-as-guide-values.md));
  - *unknown* when the entries file cannot be read: the list cannot tell, and does not say ready.
- **A line knows its parts.** Sheets and bars by the parts laid out on them, hardware by the parts that carry it, fasteners by the two parts of each joint, the rest by the part itself. An entry on a part opens every line that part is in.
- **The design module stays apart.** The list reads what the module says as `utils/partNotes`, the type the cut list and the drawings read, handed in by the panel and the export command. Without the module nothing waits for an entry.
- **Ready is not a check of the design.** A note under the list says what the state looked at, and that collisions, statics and assembly are in the list of findings and the list is a draft until released. The state never changes a quantity.
- **One-off.** A stock form may say that the material cannot be bought again (`StockForm.oneOff`). Its order line says so, and so does every place where it is cut: each sheet of the layout and the bar group in the bar plan. A note says to order and cut it only when its line is ready.

## Consequences

- The CSV and the print have one column more. Files without `oneOff` behave as before; an older build keeps the field unread.
- A change of `oneOff` changes the stock forms, so it voids a release like any other change of them.
- Not built: the findings of the checks (collisions, statics, putting in) per line; a part that follows a room value (no part does yet, [spec 07](../specs/07-room-reference.md)); the same state on the lines of the cut list, which carry the design module's check list but no state of their own. Lead times and order waves are not planned: they are about running a project ([intent](../intent.md)).
