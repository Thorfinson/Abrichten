# 0378. The repair of a suggested order takes the order with fewer parts shut out, whatever it does to the fasteners out of reach

- **Status:** Accepted, 2026-11-30. Supersedes in part [0214](0214-the-suggested-order-reads-the-insertion-check-and-tipping.md) ("A change is taken only when it helps": the order that reads the insertion check was taken only when no more fasteners were out of reach).
- **Code:** `utils/assemblySteps.ts` (`orderVariants`: the repair of each order, `settled`)
- **Guard:** `tests/unit/step-order-shut-out.test.mjs`

## Context

A suggested order is chosen by a measure with a fixed order of weight: fewer parts that cannot be put in first, then fewer fasteners out of reach ([decision 0337](0337-a-suggestion-is-measured-by-the-apps-own-checks-and-names-its-steps-by-what-they-install.md)). "A part shut out means taking the piece apart again", a fastener out of reach does not.

Inside each of the orders it works out, the suggestion repairs: a part that could not be put in goes in before what closes its way ([decision 0214](0214-the-suggested-order-reads-the-insertion-check-and-tipping.md)), and one that is still shut out gives up the wishes of the reach that keep it behind what closes its way (`easeReach`, decision 0337). Each step of that repair was still tested by the sentence of 0214: fewer parts shut out, *and* no fastener more out of reach.

The two contradict. A part gives up a wish of the reach precisely so that it can go in before the joint whose screws it stands in the way of. The repaired order then has the part in and those screws out of reach: that is the trade the easing exists for. The older test refused exactly this order whenever it closed more fasteners than the order that shut the part out. Whether it did depended on what else moved in the order, so it held by chance on one plan and failed on the next.

It showed when an angle's own screws got their faces ([decision 0376](0376-an-angle-sits-in-an-inner-corner-read-from-the-parts-boxes-and-its-joint-may-state-the-side.md)): more screws have a tool path that is known, so a few more parts wait for a joint. On a frame with shelves between rails, the order that shuts no shelf out was worked out and thrown away: the rule needed only one fastener more to refuse it. The suggestion then closed the frame before the shelves were in — although the order it had suggested before was still valid, and better by the measure on both counts.

Invented, in the test: a cabinet whose top is fixed to one side with two angles inside, and a partition that stands in the path of the tool that drives their screws. Once the top is on, the partition cannot be put in. The suggestion left the partition shut out; with the top's screws driven from outside it did not.

## Decision

- **A step of the repair is taken when fewer parts are left that cannot be put in.** The fasteners it puts out of reach do not hold it back.
- **Nothing is hidden by that.** Those fasteners count in the order's measure, with the weight they have there, and the reach check says each at its step.
- **Nothing else changes:** which wishes of the reach an order keeps, which of them a part gives up, the two orders that are worked out and the choice between them (`betterVariant`).

## Consequences

- A suggested order shuts a part out only where the repair finds no order that has it in, no longer because the order that has it in closes a fastener more.
- Where a part was shut out before, the suggestion can now come with more fasteners out of reach; both numbers are in what the suggestion says of itself.
- The orders of the invented models of the tests are as they were (their fingerprints in `tests/unit/check-results-pinned.test.mjs` hold): on them no step of the repair had been refused for a fastener.
- Still not built, and written down: the repair looks one part ahead and does not search ([E51](../known-defects.md)); and the reach check counts a part that only grazes the assumed tool's path, so more parts wait for a joint than a person at the bench would make wait ([E52](../known-defects.md)).
