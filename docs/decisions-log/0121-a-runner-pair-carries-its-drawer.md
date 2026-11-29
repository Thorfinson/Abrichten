# 0121. A runner pair carries its drawer across the gap it bridges, and its load is compared with its capacity

- **Status:** Accepted, 2026-11-29; replaces [0052](0052-a-runner-is-no-support.md)
- **Code:** `services/static-sim.ts` (`bindRunners`, `runnerOf`, `runnerStatic`, `RunnerStatic`, `BoardStatic.runner`, unsure reasons `schiene` and `spalt`; `withContacts`: a box its pair carries is judged like a fixed part), words `services/contactText.ts` (`runnerText`), shown in `components/panels/StaticSummaryPanel.tsx` and the AI context (`services/chat.ts`)
- **Guard:** `tests/unit/sim-runners.test.mjs`, `tests/unit/sim-gaps.test.mjs`

## Context

A runner was no support (decision 0052): every part of a drawer box on runners was "unsupported", which also made the stability results of a whole kitchen uncertain. The review of the contact reports (R05) and spec [04](../specs/04-drawer-runners.md) asked for the bridged gap to belong to one runner pair, with its mounting side, its direction and its load data, and for the load on a runner to be compared with its capacity. Spec 04 gave the hardware item a nominal length, a load capacity and box rules (decision 0050), and a direction of travel from the part that carries the runner (decision 0051).

## Decision

- **The drawer box.** The part with the runner (hardware of the category slides) and the parts of its box: the parts with the role drawer box touching it, and those touching them, in its assembly where that is known, never another part with a runner (several drawers stored in one assembly are several boxes). A front with another role is not part of the box; it hangs on the box by its joints.
- **Direction and sides.** The box runs along the depth axis of the part with the runner (decision 0051). Across it, on each side, the parts standing beside the whole box within the gap the runner bridges (its `bridgesMm` range) and overlapping the box along its travel and in height are what the pair is mounted on; several at the same gap (a front and a back post) share it. A runner without a range is mounted across the gap its box rule takes off each side (`drawerBox.sideDeductionMm`, to within 1 mm); without either, it is bound to the nearest such parts within 30 mm, and the part is unsure `spalt`.
- **What it carries.** Bound on both sides, the box's parts at its outer faces rest on the runner along their lower edge over their length beside each such part, at most its nominal length back from the box's front (`nominalLengthMm`), across the gap, shown with its width (`BoardStatic.gaps`, because hardware). The support presses only; the runner gives no hold-down the model knows. A joint the model already has between such a pair connects them as before, with no second support.
- **Capacity.** What reaches the pair from the box is compared with what it carries: the quantity on the part (sets as counted) times the item's load capacity, catalogue or the project's own. Over it, the part with the runner is critical. Without a capacity the part is unsure `schiene`, never ok by default.
- **Nothing found.** A runner without a part on each side within its gap, or on a part turned so that its travel is not level, carries nothing; the part says which (`RunnerStatic` `noSide`, `noAxis`).
- **A box holds together by its joints.** Inside the box decision 0013 holds as everywhere: a bottom that only touches the sides is unsupported, and its contacts ask for a connection. A box its pair carries is judged like a fixed part in the contact reports.

## Consequences

- Drawers on runners are carried and their runners checked where the capacity is entered; the drawer generator's boxes have no joints between their parts, so their bottoms ask for one.
- What is not checked: the runner's own fixing into the sides (screws, bores), a drawer pulled out (the cantilever on the extended runner), lifting the box off its runners, and side-mounted runners as a line higher up the side (every runner bears at the box's lower edge).
- A file is read as before; only the results change. An older build computes drawers as unsupported, as before.
