# 07 — The room as reference geometry

Source: `esany/Abrichten#7` (with a later addition) · Depends on: 01 · Related: 02, 06, 08, 09

**Status: built** (see [Built](#built) below). The "Today" section describes the code before it.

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

## Built

The room is `Project.room` (`types/furniture.ts` `Room`, `RoomElement`, `RoomValue`), read by `utils/roomModel.ts` (`validateRoom`), checked by `utils/roomChecks.ts` (`roomReport`, `wallGaps`), worded by `utils/roomText.ts`. It is drawn by `components/views3d/RoomLayer3D.tsx`, switched and counted by the "Raum" light in the HUD (`components/overlays/RoomHudPill.tsx`), listed in the room list (`components/panels/RoomPanel.tsx`; edited there since, `components/room/`), and shown for the selected part in the properties card (`components/overlays/RoomPartSection.tsx`). The file format is in [file-format.md](../dev/file-format.md#room); decisions [0040](../decisions-log/0040-room-axes-and-the-finished-surface.md)–[0043](../decisions-log/0043-a-cutout-names-what-it-frees.md). What the views draw while a value is open is `utils/roomDrawing.ts` ([decision 0255](../decisions-log/0255-walls-and-the-floor-are-drawn-by-their-plane-while-their-extent-is-open.md)); a new room starts from its corner ([decision 0257](../decisions-log/0257-a-new-room-starts-from-its-corner.md)).

| Criterion | Built | Test |
|---|---|---|
| An optional room with walls, floor, skirting, boxes and openings, each with position, size, name and optional tolerance | yes: element kinds wall, floor, skirting, socket, switch, valve, pipe, box, opening; a box along the axes with a name, `facing`, `tolerance` (± mm) and a keep-free zone | `tests/unit/room-model.test.mjs` |
| Shown in 2D and 3D, distinct from parts, with its own switch | yes: one scene for all four views; translucent cool fills with their own edges (dashed where a value is not measured), openings as outlines, keep-free zones amber; the "Raum" light shows or hides it; nothing of it takes a click. What is drawn while a value is open: the row "(later) The walls and the floor …" below | `tests/e2e/65-room-shown.spec.ts` |
| In no cut list, fastener summary, cost, nesting, boring list, shop drawing, statics, weight or assembly step | yes: it is not a part; only the files that show, check or store it read it, and the statics reads the same boards with and without a room | `tests/unit/room-never-counts.test.mjs`, `tests/e2e/65-room-shown.spec.ts` |
| A part intersecting a room element, or entering a keep-free zone, is reported with both names | yes: the part with its label and name, the element by its name; in the HUD light (red, counted, the list in its tooltip), as a red box with a label in the views, in the room list and in the part's card. A part's own cutout frees what lies in it; an opening frees the wall | `tests/unit/room-checks.test.mjs`, `tests/e2e/65-room-shown.spec.ts` |
| For a selected part, the gap to the nearest wall surface on the relevant side | yes: every wall (and floor, ceiling) the part stands in front of, nearest first, from the finished surface, with the wall's tolerance; in the card and as a line in the views | `tests/unit/room-checks.test.mjs`, `tests/e2e/66-room-gap.spec.ts` |
| Every value carries its status; an open value is open, never 0; checks that need it say "unknown" | yes: measured, from a photo, estimated, computed, assumed, open; a value without a known status or with an unusable number is read as open and reported; the known values decide what they can, the rest is unknown with the open values named, counted apart in the HUD ("?2") | `tests/unit/room-model.test.mjs`, `tests/unit/room-checks.test.mjs`, `tests/e2e/65-room-shown.spec.ts`, `tests/e2e/67-room-list.spec.ts` |
| Written and updated without a window from a JSON description | yes: `setRoom`, `setRoomElement`, `removeRoomElement` on the fixed list of `scripts/edit-project.mjs`; a description reading would change is refused with each change | `tests/unit/room-headless.test.mjs` |
| (later) Edited in the window, and read there from a JSON description | yes: the room list adds, edits and removes elements through the same three actions, every value with its status, source, side and life, a measured value replaced only with a reason; "Read from JSON" takes a pasted text or a file and refuses each element reading would change, by the same rule as the headless path (`utils/roomImport.ts` `roomReadingChanges`, [decision 0083](../decisions-log/0083-the-room-is-edited-in-the-window.md)) | `tests/unit/room-import.test.mjs`, `tests/e2e/85-room-editor.spec.ts`, `tests/e2e/86-room-import.spec.ts` |
| (later) The walls and the floor a piece is put against are shown while their extent is open | yes: a wall or floor whose finished surface is known is drawn although its length, height or thickness is open — an open extent 500 mm past the model (the parts and the known room values), an open thickness 50 mm behind the surface — lighter, labelled with the open values; another element whose position is known is drawn flat where its size is open; anything else open is not drawn; a wall or floor seen from behind fades in every view; the checks read the values, never the drawing (`utils/roomDrawing.ts`, [decision 0255](../decisions-log/0255-walls-and-the-floor-are-drawn-by-their-plane-while-their-extent-is-open.md)) | `tests/unit/room-drawing.test.mjs`, `tests/e2e/195-room-walls-drawn.spec.ts` |
| (later) A new room set up in the window without a file | yes: "Start with a corner" in the room list adds the back wall, the left wall and the floor on the planes through the origin, their coordinates assumed, every size open, one undo step ([decision 0257](../decisions-log/0257-a-new-room-starts-from-its-corner.md)); sockets and the rest with "Add element". Not built: placing an element by clicking on a wall | `tests/unit/room-drawing.test.mjs`, `tests/e2e/195-room-walls-drawn.spec.ts` |
| A project without a room loads, saves and behaves as before; unknown room fields are reported, not dropped | yes | `tests/unit/room-model.test.mjs`, `tests/unit/load-unknown-fields.test.mjs` |
| Room elements are not supports in the statics | yes: `utils/activeParts.ts` `staticInputs` takes the assemblies only | `tests/unit/room-never-counts.test.mjs` |
| Cutouts with a purpose (item 7) | yes: `BoardCutout.purpose` and `roomElementId`, set in the cutout editor; the check lists per cutout the element it frees and the parts directly behind it, and reports one that is blocked, lost, within the tolerance, missing or unknown | `tests/unit/room-checks.test.mjs`, `tests/e2e/68-room-cutout.spec.ts` |

Further requirements:
- **History, not just a status:** built. A value replaced through the store keeps the one before it in its `history`, with source and reason; each value names its `source`; a history the description brings is taken as it is.
- **"Computed" and "assumed"; a life cycle apart from the status:** built (`status`, and `life`: valid, to check, superseded; a superseded value is kept and used as open).
- **A height says which height it is:** built for every position (`at`: min, middle, max), each value with its own status.
- **A correction travels:** not built. A cutout that names its element is checked again at once (a moved socket gives "lost"), but no part is bound to a room value, so nothing else can be marked "to check". A superseded value is never used by a check.
- **A check view of the room as measured:** built: the room list shows every value as the file holds it, with status, side, life, source, reason and the values it replaced; nothing derived.
- **Parts that follow a room value:** not built (open question below).
- **The purpose of a cutout is printed:** built: after the cutout in the cut list (screen, CSV, print) and the shop drawings' list, and in the cutout on the DXF's TEXT layer.
- **One reference plane for distances to a wall:** built: the finished surface, the side of the wall's box that faces the room ([decision 0040](../decisions-log/0040-room-axes-and-the-finished-surface.md)), in one function.
- **A format to read:** the format is the app's own (file-format.md), close to the fork's: values with status, source, life, reason and history. The fork's own file is not read.

Answers to the open questions, as built:
- **Coordinates:** the parts' axes; two walls with an inside corner meet at the origin, the back wall's finished surface at z = 0, the left wall's at x = 0 ([decision 0040](../decisions-log/0040-room-axes-and-the-finished-surface.md)).
- **Tolerance:** a third state, "within the tolerance" ([decision 0041](../decisions-log/0041-room-values-open-and-within-tolerance.md)); the worst case is not computed as a number.
- **Item 7:** built with this spec, because the check needs the room ([decision 0043](../decisions-log/0043-a-cutout-names-what-it-frees.md)).
- **Parts that follow room values:** left for a later spec; this one keeps room values out of the parts and checks the parts against them.

## Out of scope

- Supports from the room. A part resting on the floor or fixed to a wall stays as it is modelled today; a later spec may change that.
- Walls that are not plane, beyond a stated tolerance.

## Open questions

- Coordinates. Today the wall side is z = 0 by convention. A room with two walls and an inside corner needs the convention written down, and so does the plane that a wall distance is measured from.
- How a tolerance takes part in a check: report the worst case, or report "within tolerance" as a third state?
- Whether item 7 (cutouts that know their purpose) should be built with this spec or with spec 08.
- Whether parts that follow room values belong to this spec or to a later one. This spec forbids copying room values into parts, but does not yet say how a part follows them.
