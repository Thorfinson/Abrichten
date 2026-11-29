# 0133. A room tolerance per side, and keep-free zones of several boxes

- **Status:** Accepted, 2026-11-29
- **Code:** `utils/roomModel.ts` (`toleranceOf`, `grownBox`, `keepFreeBoxes`, `validateRoomElement`), `utils/roomChecks.ts` (`against`, `wallGaps`, `cutoutCheck`), `utils/roomText.ts`, `components/room/RoomElementEditor.tsx`, `components/views3d/RoomGeometry3D.tsx`
- **Guard:** `tests/unit/room-tolerance-sides.test.mjs`, `tests/e2e/112-room-tolerance-sides.spec.ts`

## Context

A room element had one tolerance, applied to every side of its box ([decision 0041](0041-room-values-open-and-within-tolerance.md)). A junction box whose place along the wall is known to ±10 mm, but whose front is exact, made every panel within 10 mm in front of it "within the tolerance" — a finding on the side that does not matter. And it had one keep-free zone, a box in front of it with one margin all round: room for the plug and the strip the cable runs down could not both be said, so either too much was kept free or the cable's way not at all.

## Decision

- **Tolerance per side.** An element may give the tolerance of single sides of its box (`toleranceSides`, by the side it moves: `"+z"` the face toward the room of a box on the back wall); the others keep the one `tolerance`. The box is grown side by side; a finding within the tolerance names the tolerance of the side the part lies beyond. A wall's gap takes the tolerance of its surface toward the room; a cutout's element "lost" or "within the tolerance" uses the sides across the part.
- **Zones of several boxes.** Besides `keepFree`, an element may keep further zones free (`keepFreeZones`), each with a name, its depth from the facing side, and how far it reaches past the element on each side across (`sides`, below 0 inside the element's extent), else its margin. Each is checked like `keepFree`, drawn amber, and named in its findings ("Steckdose · Kabel"). They move with the element by its tolerance.
- **Open stays unknown.** An open depth, margin or reach makes that zone's check "unknown", named by its path.

## Consequences

- Elements without the new fields are checked exactly as before; an older build keeps the fields unread and checks one tolerance and one zone.
- The room form edits the tolerance per side; further zones are written through "Read from JSON" or a script (`setRoomElement`), and the form keeps them when the element is edited. The room list names them, and every value of a zone is listed with its status.
