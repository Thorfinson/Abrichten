# 0460. A part is followed along its way by its own length and a metre more

- **Status:** Accepted, 2026-12-15. Refines [0141](0141-a-part-must-come-in-along-a-straight-way.md).
- **Code:** `src/renderer/src/utils/insertionWays.ts` (`swept`, `WAY_ROOM_MM`)
- **Guard:** `tests/unit/insertion-paths.test.mjs`

## Context

The insertion check followed a part outward to the end of the whole model. In a kitchen around a corner, a plinth strip put in last was "blocked from the front" by the other run, two metres away across the floor.

## Decision

A part is followed along its way by its own length in that direction and 1000 mm more. With that much room a person has the part out of its place, turns it and carries it on. What stands farther off is not in its way.

## Consequences

- Parts of another run, or at the far end of a long row, are no longer named as in the way.
- Not checked, as before: the way from there to the door, turning and tilting, the room's walls.
- On the invented row of cabinets that pins the results, no part's state changed.
