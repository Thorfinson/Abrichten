# 0335. The workshop's findings stand under the output they concern

- **Status:** Accepted, 2026-11-30
- **Code:** `components/manufacturing/workshopKinds.ts` (`OUTPUT_KINDS`, `outputKinds`, `workshopGroups`, `openGroupAt`), `components/manufacturing/WorkshopFindings.tsx`, `components/manufacturing/ManufacturingWorkspace.tsx` (the outputs' counts read `outputKinds`), `components/findings/FindingTree.tsx`, `components/findings/FindingRow.tsx`
- **Guard:** `tests/unit/workshop-findings.test.mjs`, `tests/unit/finding-rows.test.mjs`, `tests/e2e/275-findings-column-and-card.spec.ts`, `tests/e2e/136-manufacturing.spec.ts`

## Context

The manufacturing workspace's column ends with "Findings for the workshop": of the one list of findings those the workshop acts on ([decision 0182](0182-a-manufacturing-workspace-reads-the-design.md)). It showed the first eight, worst first, each as its whole sentence — five to eight lines in a column of 288 px — and then "and 188 more". The outputs above it already said how many findings concern each ("191 to look at" beside the drilling list), but the list below did not follow them: someone at the drilling list had to find its findings among the others, or in the 188 that were not shown (UI review of 2026-11-30, finding 8).

## Decision

- **Grouped by output, in the order of the column's outputs.** The findings of cut-outs, machining and glue stand under the cut list, the drilling notes under the drilling list, a key dimension under the shop drawings and under the list of key dimensions. One table says which kinds of findings concern which output (`OUTPUT_KINDS`); the counts beside the outputs and the groups below read it, so they cannot differ.
- **A finding that concerns two outputs stands under both,** as the counts beside the outputs have it. The total counts it once.
- **What concerns no single output stands under its check,** after the outputs: collisions, an appliance's installation, a release that no longer holds, a difference between two outputs. No group is named "other".
- **Each group says how many,** by severity, as dots with numbers; its first dot is its worst state. So nothing is left out as "and N more": the groups hold every finding, and the heading says the total.
- **Folded, but for the worst group while it is short.** The first of the groups with the worst state is unfolded as the column opens if it has at most eight findings; a longer one stays folded, so the column stays an index of the outputs. A group unfolds to its findings, a part with several findings of it to one row first, as in the list ([decision 0334](0334-the-list-of-findings-has-a-summary-level-and-a-finding-is-one-line.md)).
- **A finding is one line:** the same row as in the list of findings, cut at the end of its one line here. A click shows its part and opens the row — the whole sentence, and what can be done with it —, "Open" goes to the view of its check, which docks beside the model ([decision 0328](0328-an-output-docks-in-the-manufacturing-workspace-beside-a-linked-model.md)).
- **A check not worked out yet says so in its group's row;** before the list's first result the section says that the checks are being worked out, as before. Never "none" for a pending check.
- **"All findings …" stays:** the whole list, with the checks the workshop does not act on, is one click away.

## Consequences

- On the example the section is five rows (three groups, two findings of the one that is open) where it was eight paragraphs and a remainder of 188, and the column is 1.1 screen heights at 1440 × 900 where it was 1.9.
- A key dimension out of its limits is listed twice in the column, once per output it is on. The total above the groups is the number of findings, not the sum of the groups.
- The table of outputs and kinds lives beside the rule of which findings concern the workshop; an output that gets findings of its own is added there, and its count and its group follow.
- Not built: opening an output from its group's row (the index above does that), and a count per output of what the output itself marks as open.
