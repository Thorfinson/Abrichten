# 0463. A part turned at an angle is asked for its way in by its real body

- **Status:** Accepted, 2026-12-15. Refines [0141](0141-a-part-must-come-in-along-a-straight-way.md); reads the body of [0379](0379-a-part-states-the-ends-it-is-sawn-at-an-angle-on-in-its-own-terms-and-its-box-stays-the-stock-piece.md), which [0380](0380-what-follows-the-body-of-a-part-with-cut-ends-and-what-still-reads-its-box.md) left the insertion check without.
- **Code:** `src/renderer/src/utils/insertionWays.ts` (`sweptPart`), `utils/partBody.ts` (`sweptBody`)
- **Guard:** `tests/unit/insertion-paths.test.mjs`

## Context

The insertion check read a brace as the upright box around it. That box reaches into both parts the brace is fitted between, so every way was "not known", and the step view, which moves a part only along a way the check found, let the brace appear in its place.

## Decision

- **Where one of two parts is turned at an angle, their real bodies are asked**: turned, with the ends cut off, the moving one swept along its way. Where they do not reach into each other by more than 0.5 mm the way is free. Whole degrees and sizes on a raster never close exactly; 0.5 mm is the play of a fitted end.
- **Where they do meet, the way stays "not known"**, never "blocked": a brace may be tilted past a part, and cutouts are not read in this test.

## Consequences

- A brace between two beams is lowered in from above, a diagonal comes in from the room, and both move in the step view.
- Two upright parts are asked as before, by their boxes and cutouts. On the invented row of cabinets that pins the results nothing changed.
- Not checked, as before: turning and tilting on the way.
