# 04 — Drawer runners as real hardware

Source: `esany/Abrichten#4` · Depends on: nothing

## User story

As someone building drawers with concealed under-mount runners (for example a runner with push-to-open and a synchronisation rod), I want the runner to be a hardware item with its real data, to change the drawer box size and to travel with the project into the assembly and the order, so that the model matches what is bought and built.

## Today (checked against the code in this repository)

- **Fixed categories.** Hardware categories are fixed: `hinges | slides | shelfPins | handles | camLocks` (`src/renderer/src/data/hardware.ts:3`). The built-in slides are four items from three product lines.
- **A project's own item** has name, category, price, manufacturer, drilling diameter and the gap it bridges (`src/renderer/src/types/furniture.ts:173`, `bridgesMm` at `:182`). There is no article number, nominal length, load capacity or accessory list; the rest ends up in the name or a note.
- **Load capacity is shown, not used.** Catalogue items carry one (`data/hardware.ts:22`; e.g. shelf pins at `:130`, `:140`). The hardware panel shows it (`components/panels/HardwarePanel.tsx:48`), and nothing compares a load with it.
- **The category of a project's own item is not checked on load.** Any text passes (`src/renderer/src/utils/validateProject.ts:244`), and fields the app does not know are kept on the item (`:240`). So files exist with categories outside the type, and code that switches on the category does not expect them.
- **The drawer box is fixed.** Walls 16 mm, bottom 16 mm set between the walls (`src/renderer/src/utils/geometry.ts:340`, `drawerBoxParts` at `:360`). No deduction for the runner, no nominal length, no raised bottom.
- **`bridgesMm` matters only for the structural check.** `detectCollisions` (`src/renderer/src/utils/collision.ts:288`) checks the closed state only.
- **Any hardware on either board bridges a gap of its width**, in no direction and bound to no joint (`services/static-sim.ts:1515-1527`, `data/hardware.ts:240-247`). The outside review of the contact reports (R05 in [known-defects](../known-defects.md#one-report-per-contact-open-review-points)) found that a side runner then also bridges a vertical gap of the same width.
- **Runners are not supports.** A board with slides, or with the drawer role, counts as moving: it is advised its runner and never a screw (`services/static-sim.ts:1246-1259, 1303-1306`). A runner is still no support. A drawer box carried only by its runners is "kind unknown" in the statics ([decision 0014](../decisions/0014-one-report-per-contact.md); `static-sim.ts:1351-1356`).
- **No hardware in the assembly or the order.** Hardware reaches the cost list as count × price (`src/renderer/src/utils/usage.ts:38`). It does not appear in the assembly steps (`utils/assemblySteps.ts` has no hardware), and there is no order list with article numbers.

## What to build

1. Hardware items gain optional fields: article number, nominal length, load capacity, accessories (each with article number, quantity and price).
2. A runner can define box rules: width deduction per side, nominal length, bottom raised by x mm, required side thickness. The drawer generator and calculator take them from the chosen runner and report a box that does not fit.
3. A pulled-out check: move the drawer by its travel and report what it hits.
4. The assembly step that fits a drawer lists its hardware.
5. An order list: items grouped by article number, with accessories and quantities.
6. A defined behaviour for a category the app does not know: keep it, show it as "other", and report it on load.

## Acceptance criteria

- A hardware item can carry article number, nominal length, load capacity and accessories; existing items and files still load.
- A runner can define the box rules. The drawer box takes them from the runner and reports a box that does not fit.
- A pulled-out check moves the drawer to its travel and reports parts it hits; at 0 travel the result equals today's.
- The assembly step that fits a drawer lists its hardware; an order list groups items with article number, accessories and quantity.
- Unit tests: one drawer box with and without a runner (different sizes), one collision only when pulled out, one order line with accessories.

## Further requirements from the fork review

Source: fork review. Not yet acceptance criteria.

- **The bridged gap belongs to one runner pair.** It has a mounting side, a direction and load data, instead of any hardware on either board explaining a gap of the right width (review point R05 in [known defects](../known-defects.md#one-report-per-contact-open-review-points)). With that binding, the question below of whether a runner counts as a support needs no general answer.
- **Two checks, not one.** Pulling a drawer out in use and putting it in during assembly meet different obstacles.
- **Load capacity is compared** with the load the statics puts on the fitting: runners, and shelf pins too ([S6](../known-defects.md)).
- **Removable parts use the same check.** A panel on a push-on fitting needs the fitting's gap in the model and a free removal path, as a drawer needs its travel. See the backlog item "Insertion and removal paths".
- **A box that must come out completely**, for cleaning say, lists the couplings it needs as accessories.

## Open questions

- Whether the box rules belong to the hardware item or to a separate "drawer system" record that several runner lengths share.
- Direction of travel: derived from the drawer front, or stated on the runner's joint?
- Whether the built-in catalogue should carry real article numbers, which go out of date, or only the project's own items do.
- Should a runner count as a support in the statics? In the fork this was raised as a general question, and it is not decided. A review answered that no general answer is needed if the bridge is bound to one runner pair with its direction and load data (first point above).
