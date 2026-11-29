# 0203. Stock on hand is a quantity, set against what the plan needs

- **Status:** Accepted, 2026-11-29
- **Code:** `Project.stockOnHand` (`StockOnHand`), `utils/stockForms.ts` (`cleanStockOnHand`, `stockKey`), `utils/orderList.ts` (`OrderLine.need`, `onHand`, `short`, `stockId`), store `setStockOnHand`, `components/panels/StockOnHandFields.tsx`
- **Guard:** `tests/unit/stock-on-hand.test.mjs`, `tests/e2e/153-order-stock-and-state.spec.ts`

## Context

A part can say that it is made from stock on hand ([decision 0135](0135-where-a-part-comes-from.md)): the sheet layout lays such parts out apart, and the order list does not order them. That fits an offcut that one part is cut from. It does not fit two whole sheets lying in the workshop while the plan takes five: nobody wants to pick the parts that go on those two sheets, and the list ordered all five.

## Decision

- **A quantity per kind of stock.** The project states what is on hand as whole sheets, whole bars or m² of a material at a thickness (bars: at their finished section): `Project.stockOnHand`. A quantity is named as the order list names its line (`stockKey`), so the two cannot drift apart.
- **Set against the need.** The parts marked as from stock on hand take from the quantity first. What is left is set against the bought line of the same material: the line keeps what the plan takes as its need, says what is on hand, and orders the rest. A line that is covered orders 0 and stays in the list.
- **Short is said, not ordered.** When the parts marked as from stock take more than is on hand, the stock line says how much is missing, and a note says that it is in no order. The app does not order it by itself: whether to buy more or to change where the parts come from is the builder's choice.
- **Whole sheets and bars.** Half a sheet is an offcut; the part cut from it says where it comes from. m² may be any amount.
- **A fact about the workshop, not about the design.** No cut changes with it, so it is not in the fingerprint of a release and not in the model state an order list names ([decision 0202](0202-bars-bought-rough-and-a-list-that-names-its-model.md)); the list prints the quantity on its line. It is changed in the design workspace, as the other settings of the order list are.

## Consequences

- Files without the field order as before. An older build keeps the field unread and orders the whole need.
- The cross-check of the outputs compares the sheets and bars of the layouts with a line's need, not with what is left to order.
- Not built: hardware and fasteners on hand; a quantity per sheet size (a material has one sheet size in a project); which sheet a part is cut from.
