# 0163. A deflection limit per case, with its source, set per part

- **Status:** Accepted, 2026-11-29. Extends [0023](0023-stone-deflection-limit.md) (stone and what carries stone).
- **Code:** `services/static-calc.ts` (`DEFLECTION_CASES`, `deflectionLimitsOf`, `isDeflectionLimit`, `OWN_DEFLECTION_RANGE`), `types/furniture.ts` (`Board.deflectionLimit`, `DEFLECTION_CASES`), `services/static-sim.ts` (`deflectionLimits`; `BoardStatic.deflectionLimit`, `deflectionCritical`, `deflectionCase`, `deflectionFrom`), the field `components/overlays/BoardLoadField.tsx` (`BoardDeflectionField`), the file check `utils/validateProject.ts`, the words `services/contactText.ts` (`deflectionLimitText`)
- **Guard:** `tests/unit/sim-deflection.test.mjs`

## Context

Every part had span/300 for a warning and span/200 for critical, except stone and what carries stone (span/720 and span/480, decision 0023). A shelf of books under load for years, a worktop with ceramic tiles and a glass shelf had no limit of their own, and nothing let the user say which case a part is.

## Decision

- **Cases, each with its source** (`DEFLECTION_CASES`), held against the final sag, creep included:
  - **general**: span/300, critical span/200: the furniture limit the check has always used. No public furniture standard gives one; EN 16122 and EN 14749 test fixed loads with their own pass marks.
  - **shelf** (under load for years: books, crockery): span/400, critical span/267. The span tables of Fine Woodworking ("Building Bookshelves to Last") limit a shelf to 1/400 of its span, near the 1/32 in per foot (span/384) at which the eye notices a sag; the WoodBin "Sagulator" keeps the first sag to 0.02 in per foot (span/600) so that it stays below that with 50 % creep. The check's sag is the one after creep, so span/400 is the matching limit.
  - **tile** (ceramic tiles bonded on it): span/360, critical span/240: the limit for a substrate under ceramic tile (TCNA handbook, ANSI A108.01).
  - **stone**: span/720, critical span/480: natural stone on a framed substrate (Natural Stone Institute, TCNA); span/480 is the most some setting-material makers allow for stone.
  - Where no source gives a critical value, it is the warning divisor over 1.5, the step of 300 / 200 and 720 / 480.
- **Set per part** (`Board.deflectionLimit`): one of the cases, or its own span divisor N from 50 to 2,000 (span/N, critical N / 1.5). Missing: as before, span/300, or span/720 for stone, for a board a stone layer bends with and for a board stone rests or hangs on.
- **Stone keeps its limit.** A part that is stone or carries stone keeps at least span/720 whatever it names: stone cracks before its carrier looks bent. A stricter limit the part names counts.
- **Glass and worktops have no case of their own.** DIN 18008-2 allows linearly supported glazing span/100, far more than a glass shelf may visibly sag; the furniture limit stays, being the stricter. No public source was found for a worktop limit (EN 14749 tests worktops, its figures are not public): a worktop is general, with tiles on it tile, with stone stone, or its own limit.
- The result says which limit was used and where it comes from (`deflectionCase`, `deflectionFrom`); level 3 of the summary shows it ("span/400 (shelf under load for years, set on the part)").

## Consequences

- Old files compute as before; a file with the field read by an older build keeps it unread.
- The cases are limits for planning, not a proof; the sources are design guidance, not furniture standards.
