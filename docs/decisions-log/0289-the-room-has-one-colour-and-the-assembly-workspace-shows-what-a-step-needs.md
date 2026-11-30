# 0289. The room has one colour, and the assembly workspace draws of it only what the shown step needs

- **Status:** Accepted, 2026-11-30
- **Code:** `index.css` (`--color-room`), `components/canvasTheme.ts` (`CANVAS.room`), `components/views3d/RoomGeometry3D.tsx` (`ROOM_COLORS`, `only`), `components/views3d/RoomLayer3D.tsx`, `utils/roomAtStep.ts` (`roomAtStep`)
- **Guard:** `tests/unit/room-colour.test.mjs`, `tests/unit/state-colors.test.mjs`, `tests/e2e/229-room-colour-assembly.spec.ts`

## Context

The room's elements had cool colours of their own: a socket or a switch in the very cyan of the manufacturing workspace, the walls and the floor in the slate of "not checked", the zone to keep free in the amber of a warning. In the assembly workspace the room was drawn whole, and its elements floated as unexplained boxes beside the step (UI review 2026-11-29, 2.5).

## Decision

- **One colour for the room:** a desaturated cool tone (`--color-room`, mirrored as `CANVAS.room` for the 3D materials) that is no state and not a workspace's hue. The kinds differ by how much they fill: a wall and the floor faintly, what is on the wall more, an opening only its outline; the zone to keep free is a faint dashed box in the same colour. The room's file left the state-colour guard's list of exceptions.
- **The assembly workspace draws only what the shown step needs:** the walls a part put in at that step is fixed to by name (its wall fixing's `wallId`, decision 0091). Nothing else of the room is drawn there, nor its findings and gaps. A step says which parts it puts in, not which room element it needs, and a fixing that names no wall ("the wall behind") does not say which: so those stay hidden, conservatively. The room list, the room light and the list of findings still say everything about the room.

## Consequences

- No room element reads as a state or as the manufacturing workspace any more.
- A step that hangs a cabinet on a named wall shows that wall; every other step shows the parts alone.
- Not changed: the room's findings and gaps in the views keep their own colours (their files); the room light switches the room in every workspace.
