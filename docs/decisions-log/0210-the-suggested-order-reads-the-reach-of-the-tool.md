# 0210. The suggested order reads the reach of the tool

- **Status:** Accepted, 2026-11-29. Superseded in part by [0337](0337-a-suggestion-is-measured-by-the-apps-own-checks-and-names-its-steps-by-what-they-install.md): a group that comes in parts says which of its parts each step installs instead of counting its steps, and the order that keeps every wish of the reach is one of two that are measured.
- **Code:** `utils/toolPath.ts` (`toolPath`, `toolBlocks`, `reachBlocks`), `utils/assemblySteps.ts` (`reachOrder`, `suggestSteps` with `SuggestOptions.blocks`), `utils/drillingReach.ts` (`reachProblems` reads `toolBlocks`)
- **Guard:** `tests/unit/assembly-order-reach.test.mjs`, `tests/unit/drilling-reach.test.mjs`, `tests/unit/assembly-order.test.mjs`

## Context

The suggested order went by what carries what and, among the parts that could go in, by the part roles ([decision 0140](0140-the-suggested-order-follows-what-carries-what.md)). It did not look at the tool. On a real project it proposed steps whose screws could no longer be driven, because an earlier step of the same suggestion had put a part into the tool's path — and the reach check ([decision 0031](0031-a-fastener-needs-a-free-tool-path.md)) then reported it on the suggestion's own steps. The app knew the answer and suggested against it.

## Decision

- **One geometry.** The path a tool needs and the parts that lie in it are computed in one place without the steps (`utils/toolPath.ts`). The reach check asks it with the parts installed at a step; the suggestion asks it for the finished piece (`reachBlocks`): every driven fastener with every part in its path.
- **A part in the way waits for the joint.** Such a part closes the access once it is in. The suggestion puts it into a step after the joint is made, that is after both of the joint's parts, never into the same step (there the order within the step would decide, and the instruction would have to say so).
- **What carries what comes first.** The reach is a wish, the support graph a must: a part is never installed before what carries it. A wish is taken only when it closes no loop with the support graph and with the wishes taken before it. The wishes the order by carriers and roles keeps anyway are taken first, so the order changes as little as the reach asks; then each one it breaks, earliest step first.
- **What no order can put right is left to the check.** Two parts in each other's way, or a part that carries one of the joint's parts and lies in the tool's path, stay as they are; the reach check goes on reporting them at their step. The suggestion never hides a report.
- **A group that comes in parts counts its steps.** A group split because a part waits for a carrier or for a fastener gets "(2)", "(3)" after its title, so two steps do not carry the same name.

## Consequences

- On the suggested steps the reach check reports only what the geometry makes unavoidable; a neighbouring unit that would close the access to a unit's screws comes after it.
- The suggestion costs one pass over the joints and parts more (boxes only, no statics).
- The reach check's limits are the suggestion's limits: guide values for the tool (250 mm × 40 mm), no tilted tool, dowels and brackets not checked.
- The insertion check ([decision 0141](0141-a-part-must-come-in-along-a-straight-way.md)) and the tipping of a partial piece ([decision 0093](0093-each-step-is-checked-as-built.md)) are still not read by the suggestion; both go on judging the steps they are given. Choosing among feasible orders by criteria is open (backlog, "An assembly plan derived from the construction").
