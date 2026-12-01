# 0392. The cover of the assembly instruction counts the fasteners as the order list does: by the one rule, in whole pieces, in the order list's words

- **Status:** Accepted, 2026-12-01
- **Code:** `utils/usage.ts` (`fastenerSummary`, `fastenerPieces`, `fastenerRowText`, `roundedText`), `utils/assemblyInstructions.ts` (`assemblyInstructionHtml`: the cover's list "all fixings"), `utils/orderList.ts` (the fastener lines), `utils/orderListDocument.ts` (`orderText`)
- **Guard:** `tests/unit/instruction-cover-fasteners.test.mjs`, `tests/unit/cut-list-sawn-only.test.mjs`, `tests/e2e/33-assembly-mode.spec.ts`

## Context

The fasteners are summed by one rule, `fastenerSummary`: per kind, head, size and material, the way they are bought ([decision 0384](0384-the-cut-list-lists-what-is-sawn-and-the-fasteners-stand-in-the-order-list.md)). The order list reads it. The cover of the printed assembly instruction, which lists every fixing of the plan, did not: it summed with the steps' own rule (`fastenerLines`), by kind, size and head. On an invented cabinet with screws of one size in steel (six) and in stainless steel (two), the cover said "8 × wood screw countersunk 4 × 40" and the order list two lines, of six and of two. Someone who laid out the fixings from the cover and bought from the order list held two papers that did not agree, and the cover did not say that two of the eight were another screw.

A count that is no whole number (a count a script wrote, shares summed over joints) stood on the cover as written, with a point in German ("1.5 ×"); the order list orders the next whole piece and says the need.

The repository's owner approved the point as this record states it: the cover's list is summed by the one rule and has the order list's lines at the order list's counts; the lists per step stay as they are (2026-12-01). What the cover shows for a count that is no whole number was left to be decided here.

## Decision

- **The cover sums by the one rule.** Its fastener lines are the rows of `fastenerSummary` over every joint of the parts that count — those a step makes and those no step makes yet —, in the rule's order: kind, diameter, length, head, material. They are the order list's fastener lines.
- **One function words a row, one counts its pieces.** `fastenerRowText` says a row as it is bought ("Holzschraube Senkkopf 4 × 40 Edelstahl"), and `fastenerPieces` counts it in whole pieces, keeping the exact need where it was no whole number. Both stood inside the order list; they stand beside the rule now, and the order list and the cover read them. A line of the cover is a line of the order list, in the same words at the same pieces.
- **A count that is no whole number is the next whole piece, with the need said:** "2 × Lamello 4 × 56 (aufgerundet von 1,5)", as the order list's line. A cover lists what is laid out for the assembly, and that is whole pieces; the need is said so nothing is hidden, in the reader's numbers.
- **The box is the order list's alone.** "1 Paket à 200" is how the pieces are bought; the cover does not say it.
- **A joint without a fastener** (glued, a groove) is still counted by its kind below the fasteners, as before: it is nothing to buy and stands in no order list.
- **The lists of the steps stay as they are.** A step's list sums the fasteners of the joints it makes by kind, size and head, with the joint's note, as the step panel and the step view do ([decision 0350](0350-the-step-view-carries-the-prints-picture-language-each-kind-with-a-cap.md)).

## Consequences

- **Documents that changed:** the assembly instruction, on its cover only. A line of a metal fastener names its material ("… Stahl"); two materials of one size are two lines; a count that is no whole number is a whole one with its need. The steps' pages, the workshop binder's assembly section (which has no such list) and the order list are what they were.
- A fastener that a joint states with no pieces is a line of 0 pieces in the order list, and so on the cover ("0 × …"), which left it out before; its joint still counts among the joints without a fastener. A row of no pieces counts as 0, never as −0.
- **Not changed, and written down:** a step's list and the step panel do not say a fastener's material, so at a step steel and stainless screws of one size are one line ([known defect](../known-defects.md) W47). The order list sorts its fastener lines as text, so 4 × 100 stands before 4 × 40 there; the cover follows the rule's order by size.
