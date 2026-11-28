# 0015. A size and its formula stay together

- **Status:** Accepted, 2026-11-28
- **Code:** `utils/boardFormulas.ts` (`withSizeRule`, `evaluateFormulas`), applied in `store/useProjectStore.ts` (`updateBoard`, `setParameter`, `renameParameter`)
- **Guard:** `tests/unit/size-formula.test.mjs`

## Context

A board's width, height or depth can carry a formula ("B - 36"). Changing a parameter evaluates every formula again. A resize by handle, by the arrow keys or by a calculator changed the size and left the formula in place, so the size field still showed "B - 36" for a size that no longer was B − 36, and the next parameter change put the old size back without a word.

## Decision

- A size set by hand replaces its formula: any change of a size that does not bring a formula for it drops that size's formula, in the same undo step. This is the same as typing a number into the size field, which already did so.
- A change that brings its own formula (typing "=H-18" into the size field) keeps it.
- Undo brings size and formula back together.

## Consequences

- After a drag the size field shows the number, not the formula; typing the formula again links it again.
- A formula that gives no usable size (an unknown parameter, a size beyond 100 m) leaves its size as it is, as before.
