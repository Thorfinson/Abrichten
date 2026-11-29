# 0023. Stone, and what carries stone, may sag much less

- **Status:** Accepted
- **Code:** `services/static-calc.ts` (`STONE_DEFLECTION_LIMITS`, `rateMember`), `services/static-sim.ts` (`deflectionLimits`)
- **Guard:** `tests/unit/sim-loadpath.test.mjs`

## Context

One deflection limit applied to every material: span/300 warned and span/200 was critical, for a shelf as for a stone top on timber, which cracks long before.

## Decision

- A stone part, a board a stone layer bends with, and a board a stone part rests or hangs on get span/720 for a warning and span/480 for critical: the limit used for natural stone on a timber substructure, with the same ratio of 1.5 between the two as 300/200.
- Every other board keeps span/300 and span/200.
- The limit is part of each result (`BoardStatic.deflectionLimit`); the allowed sag shown follows it, and 100 % on the deflection scale is the board's own critical limit.

## Consequences

- Carriers under stone tops get warnings sooner. Glass and metal keep the general limit.
