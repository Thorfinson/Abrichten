# 0040. The room uses the parts' axes, and a gap to a wall is measured from its finished surface

- **Status:** Accepted
- **Code:** `types/furniture.ts` (`RoomElement`, `RoomFacing`), `utils/roomModel.ts` (`elementBox`, `facingOf`), `utils/roomChecks.ts` (`wallGaps`)
- **Guard:** `tests/unit/room-checks.test.mjs` ("a part 10 mm from a wall"), `tests/unit/room-model.test.mjs`

## Context

The app has always put the wall side at z = 0: backs sit there, the carcass generator builds towards +z, the front view looks from +z. With one wall that is enough. A room with two walls meeting in an inside corner needs both written down, and so does the plane a wall distance is measured from. The fork measured the same distance from two different planes in two tools (the raw wall in one, the tiles in the other) and got two positions for one cabinet.

## Decision

- **One set of axes for parts and room.** x runs from left to right, y up from the floor, z from the back wall towards the front. A room element is a box along these axes, placed as an unrotated board is: `position` is its min corner, `width` runs along x, `height` along y, `depth` along z. A position may say which side of the box its number gives (`at`: min, middle or max), so a socket measured to its middle is entered as measured.
- **Two walls and an inside corner.** Put the corner on the origin. The back wall's finished surface is the plane z = 0, its body lies at z < 0, and it faces +z. The left wall's finished surface is the plane x = 0, its body at x < 0, facing +x. The floor's finished surface is y = 0, its body below, facing +y. A right wall faces −x, a ceiling −y. Further walls, a niche or a wall that is not square to the others are boxes of their own where they are; a wall at an angle is not modelled (out of scope of spec 07).
- **The finished surface is the reference.** A wall's `facing` names the side of its box that faces the room, and that side is its finished surface: plaster, tiles or panelling as built, not the raw wall behind it. Every gap to a wall is measured from that plane to the part's side facing it, in one function (`wallGaps`). How far the real surface may lie from it is the wall's `tolerance`.
- A wall that does not say which side faces the room has no gap: it is reported as unknown ("side facing the room" open), never guessed.

## Consequences

- Existing projects stay as they are: their parts already stand with their backs at z = 0, which is now the back wall's finished surface.
- A room drawn from a plan whose origin is elsewhere has to be moved to the corner, or the parts placed in that plan's axes; the app does not transform between two systems.
- The tile thickness is part of the wall: a wall entered at the raw plaster gives gaps that are a tile too large. The element's name and the value's `source` should say which surface was measured.
