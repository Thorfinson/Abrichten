# 0042. The room is shown and checked, never counted

- **Status:** Accepted
- **Code:** `Project.room` (`types/furniture.ts`), `utils/roomChecks.ts` (`roomReport`), `components/views3d/RoomLayer3D.tsx`, `store/useUIStore.ts` (`showRoom`)
- **Guard:** `tests/unit/room-never-counts.test.mjs` (a source scan of who reads the room, and the statics with and without a room), `tests/e2e/65-room-shown.spec.ts`

## Context

A wall modelled as a board is either material on every list, or, in an unticked assembly, gone from the view. Fitted furniture needs the walls, the floor, the skirting, sockets and pipes on screen and in the checks, but never in the cut list, the cost, the nesting, the drawings, the statics, the weight or the assembly steps. The rules for every new kind of data ask which of the two it follows, the tick or the eye ([decision 0004](0004-tick-counts-eye-hides.md)).

## Decision

- **Neither.** The room is not a part. It lives in `Project.room`, apart from the assemblies, and nothing that counts reads it: every list and total takes the parts of the ticked assemblies (`utils/activeParts.ts`), and the statics its `staticInputs`. A room element is never a support.
- **Its own switch is a view.** The "Raum" light in the HUD shows or hides the room in every view; it is on at start and not saved. The checks run whether the room is shown or not, as the collisions do.
- **What is checked:** every part that counts (the tick; a part the eye or the step view hides too) against every element: reaching into a solid element (not an opening), entering its keep-free zone; and, for the selected part, the gap to each wall it stands in front of. A part's own cutout frees what lies in it; an opening frees the wall it is in. Touching is no conflict, by the collision check's measure.
- **Written without a window.** The room is read and written as JSON through the headless path of spec 01 (`setRoom`, `setRoomElement`, `removeRoomElement` on the fixed list of `scripts/edit-project.mjs`); the window shows it and does not edit it. A description that reading would change is refused with the changes, so an outside tool stays the single source of the room data.
- Only the files that show, check, store or print the room read it; the guard lists each with its reason.

## Consequences

- A project without a room loads, saves and behaves as before; the light is not shown.
- The window cannot draw or move a room element; corrections come from the outside tool or a script.
- Supports from the room (a part fixed to a wall, resting on the floor) stay as they are modelled today (out of scope of spec 07).
