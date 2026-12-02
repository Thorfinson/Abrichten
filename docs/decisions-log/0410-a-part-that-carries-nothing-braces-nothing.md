# 0410. A part that carries nothing braces nothing

- **Status:** Accepted, 2026-12-02. Adds to [0220](0220-a-part-may-say-that-it-carries-nothing.md) (a part may say that it carries nothing).
- **Code:** `services/static-sim.ts` (`applyJoints`: the regions that brace a standing part against buckling, `Member.braces`; `stabilityParts`: `StabilityPart.heldTo`, which `utils/stability` racking reads)
- **Guard:** `tests/unit/carries-nothing.test.mjs` (0410)

## Context

A part may say that it carries nothing (a plinth facing, a cladding strip, a cover): it is never a support, takes no payload and is no standing ground against tipping (decision 0220). The record said nothing about bracing. A structural review on 2026-12-02 found such a part still named as what braces the piece, invented: four posts with a back of 5 mm HDF nailed to the two back posts, the back marked "carries nothing", and the stability read "front plane: braced by back". The same mark kept a part bracing another against buckling.

## Decision

- **A part that carries nothing braces nothing.** It is not counted as a panel or diagonal that braces the piece against racking, and a joint to it does not brace a standing part against buckling. The person who marks it says that it takes no load; holding a frame square, or a panel sideways, is a load.
- Everything else of decision 0220 holds.

## Consequences

- Files are read as they are. **Reads worse:** a piece braced only by a part marked "carries nothing" reads "not braced … not checked" in that plane; a panel braced only by such a part buckles over its longer stretch. Leave the part unmarked, or mark it "carries" ("no"), where it is meant to brace.
- The published example reads as before.
