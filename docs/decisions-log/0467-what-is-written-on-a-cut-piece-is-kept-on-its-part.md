# 0467. What is written on a cut piece is kept on its part

- **Status:** Accepted, 2026-12-22. Extends [0322](0322-a-steps-line-carries-its-parts-and-a-part-is-named-once.md) and [0350](0350-the-step-view-carries-the-prints-picture-language-each-kind-with-a-cap.md).
- **Code:** `src/renderer/src/types/furniture.ts` (`Board.writtenMark`), `utils/partLabel.ts` (`cleanMark`, `copiedPart`), `utils/partRef.ts` (`partOnModel`), `components/ui/PartRef.tsx`, `components/views3d/StepPicture3D.tsx`, `utils/assemblyInstructions.ts` (`writtenMarksColumn`), `utils/binder.ts`
- **Guard:** `tests/unit/written-mark.test.mjs`, `tests/e2e/343-written-mark.spec.ts`

## Context

Whoever cuts battens from the bar plan writes the bar and the piece on the wood: "3b", the second piece of bar 3. In the assembly steps the app names the same piece by its part number, and nothing led from one to the other. The bar plan cannot say it afterwards: it is worked out anew with every change, longest piece first, so one new batten moves other pieces to other bars, and the plan then names a cut piece differently from the wood.

## Decision

- **The mark is a field of the part, as it was written** (`writtenMark`): one line of at most 12 characters, the same in every language. The app does not make it up and does not read it from the bar plan.
- **It stands behind the part's number where the window names a part by its chip**, "Regal 2 · 3b": the assembly steps, the findings and the drilling list. The part number stays the label of every list; a part without a mark is named as before.
- **On the model in the step view the mark stands alone, in place of the number** (`partOnModel`). The picture then says what the wood says, and a short mark leaves room where a number with a long word covers the parts. The pointer on it says the number, the name and what the mark is; the chip in the list shows both.
- **The printed instruction and the binder's pages of it have a column for it** in every parts table where a part has one, made in one place. Parts of one size are one row, though a hole or an angled end may tell them apart: there each mark stands with its part's number.
- **It names one piece of wood.** A copy, a variant and the second piece of a split part do not take it; a part moved to another assembly keeps it, and a new part may state its own.
- **It changes nothing that is cut.** No release goes void, no plan set lists a change and no accepted finding opens again.
- **It is written in the design workspace**, on the part's card under "Material", or for many parts at once by a script (`updateBoard`). The assembly workspace reads the design and does not write it ([0005](0005-assembly-workspace-reads-the-design.md)).

## Consequences

- A part that changes after it was cut keeps its mark: the mark says which piece it is, not that the piece still fits.
- Two parts with the same mark are not reported.
- The cut list, the bar plan, the sheet layout, the drawings and the printed drilling list do not show it: they say what is to be cut, and name a part by its number.
- An older build keeps the field unread.
