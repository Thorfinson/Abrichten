# 0135. A part says where it comes from, and the order list groups by it

- **Status:** Accepted, 2026-11-29
- **Code:** `types/furniture.ts` (`Board.origin`, `PART_ORIGINS`), `utils/stockForms.ts` (`partSupply`), `utils/cuttingDims.ts` (`isSawn`), `utils/orderList.ts` (`orderSections`, `groupBy`), `components/overlays/PartOriginField.tsx`, `components/panels/OrderListPanel.tsx`
- **Guard:** `tests/unit/stock-forms.test.mjs`, `tests/e2e/113-stock-forms.spec.ts`

## Context

The backlog's "Where a part comes from": a part made from stock on hand, from a bought sheet, cut by the supplier, made to measure after a site survey, or bought ready needs different handling in the order list and the workshop, and the only way to keep an appliance out of the sheets was its role ([W5](../known-defects.md)).

## Decision

- **One field per part** (`Board.origin`): `stock`, `purchase`, `supplier`, `survey`, `ready`. Missing: made from bought material by its material's stock form, as before.
- **What follows.** Stock on hand is laid out and planned in groups of its own, listed in the order list as "from stock" and not counted in the total. A part cut by the supplier goes into the supplier's cut order with its finished size, not onto sheets. A survey part is listed with its planned size, apart, and not nested: its size is not ready to order. A part bought ready is not sawn (`isSawn`), like the role "bought": out of the cut list, the sheet layout, the DXF and the drawings, an item in the lists.
- **Grouped by it.** The order list can stand its lines under where they come from instead of what they are (`groupBy: 'origin'`); hardware and fasteners are bought ready.
- **In the release** with the part's material, only where set.

## Consequences

- Older files order and nest exactly as before; an older build keeps the field unread.
- Not modelled: stock on hand as quantities set against the need, order waves, a survey's measured sizes replacing the planned ones.
