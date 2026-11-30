# 0337. A suggestion is measured by the app's own checks and names its steps by what they install

- **Status:** Accepted, 2026-11-30. Supersedes in part [0210](0210-the-suggested-order-reads-the-reach-of-the-tool.md) ("a group that comes in parts counts its steps") and [0214](0214-the-suggested-order-reads-the-insertion-check-and-tipping.md) ("a change is taken only when it helps", the choice by tipping). Superseded in part by [0339](0339-a-part-is-never-installed-after-a-part-that-rests-on-it.md): the measure has one count more, the parts installed after a part that rests on them, which ranks with the parts that cannot be put in; a step that lays a part on a part that is not there does not read "stands on its own"; a size in a name is one word.
- **Code:** `utils/assemblySteps.ts` (`measureOf`, `PlanMeasure`, `standingNeeds`, `suggestVariants`, `suggestChosen`, `betterVariant`, `easeReach`, `plainRoleOrder`, `stepTitleWith`, `stepsOfOrder`, `SuggestedDraft.which`), `utils/planMeasure.ts` (`measurePlan`), `utils/buildStates.ts` (`buildState` reads `standingNeeds`), `services/checkJobs.ts` (the suggest job gives the chosen order with its numbers), the words `montage.titleWhich`, `montage.titleWhichIn`
- **Guard:** `tests/unit/step-order-measure.test.mjs`, `tests/unit/step-order.test.mjs`, `tests/unit/step-order-names.test.mjs`, `tests/e2e/276-suggested-order.spec.ts`

## Context

The suggestion read the reach of the tool, the insertion check and tipping, and took a change "only when it helps", one criterion at a time ([decision 0214](0214-the-suggested-order-reads-the-insertion-check-and-tipping.md)). It never looked at what its own steps would be told as a whole. So two counts could move against each other without anyone noticing: on a kitchen-sized plan a change of the statics took the steps that need a temporary support from many to none, and at the same time the parts that could no longer be put in went from two to four. And nothing said how good an order is at all.

A group that came in parts counted its steps: "Sockel (2)", "Sockel (3)", "Unterkonstruktion: … Feld 1 (9)". On that plan 56 of 76 names ended in a number in brackets, which says that a step is one of several and not what it installs.

## Decision

- **A plan has a measure** (`measureOf`, from the results of the checks of its steps; `measurePlan` runs them): the steps, how many times the kind of work changes along them, and the steps the step list marks — a temporary support, a fastener out of reach, a part that cannot be put in. And the same checks counted so that a finer or coarser cut of the steps does not change them: the parts shut out, the fasteners out of reach, and the fasteners whose reach is left to the order within their step (a part of the same step lies in the path: not known, never counted as reached).
- **The suggestion works out two orders.** A part in the path of a tool waits for the joint ([decision 0210](0210-the-suggested-order-reads-the-reach-of-the-tool.md)). Such a wish can send a part behind a later kind of work, and the order then comes back for it ([decision 0336](0336-the-suggested-order-keeps-a-kind-of-work-together-and-does-not-depend-on-what-the-statics-can-rate.md)). One order keeps only the wishes that leave every part within its kind of work, the other keeps all of them. In both, a part that could not be put in goes in before what closes its way, as before.
- **The better one is taken, in this order of weight** (`betterVariant`):
  1. fewer parts that cannot be put in — a part shut out means taking the piece apart again;
  2. fewer fasteners out of reach or left to the order within a step;
  3. fewer steps that need a temporary support — a support is a prop;
  4. fewer changes of the kind of work.
  The first two cost no run of the statics. Only the orders that are the best by them are asked what stands along them (one run per step).
- **A part that is still shut out gives up the wishes of the reach that keep it behind what closes its way** (`easeReach`): the wishes on a way from a part in one of its ways to the part itself. The parts in its way can then wait for it. Taken only when fewer parts are shut out.
- **A part that would make what stands tip is held back** until a part joined to its piece, which may steady it, is in — where such a part is still to come and need not come after it. This replaces the choice between two groups of decision 0214 and also splits a group. The order with parts held back is measured like the others; when only parts held back are left, they go in and the build state of their step names the support.
- **What needs a temporary support is read in one place** (`standingNeeds`): a build state is that, and the suggestion counts its steps by it.
- **A step of a group that comes in parts says which** (`SuggestedDraft.which`): the assembly its parts are of, where the group's title names none and no other step of the group is of the same one; else its part, by label and name, when it has one; else what the names of its parts share — the whole name or its first words. The kind and the path stay the leading part of the title ("Korpus: Musterregal › K3 Boden", "Sockel: Sockelblende – verschrauben"), so steps that follow each other read as one run. **A counter in brackets stands only where another step has the same title.**
- **Nothing is hidden.** What no order can put right stays in the suggestion, and the check of its step goes on saying so.

## Consequences

- On the invented frame the two orders differ by one levelling pad: left with the other pads it lies in the path of the tool when a side is screwed on from below (15 fasteners out of reach, 8 changes of kind); waiting for that joint it costs one more change of kind (14 fasteners, 9 changes). The second is taken.
- Guards: on the invented models the suggested order shuts out no more parts and needs no more temporary supports than the plain order of the roles (`plainRoleOrder`), and its own numbers are those of the checks.
- Fewer fasteners out of reach rank before fewer changes of kind. Where every wish of the reach is kept, the order comes back to an earlier kind for a part that waited for a tool. The numbers of both orders are given by `suggestVariants`; turning the last three weights is one line in `betterVariant`.
- The suggestion costs one run of the statics per step of the orders that are asked what stands, in the background ([decision 0260](0260-the-checks-that-cost-a-run-are-worked-out-in-workers-once-per-version-and-only-while-shown.md)). On a model of kitchen size that is about as long as before.
- Titles are written when an order is suggested and belong to the person from then on; steps already in a file keep theirs.
- Not built: a search over all orders; taking single wishes of the reach instead of all or those within a kind; parts that go in together as one unit (a drawer box put together on the bench), which the reach check asks one by one.
