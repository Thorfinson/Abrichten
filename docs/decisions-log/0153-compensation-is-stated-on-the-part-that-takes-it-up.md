# 0153. Compensation is stated on the part that takes it up, and the assembly says where it is planned

- **Status:** Accepted, 2026-11-29
- **Code:** `utils/compensation.ts` (`cleanCompensation`, `compensationNotes`, `compensationAtStep`, `takesUp`), `Board.compensation`, the store's `setCompensation`; the card's `PartModellingFields`, the step panel's `CompensationStepSection`
- **Guard:** `tests/unit/compensation-variants.test.mjs`, `tests/e2e/123-consumables-compensation-variants.spec.ts`

## Context

Shims and levelling feet under a base were loose parts at fixed places, and a key dimension could name a part to take up its deviation ([decision 0102](0102-a-key-dimension-is-an-annotation-checked-against-the-model.md)) that nothing knew to be one. Where compensation was planned was in nobody's view at the step where it is set.

## Decision

- **On the part.** A part — a shim, an adjustable foot, a levelling strip, another compensating part — states along which room axis it takes up a deviation and by how much it can give less and more than its size in the model (0 to 1,000 mm, at least one above 0), with a note. A compensation that takes up nothing is not kept.
- **A key dimension that names it** is judged against it: the part is not in the project, does not count, is not marked as compensating, compensates along another axis, or — with the model out of the dimension's limits — the deviation lies within or beyond what it can take up (a dimension too large asks it to give less, too small to give more). The dimension's own result stays as it is: a range says only that the part can take it up when it is fitted.
- **Where it is planned.** The step that installs a compensating part lists it with what it takes up, and the warnings of the key dimensions that name it or are checked at the step; the card lists the key dimensions that name the part.

## Consequences

- Whether the compensating part lies in the chain between the two faces is not checked (tolerance chains are stage 3 of "key dimensions and tolerances"), nor that it is fitted last.
