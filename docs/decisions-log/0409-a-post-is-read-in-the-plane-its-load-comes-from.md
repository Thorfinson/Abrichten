# 0409. A post is read in the plane its load comes from, in both upright planes, and rated by the worse

- **Status:** Accepted, 2026-12-02
- **Code:** `services/static-sim.ts` (`solveMember`: `inPlane`; `standingPlanes`, `POST_SECTION_RATIO`, `worsePlane`); `utils/boardFace.ts` is not changed
- **Guard:** `tests/unit/sim-post-plane.test.mjs`

## Context

A standing part is computed in its own upright plane (plane stress), the plane of its two larger sides; the third side is its thickness, the smallest size, and of two equal sizes the one the tie-break of `utils/boardFace` names (height, then depth, then width). A load that enters on a face across that plane, off the part's axis, bends it across its plane, which the model does not compute.

A structural review on 2026-12-02 found a post's reading depending on how the frame stands in the room, invented: two square posts 60 × 60 with a rail screwed between them, 60 kg on it. Along x the posts read 2.66 %, the rail's load off their axis in their plane; the same frame along z read 1.34 %, as the tie-break put the posts' plane along x, across the rail. A post 60 along the rail and 40 across read 3.97 %, the same post turned (40 along, 60 across) 2.00 %: the rail met its broad face, across its plane. A post drawn lying and stood up by a turn read the other way again.

## Decision

- **A post is read in both upright planes, and rated by the worse.** A post is a standing part, upright (its height its largest size), whose section is no longer than four times its width (`POST_SECTION_RATIO`), and not one of a section of several parts. Its rating, utilisation, sag and field come from the worse of the two planes it is rated in, whichever side the tie-break names; a plane in which it finds no state is not taken over one that rates it.
- **What it hands on stays that of its own plane,** as before, so how its load splits between its supports does not change with the plane it is rated in, and nothing below it reads otherwise for this rule.
- **A panel, a rail on edge, a block** (a section longer than four widths, or not upright) is read in its own plane, as before: a load across a panel is not computed (the statics guide, "Limits").
- `utils/boardFace`, which the cut list, the drawings and the sheet layout read for a part's thickness, is not changed.

## Consequences

- Files are read as they are. **Reads worse:** a post whose own plane did not see a load off its axis now reads it (the square post along z: 2.66 %, where it read 1.34 %; the post turned with its broad face to the rail: 3.97 %, where it read 2.00 %). Nothing reads better. In the published example three upright timbers 55 × 35 of the frame read worse, none changes its rating: a wall post of the sink side 22.3 % → 27.7 %, a wall post of the hob side 9.7 % → 12.8 %, a tie block at a sink post 5.1 % → 8.7 %.
- A post costs two solutions where it cost one: the statics of the published example took about 5 % longer.
- Not built: bending in both planes at once (a corner post loaded from two sides is read in each plane with all its loads, the worse taken, not with the two bendings added); a load across a panel.
