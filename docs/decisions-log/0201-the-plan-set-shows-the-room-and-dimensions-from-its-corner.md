# 0201. The plan set shows the room, and dimensions run from the room corner

- **Status:** Accepted, 2026-11-29
- **Code:** `utils/planSetRoom.ts` (`roomOnSheet`, `roomChain`, `faceOnSheet`, `roomPrint`), `utils/planSet.ts` (`planSheetSvg`, `roomSheetWords`), `utils/planSetLog.ts` (`PlanSetLog.roomHash`, change kind `room`)
- **Guard:** `tests/unit/plan-set-room.test.mjs`, `tests/unit/room-never-counts.test.mjs`, `tests/e2e/151-plan-set-room.spec.ts`

## Context

A plan set drew the parts and their dimension chains ([decision 0103](0103-a-plan-set-is-drawn-from-the-model-and-printed-sets-are-revisions.md)) and nothing of the room they stand in. Used on a real project, the sheets could not be taken to the site: no wall, no socket, no connection, and no dimension that starts where a tape measure starts, at a wall or the floor. The room is in the model with every value's status ([spec 07](../specs/07-room-reference.md)), and it is reference geometry that never counts.

## Decision

- **Faces.** A wall or the floor whose finished face lies across the sheet (a wall beside the piece, the floor under it) is drawn as a line with its body behind it, with its name. A wall the sheet looks at is the paper and is not drawn.
- **Shapes.** Every other element whose box is known (a socket, a switch, a valve, a pipe, a box, an opening, a skirting) is drawn as its outline over the parts, with its name, so what lies behind a part shows.
- **The room corner.** Along each sheet axis the reference is the nearest face whose body lies outside the parts, the low side first: the left wall, the floor, the back wall. The two references are the room corner, named on the sheet. Without such a face there is no dimension from the room along that axis; nothing is made up.
- **Running dimensions.** From the reference run the distances to the two ends of the piece, to each element (a socket, switch, valve or pipe by its middle, and not along the way it stands out of its wall; other elements by their edges) and to the face opposite. Each tick carries its distance from the reference, not from its neighbour.
- **How a value is known.** A dimension from the room is as well known as the weakest room value it rests on: measured (no mark), computed, from a photo, estimated, assumed, each with a letter and a legend on the sheet; "?" where a value is marked to be checked again.
- **Open is said, not drawn.** An element with an open value is named on the sheet with the value that is open, in the colour of "unknown"; it gets no outline and no dimension.
- **The window.** The sheet's scale is chosen from the parts and the reference faces that lie near (within the piece's own extent, at least one metre). A reference further away keeps its dimensions; an arrow stands for its line. An element outside the window is named as outside.
- **Revisions.** A printed set keeps a hash of the room it showed (`roomHash`); the next set says "room changed". The room is in no fingerprint of the model.
- **Nothing counted.** The parts, their chains and every list are the same with and without a room. A project without a room is drawn exactly as before.

## Consequences

- The plan set, the binder's plan sheets and the export command draw the room from one builder; the window and the command give the same bytes.
- Not drawn: keep-free zones, tolerances, a room element's history, the wall the sheet looks at.
- Still open from the backlog's item: how each dimension *of a part* is known (a part that rests on an uncertain room value is not marked), the decisions used, a sheet that shows a proposal rather than the model, the file's own checksum in the title block.
- A set printed by an older build has no `roomHash`: no change of the room is said until the next set is printed.
