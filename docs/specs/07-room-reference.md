# 07 — The room as reference geometry

Source: `esany/Abrichten#7` (with a later addition) · Depends on: 01 · Related: 02, 06, 08, 09

## User story

As a person who designs fitted furniture for a real room (alone or with an AI assistant), I want to model the room itself as reference geometry:
- walls with their finished surface, and the floor;
- skirting boards;
- sockets and switches, with how far they stand out;
- pipes, valves and openings.

The app shows this geometry and checks the furniture against it, but never counts it as a part. Then clearances, collisions and reachability against the real room are visible while designing, and the room's measurements are not copied into furniture parts.

## Today (checked against the code in this repository)

- **The project has no room.** `Project` holds assemblies, own hardware and own materials (`src/renderer/src/types/furniture.ts`). No type for a wall, an opening or a socket exists.
- **Only parts can be shown, and every part in a ticked assembly counts.** It goes into the cutting list, fastener summary, cost, nesting, boring list, shop drawings, structural check and assembly steps (`src/renderer/src/utils/activeParts.ts:3-13`). An unticked assembly also leaves the 3D view. A wall modelled as a board is therefore either material on the lists, or not visible at all.
- **Collisions are checked only between parts** (`src/renderer/src/utils/collision.ts:336`). Space that must stay free, such as room for a plug, cannot be expressed.
- **Collisions are found among every part that counts, also one the eye hides** (`src/renderer/src/utils/collision.ts` `projectCollisions`; [E25](../known-defects.md), fixed). A room check should ask the same way.
- **A cutout is a rectangle or a circle through the part** (`furniture.ts:44-64`). It does not know what it is for or what lies behind it.

## What to build

1. **An optional `room` on the project.** Elements: walls or planes, floor, skirting, boxes (sockets, switches, valves, pipes), openings. Each has position, size, a name, and optionally a tolerance.
2. **A status for every room value:** measured, read from a photo, estimated, or open. An open value has no number.
3. **Rendering** in 2D and 3D, visually distinct from parts, with its own show/hide switch.
4. **Never counted.** Room elements enter no list or total, nor the structural check.
5. **Checks:**
   - a part intersecting a room element;
   - a part entering a keep-free zone in front of one;
   - for a selected part, the gap to the nearest wall surface.
6. **Unknown, never "ok".** A check that depends on an open value answers "unknown".
7. **Cutouts with a purpose.** A cutout can name the room element or purpose it serves. The check lists, per cutout, the element it frees and the parts directly behind it. It flags a cutout whose purpose is blocked (a post behind the opening), or whose element no longer overlaps it.
8. **Without a window.** The room can be read and written from a structured description, through the path of spec 01, so that an outside planning tool can stay the single source of the room data.

## Acceptance criteria

- A project can hold an optional room with the elements above, each with position, size, name and optional tolerance.
- Room elements are shown in 2D and 3D, distinct from parts, with their own switch. They never appear in the cutting list, fastener summary, cost, nesting, boring list, shop drawings, structural check, weight or assembly steps.
- A part that intersects a room element is reported with both names. The same applies to a part that enters a keep-free zone.
- For a selected part, the app shows the gap to the nearest wall surface on the relevant side.
- Every room value carries its status. An open value is shown as open, never as 0, and checks that depend on it say "unknown".
- A room can be written and updated without a window from a JSON description.
- A project without a room loads, saves and behaves exactly as today. Unknown room fields are reported, not dropped.
- Room elements are not supports in the structural check.
- Tests:
  - walls, a socket box with a keep-free zone, and a part entering it (reported);
  - a part 10 mm from a wall (distance shown);
  - an old project without a room (unchanged);
  - one room value left open (the check reports unknown);
  - a cutout whose purpose is blocked by a part behind it (reported).

## Further requirements from the fork review

Source: fork review, and the structure of the fork's room data. Not yet acceptance criteria.

- **History, not just a status.** A new measurement supersedes the old one, and the old one stays, with the reason. Each value points to its source.
- **"Computed" and "assumed".** The status also knows these two. Its life cycle (valid, superseded, to check) is a separate field from how the value is known.
- **A height says which height it is:** bottom, top or middle. Each has its own status.
- **A correction travels.** When a measured value replaces a photo reading or an estimate, everything derived from it is marked "to check": part positions, cutouts, notches. A superseded value never comes back as a proposal.
- **A check view of the room as measured.** It shows the measurements exactly as taken, without derived values, so the person who measured can check what was understood.
- **Parts that follow a room value.** An edge of a part can be bound to a room value, as a sum of room values times a factor plus an offset, instead of holding a copied number. Changing the value moves or resizes the part, and joints in the moved strip move along. A rotated part stops the rule and is reported. The fork built this as an outside tool.
- **The purpose of a cutout is printed** in the cut list and the DXF, not only checked (from the comments on the fork's stories `esany/Abrichten#5`–`#7`).
- **One reference plane for distances to a wall.** The fork measured the same wall distance from two different planes in two tools, and got different positions.
- **A format to read.** The fork keeps its room data in its own JSON: measurements, decisions and questions with status, history and relations, plus geometric checks per part id with a target formula and a tolerance. Item 8 could read that format, or something close to it.

## Out of scope

- Supports from the room. A part resting on the floor or fixed to a wall stays as it is modelled today; a later spec may change that.
- Walls that are not plane, beyond a stated tolerance.

## Open questions

- Coordinates. Today the wall side is z = 0 by convention. A room with two walls and an inside corner needs the convention written down, and so does the plane that a wall distance is measured from.
- How a tolerance takes part in a check: report the worst case, or report "within tolerance" as a third state?
- Whether item 7 (cutouts that know their purpose) should be built with this spec or with spec 08.
- Whether parts that follow room values belong to this spec or to a later one. This spec forbids copying room values into parts, but does not yet say how a part follows them.
