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
- **Runners are not supports.** A board with slides, or with the drawer role, counts as moving: it is advised its runner and never a screw (`services/static-sim.ts:1246-1259, 1303-1306`). A runner is still no support. A drawer box carried only by its runners is "kind unknown" in the statics ([decision 0014](../decisions-log/0014-one-report-per-contact.md); `static-sim.ts:1351-1356`).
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
- **The travel follows the front, not the way the part was drawn** (from a piece planned with the app, not from the review; [S50](../known-defects.md)). A drawer on the other leg of an L-shaped run is drawn unturned, with its front toward +x: the part that carries the runner then has its depth across the travel. The structural check and the pulled-out check both take the travel along that part's depth ([decision 0051](../decisions-log/0051-travel-direction-comes-from-the-drawer.md)), so the check finds "no side" and the drawer is without support. Wanted: the travel from where the part's or its assembly's front faces (`Board.front`, `Assembly.front`, [decision 0131](../decisions-log/0131-the-part-front-names-its-edges.md)); only without a front, the part's depth, as today. *Built: [decision 0302](../decisions-log/0302-a-drawer-pulls-out-toward-its-front.md), `utils/pullOut.ts`.*

## Open questions

- Whether the box rules belong to the hardware item or to a separate "drawer system" record that several runner lengths share. *Decided: on the item ([0050](../decisions-log/0050-runner-data-lives-on-the-hardware-item.md)).*
- Direction of travel: derived from the drawer front, or stated on the runner's joint? *Decided: derived from the part that carries the runner ([0051](../decisions-log/0051-travel-direction-comes-from-the-drawer.md)).*
- Whether the built-in catalogue should carry real article numbers, which go out of date, or only the project's own items do. *Decided: only the project's own items ([0050](../decisions-log/0050-runner-data-lives-on-the-hardware-item.md)).*
- Should a runner count as a support in the statics? In the fork this was raised as a general question, and it is not decided. A review answered that no general answer is needed if the bridge is bound to one runner pair with its direction and load data (first point above). *Decided for now: no ([0052](../decisions-log/0052-a-runner-is-no-support.md)); then yes, as a runner pair bound to its sides, its gap and its capacity ([0121](../decisions-log/0121-a-runner-pair-carries-its-drawer.md)).*

## Built

What this repository now does, per point. Paths are under `src/renderer/src/`.

| Point | State | Where | Test |
|---|---|---|---|
| 1. Article number, nominal length, load capacity, accessories | built: optional fields of a project item (`articleNo`, `nominalLengthMm`, `loadCapacityKg`, `accessories` with name, article number, quantity per piece and price), cleaned on loading and in the store by one rule, reported when dropped; old items and files load as before. The built-in runners give their nominal length and no article numbers ([0050](../decisions-log/0050-runner-data-lives-on-the-hardware-item.md)). Edited in the hardware catalogue (Custom › Details); a catalogue runner can be copied as the project's own (in the catalogue and in the drawer calculator). | `types/furniture.ts`, `utils/validateProject.ts` `cleanHardwareData`, `components/panels/HardwareFields.tsx`, `HardwarePanel.tsx` | `tests/unit/hardware-data.test.mjs`, `tests/e2e/70-runner-hardware.spec.ts` |
| 2. Box rules from the runner | built: deduction per side, length deduction (from the nominal length), height deduction, bottom raise, side thickness, push-to-open gap (`drawerBox`). The drawer calculator plans the box from the chosen runner and reports what does not fit (too narrow, too short, too low, too high, too long for the clear depth with the push gap) and every rule the runner does not give; nothing is filled in. The generated box has the role drawer box and the runner once (one set) on its bottom. The calculator's own table (12.5 mm per side for every "Blum TANDEM / Legrabox" box) is gone. | `utils/drawerBox.ts` `planDrawerBox`, `components/panels/DrawerCalcPanel.tsx` | `tests/unit/drawer-box.test.mjs`, `tests/e2e/30-calculators-act.spec.ts` |
| 3. Pulled-out check | built: the selected drawer moves along its travel (the runner's nominal length, or typed) and the panel names every part it meets, with the travel at which it does; at 0 travel the result is today's collisions. Pushed in by the push-to-open gap too. Direction from the part with the runner ([0051](../decisions-log/0051-travel-direction-comes-from-the-drawer.md)). | `utils/drawerTravel.ts`, `components/panels/DrawerTravelCheck.tsx` | `tests/unit/drawer-travel.test.mjs`, `tests/e2e/71-drawer-travel.spec.ts` |
| 4. Hardware in the assembly step | built: each step lists the hardware on the parts it installs, with article number and accessories, in the step panel and the printed instruction (per step and for the whole plan) | `utils/assemblySteps.ts` `hardwareLines`, `components/panels/AssemblyModePanel.tsx`, `utils/assemblyInstructions.ts` | `tests/unit/assembly-hardware.test.mjs`, `tests/e2e/72-assembly-hardware.spec.ts` |
| 5. Order list | built: hardware grouped by article number with its accessories (a share rounded up), the sheets of the sheet layout and the bars of the bar plan, fasteners and parts bought ready, each with unit, quantity and price where known, "no price" otherwise; panel with print and CSV, in the panels menu and the command palette ([0053](../decisions-log/0053-the-order-list-counts-what-the-plan-uses.md)) | `utils/orderList.ts`, `components/panels/OrderListPanel.tsx` | `tests/unit/order-list.test.mjs`, `tests/e2e/73-order-list.spec.ts` |
| 6. A category the app does not know | partly: kept as it is and shown as "Sonstige (…)" in the catalogue (`data/hardware.ts` `isKnownCategory`); the load report does not name it yet, because it reports changes and unknown fields, and a kept value is neither | `components/panels/HardwarePanel.tsx` | `tests/e2e/70-runner-hardware.spec.ts` |

Acceptance criteria: all five have their tests (the unit tests named above: a box with and without a runner, a collision only when pulled out, an order line with accessories).

Further requirements:
- **The bridged gap belongs to one runner pair:** built. The statics binds the drawer box (the part with the runner and its box parts) to the parts standing beside it across its travel, on both sides, within the gap the runner bridges, and the box rests on the runner there; a runner without a part on each side, or turned off the level, carries nothing and says so ([0121](../decisions-log/0121-a-runner-pair-carries-its-drawer.md), `services/static-sim.ts` `bindRunners`, `tests/unit/sim-runners.test.mjs`). A runner is still not counted for a drawer pulled out.
- **Two checks:** built. In use (every part, pushed in to pulled out) and when put in during assembly (only what is installed up to the drawer's step, only its parts installed by then) ([0051](../decisions-log/0051-travel-direction-comes-from-the-drawer.md)).
- **Load capacity is compared:** built for runners: what reaches a runner pair is compared with the quantity on the part times the item's load capacity; over it the part with the runner is critical, without a capacity it is unsure ([0121](../decisions-log/0121-a-runner-pair-carries-its-drawer.md)). Shelf pins of the catalogue are compared as before; the project's own shelf pins are not.
- **Removable parts use the same check:** not built. `utils/drawerTravel.ts` moves any selected parts along a level axis, but a push-on fitting has no gap or removal path in the model.
- **A box that must come out completely** lists its couplings: possible as accessories of its runner (quantity per piece); nothing checks that a box meant to come out has them.

Not checked by the pulled-out check: handles and hardware as bodies, lifting the box off its runners, parts turned at an angle (no direction, said so), a runner whose travel is shorter than its nominal length (checked further, which reports more, never less).
