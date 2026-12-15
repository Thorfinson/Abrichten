# 0459. A long bit reaches past a low edge beside the screw

- **Status:** Accepted, 2026-12-15. Refines [0031](0031-a-fastener-needs-a-free-tool-path.md).
- **Code:** `src/renderer/src/utils/toolPath.ts` (`toolPath`, `BIT_REACH_MM`, `BIT_DIAMETER_MM`)
- **Guard:** `tests/unit/drilling-reach.test.mjs`

## Context

The reach check swept the machine's full width, 40 mm, from the head of the screw outward. A screw under a floor that stands 40 mm proud, or one just above a low rail, was reported as out of reach, although a person drives it with an ordinary long bit. Reports of that kind hide the real ones.

## Decision

The tool's path has two parts: the first 70 mm are 8 mm wide, a long bit (E 6.3, 89 mm, about 20 mm of it in the chuck); behind it the machine, 40 mm wide, up to 250 mm as before. This holds for everything turned with a bit or a blade. A nail keeps the full width from its head on: the hammer comes down to it.

## Consequences

- A low edge beside a screw no longer blocks it. A wall that runs along the whole path still does, and so does a part right in front of the screw.
- The panel and the print name both widths behind "What is checked". They are guide values, no rule of a maker.
- The suggested order reads the same path.
