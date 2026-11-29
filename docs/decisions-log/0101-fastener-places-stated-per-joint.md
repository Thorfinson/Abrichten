# 0101. A fastener row may state its places along the joint from a named end

- **Status:** Accepted, 2026-11-29
- **Code:** `utils/drillings.ts` (`fastenerPlaces`, `jointDrillings`), `utils/validateProject.ts` (`cleanPositions`), `components/panels/JointDialog.tsx` (`JointPositions`)
- **Guard:** `tests/unit/fastener-positions.test.mjs`, `tests/e2e/98-fastener-positions.spec.ts`

## Context

A joint gave only a count per fastener row, and the drilling list spread the pieces evenly between an end distance at each end (spec 05, [decision 0030](0030-every-drilling-from-one-list.md)). A real joint often needs its screws elsewhere: clear of a hinge plate, above a shelf pin row, closer at the front where the load is. The places could only be written into the joint's note, where no output reads them.

## Decision

- **Stated or spread.** A fastener row either keeps its count spread evenly (no `positions`, as before) or states each piece's place as a distance in mm from one end of the contact (`positions`, with `positionsFrom` `"min"` or `"max"`).
- **A named end, not a stored point.** The contact is where the two parts touch now (`jointContact`); `"min"` is its start in the room (left, bottom or back, by the axis it runs along), `"max"` its far end. So the places follow the parts, as the even spread does, and the joint dialog names the end in the room ("distances from the back").
- **The count follows the places.** With stated places, `quantity` is their number: loading sets it so (and reports it), and the dialog greys the quantity field.
- **One function.** `fastenerPlaces` gives the places for the drilling list, the shop drawings and the DXF (through `collectDrillings`), the 3D bodies (`utils/drillingBodies.ts`) and the reach check (`utils/drillingReach.ts`).
- **Said, not silently moved.** A place past the end of the contact is not placed and the drilling list says so; a place closer to an end than the fastener's guide end distance is placed and said; a gap between two neighbours above the guide spacing is said, as for the even spread.

## Consequences

- Files without positions load, save and drill exactly as before. An older build keeps the fields unread and spreads the pieces evenly.
- The places are distances along the contact's line, on the middle of its width, like the even spread; a place across the width (two rows of screws) is not expressed.
