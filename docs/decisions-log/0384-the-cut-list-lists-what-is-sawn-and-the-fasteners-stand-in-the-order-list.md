# 0384. The cut list lists what is sawn; what is not sawn is one folded line under it, and the fasteners stand in the order list

- **Status:** Accepted, 2026-11-30. Supersedes in part [0172](0172-the-outputs-are-checked-against-each-other.md) (the check of the fasteners: the cut list and the order list) and [0110](0110-every-workshop-document-has-one-builder-for-window-and-script.md) (what the cut list's builder holds). Superseded in part by [0391](0391-the-workshop-binder-takes-its-cut-list-and-its-order-list-from-those-lists-own-builders.md): what this record left open is settled — the binder's cut list section holds no fasteners, and the binder has the order list as a section.
- **Code:** `utils/cutListDocument.ts` (`cutList`: `rawRows`, `itemRows`; `cutListCsv`, `cutListPrintHtml`), `components/panels/CuttingList.tsx` (the fold `cut-items`), `utils/orderList.ts` (the fastener lines), `utils/usage.ts` (`fastenerSummary`), `utils/outputCrossCheck.ts` (`CROSS_CHECKS`: `fasteners` compares `joints` with `orderList`; `OutputName`)
- **Guard:** `tests/unit/cut-list-sawn-only.test.mjs`, `tests/unit/output-cross-check.test.mjs`, `tests/e2e/315-bar-plan-output.spec.ts`, `tests/e2e/52-workshop-output.spec.ts`, `tests/e2e/19-panels-open.spec.ts`

## Context

The cut list's panel held four lists: the table of sawn parts, "Not sawn: appliances and bought parts", the fasteners, and the bar plan ([decision 0383](0383-the-bar-plan-is-a-workshop-output-of-its-own-with-its-bars-edited-in-it.md) makes that an output of its own). The second and third stood below the table: on the published example below 139 rows of parts, so nobody saw them without scrolling to the end.

The fasteners stood in two outputs. The cut list summed them per type, size, head and material; the order list has a line for each of the same sums, with the box they are bought in. Before taking them out of the cut list, the two were held against each other row by row, in German and in English:

| Project | Rows in the cut list | Lines in the order list | The same | Pieces |
|---|---|---|---|---|
| An invented cabinet with every kind of fastener, two heads and two materials of one screw, one size in two joints, stated positions, a bracket fixed into each part, a count that is no whole number, and an unticked assembly | 13 | 13 | 13 | 55.5 and 55.5 |
| The app's sample | 2 | 2 | 2 | 24 and 24 |
| The published example | 19 | 19 | 19 | 875 and 875 |

Every row has its line, the line says its kind, head, size and material, and orders the same count. A count that is no whole number is rounded up in the order list, which says the exact need ("rounded up from 1.5"). Both read one rule, `fastenerSummary` over the joints of the parts that count.

The person who builds with the app approved the proposal this record states (2026-11-30).

## Decision

- **The cut list lists the sawn parts.** Its table is the one list of its panel.
- **What is not sawn is one line under the list, with its number.** "Not sawn: 3 appliances and bought parts" stands below the list's own scroll box, so it is in view however long the list is. It is folded until the person opens it; then it shows the parts with their label, assembly, name, size and role, as before. Docked beside the model its rows are linked to their parts like the list's, and a part chosen in the model that is not sawn opens the fold. They stay in the cut list so that no part is missing from it silently.
- **The print and the CSV hold what the screen holds:** the sawn parts with the edge banding total and the notes on what the list leaves out, and the parts not sawn, listed below the table as before — paper cannot be unfolded. They hold no fasteners and no bar plan.
- **The fasteners stand in the order list only,** on the screen, in its print and in its CSV: per type, head, size and material, with the pieces and the box they are bought in.
- **The fasteners are checked where they stand.** The cross-check `fasteners` compared the cut list with the order list. No second output lists them now, so it holds the order list against the joints of the model themselves, summed by the one rule: every sum has its line at the same count, and no line is without one. The table names its first side "the model's joints". The parts not sawn are still checked between the cut list and the order list (`items`).

## Consequences

- With the cut list open, everything in its table is a part to saw, and the one thing that is not is said in a line that is always in view.
- **Documents that changed.** The cut list's print and CSV no longer hold the section "Fasteners". Nothing else in them changes: the parts not sawn stand where they stood.
- `CutList.fastenerRows` and the cut list's `FastenerLine` are gone; the words `cutting.fastenerHead` and `cutting.fastenerMaterial` are no longer read and were removed. `scripts/check-project.mjs` names the check's first side `joints`.
- **Not changed, and open:** the workshop binder's cut list section, which has its own code, still lists the parts not sawn and the fasteners. The binder has no order list, so taking them out there would leave the binder without them. Whether the binder gets the order list as a section is not decided.
