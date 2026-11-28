# 0091. A wall carries only through a wall fixing on the part

- **Status:** Accepted, 2026-11-29. Complements [0042](0042-the-room-is-shown-and-checked-never-counted.md) (a room element is never a support) and [0024](0024-unknown-is-not-checked.md) (a wall cabinet drawn without anything under it is "unsupported").
- **Code:** `Board.wallFixings` (`types/furniture.ts` `WallFixing`), `utils/validateProject.ts` (`validateWallFixing`), `services/static-sim.ts` (`carriesWeight`, `wallSupport`, `wallLoadOf`, `BoardStatic.wallLoad`, `StaticBalance.wallN`, unsure `wand`), `components/panels/WallFixingForm.tsx` (in the joint dialog), `utils/stability.ts` (against tipping)
- **Guard:** `tests/unit/sim-wall.test.mjs`, `tests/unit/room-never-counts.test.mjs`

## Context

A wall cabinet hangs on the wall, and a tall cabinet is held against tipping by an angle into the wall. The model had no way to say so: a part nothing holds is "unsupported" ([0024](0024-unknown-is-not-checked.md)), so every wall cabinet was purple and its weight "did not reach the floor", and the room's walls are never supports ([0042](0042-the-room-is-shown-and-checked-never-counted.md)). Counting the room's walls as supports would make every part that touches a wall look held, which is exactly what 0042 refused.

## Decision

- **An explicit fixing on the part.** A part may list wall fixings (`Board.wallFixings`): a cabinet hanger (on a rail or hooks), screws with wall plugs, or an anti-tip angle or strap; how many; what one holds, if known; its height on the part; the part's side toward the wall; and, to name it, the room's wall it goes into. It is stored on the part, so it moves, ticks and is deleted with it.
- **It is the only way a wall carries anything.** The room is still never read by the statics: the fixing's side says where the wall is. A part that only touches a wall is held by nothing.
- **Hangers and anchors carry.** A part not on the floor with such a fixing is held along its face toward the wall, over its height, as by a joint (it is held at the fixing and bears against the wall below it). So a wall cabinet's sides are rated, and what is screwed between them hangs on them as before. Its load goes into the wall (`StaticBalance.wallN`), which counts as reaching the ground for the load path.
- **A part on the floor stands on the floor.** Its hangers and anchors carry nothing in the statics; with anti-tip fixings they count against tipping in the stability check.
- **Anti-tip fixings carry nothing** in the statics; they count only against tipping, with their capacity as the pull they hold and their height as the lever.
- **The capacity is compared when it is known.** What a part's carrying fixings carry is compared with what they hold together (pieces × capacity) when every one gives its capacity: over it the part is critical, as a shelf on overloaded pins. When a capacity is missing the part is unsure ("hangs on its wall fixing, whose capacity is not entered: the fixing and the wall are not checked"), never a plain ok. The wall itself (plugs, the wall's material) is never checked.
- **The moment at the wall is the fixing's.** A part held only at the wall that the check has to clamp there (a shelf off the wall, a cabinet side) is not marked "hangs as a cantilever on its joints": the fixing's capacity covers it, or the part is unsure for the missing capacity.
- The joint dialog offers "the wall" as Board B and then edits the part's wall fixings; choosing a wall of the room takes the side from the wall's facing. A script sets them with `updateBoard`.

## Consequences

- Wall cabinets with a hanger on each side are rated and their weight reaches a wall; without, they stay "unsupported" as before. Old files have no wall fixings and compute as before.
- Where the fixing sits along the face is not modelled for the statics (the whole face is held); stresses at the fixing itself are not checked.
- An older build keeps the field (unknown field, [decision 0017](0017-unknown-fields-are-kept-and-named.md)) and computes the part as unsupported.
- The order list does not list wall fixings; the assembly step that installs the part lists them.
