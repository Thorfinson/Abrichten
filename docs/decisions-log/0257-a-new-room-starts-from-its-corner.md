# 0257. A new room starts from its corner: the back wall, the left wall and the floor, at the origin, their sizes open

- **Status:** Accepted, 2026-11-29
- **Code:** `utils/roomModel.ts` (`cornerRoomElements`), `components/panels/RoomPanel.tsx` ("Start with a corner"), the words `room.corner.*`
- **Guard:** `tests/unit/room-drawing.test.mjs` ("a room started from its corner"), `tests/e2e/195-room-walls-drawn.spec.ts`

## Context

A room could be set up in the window one element at a time: kind, side facing the room, three positions and three sizes, each with how it is known. For the walls a piece is put against, that is six values and a status for each, three times, before anything shows. It is also where the axes are easiest to get wrong: which side of the box the finished surface is, and that the corner lies on the origin ([decision 0040](0040-room-axes-and-the-finished-surface.md)).

## Decision

- **"Start with a corner"** in the room list, offered while the room has no wall and no floor, adds three elements in one undo step, under the design lock:
  - the back wall, facing the room (+z), its finished surface on z = 0;
  - the left wall (+x) on x = 0;
  - the floor (+y) on y = 0.
- **The corner's coordinates are "assumed", with their source** ("room corner at the origin"). They are where the axes are laid, not a measurement. The walls are drawn dashed, and the room list says "assumed", until someone measures them.
- **Every size is open:** the lengths, the heights and the thicknesses. No number stands for them. The views draw the walls and the floor past the model ([decision 0255](0255-walls-and-the-floor-are-drawn-by-their-plane-while-their-extent-is-open.md)). A check that needs a size says "unknown".
- The elements are read as a file is read and change nothing on reading. Their ids are `wall-back`, `wall-left` and `floor`, or a new one where the room has that id already.

## Consequences

- A room is set up in three steps in the window: start with a corner; add each socket, valve or opening with "Add element"; put the piece against the walls (its backs at z = 0), and read the gaps in its card ([features](../user/features.md#room-reference-geometry)).
- A corner on the right (the walls x = width, z = 0) or a single wall is entered with "Add element", or by editing the corner's left wall.
- Not built: placing a socket by clicking on a wall in a view.
