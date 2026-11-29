# 0155. Consumables are estimated from the model, each with what it rests on, the guide values said as such

- **Status:** Accepted, 2026-11-29
- **Code:** `utils/consumables.ts` (`consumables`, `consumableQty`, `boxesOf`, `CONSUMABLE_GUIDE`, `cleanConsumables`), read by `utils/orderList.ts`, worded by `utils/orderListDocument.ts`; `Project.consumables`, the store's `setConsumables`; `components/modelling/ConsumableFields.tsx`
- **Guard:** `tests/unit/grades-consumables.test.mjs`, `tests/e2e/123-consumables-compensation-variants.spec.ts`

## Context

The order list ([decision 0053](0053-the-order-list-counts-what-the-plan-uses.md)) counted hardware, sheets, bars and fasteners, but no glue, oil, sealant or silicone, and screws only by the piece.

## Decision

- **From the model.** Glue for the contact area of every glued joint that counts (glued, dowels, biscuits, dovetails, laps); a finish (oil, wax, lacquer, paint, sealer) for both faces and the edges of every sawn part with it, its own or its role's, times its coats; edge sealant for the cut edges of a part whose faces come finished and whose edges are sealed; silicone for a bead along every elastic bed joint, in cartridges of 310 ml; screws and nails by the box.
- **Guide values, said.** The rates are guide values — glue 0.15 kg/m², a finish 0.05 l/m² and two coats, a bead 20 ml/m, 200 pieces a box — unless the project states its own (`Project.consumables`); every line says what it rests on and whether a guide value was taken. A joint whose area cannot be told (a part turned at an angle, parts that do not touch) is counted as not estimated.
- **In the order list,** in a group of their own, rounded up (0.1 kg, 0.1 l, whole cartridges), without a price, with a note that they are estimates; the fastener lines keep their pieces and name the boxes.
- The rates are like the panels' settings: they do not void a release.

## Consequences

- Waste, a second glued face, a primer and a bead along a wall are not in the model and not in the estimate.
