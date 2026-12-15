# 0464. A bench piece is shown being put together

- **Status:** Accepted, 2026-12-15. Extends [0457](0457-a-step-may-be-built-on-the-bench-and-goes-in-as-one-piece.md) and [0351](0351-a-steps-parts-move-into-place-along-the-way-the-check-found.md).
- **Code:** `src/renderer/src/utils/stepMotion.ts` (`benchBuild`, `buildOffset`), `components/views3d/StepMotion3D.tsx`, `StepFixings3D.tsx`, `StepPicture3D.tsx`
- **Guard:** `tests/unit/step-pieces.test.mjs`

## Context

A step built on the bench showed its piece finished from the first moment, standing out in the air on its way in, while its screws were driven. Ten parts came from nowhere: the one thing such a step is about, putting them together, was not shown.

## Decision

- **The parts of the piece come first, one by one, in the order of the step**, out where the piece then comes in from. The first one fades in; every other slides on from the side the insertion check finds free past the parts of the piece that are there already. Parts glued before come as one.
- **Then its angles and screws, then the piece goes in**, then what fastens it there (0457).
- **A part is not there before its turn**: it is hidden, not only see-through, so it covers nothing behind it.
- The parts of a step are together within 3.5 s however many they are; a press or a key ends the whole play at once, as before.

## Consequences

- The order in which a step lists its parts is what the view shows on the bench: list them as they are put together.
- No new setting and nothing in the file; no printed or drawn picture changes.
