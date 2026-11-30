# 0378. A part states the ends it is sawn at an angle on, in its own terms; its box stays the stock piece, and one function gives its real body

- **Status:** Accepted, 2026-11-30
- **Code:** `Board.endCuts` (`types/furniture.ts` `EndCut`, `EndCutFace`), `utils/endCuts.ts` (`partFrame`, `statementPlanes`, `endCutStates`, `builtCutPlanes`, `faceCuts`), `utils/partBody.ts` (`localBody`, `partBody`, `bodiesOverlap`)
- **Guard:** `tests/unit/end-cuts.test.mjs`, `tests/unit/end-cuts-outputs.test.mjs`, `tests/e2e/313-end-cuts-drawn.spec.ts`

## Context

A part is a box with a rotation. A batten that stands at an angle — a diagonal in the field of a frame, a brace across a corner — is sawn at an angle at its ends so that it sits on its neighbours with a face. Nothing in the file could say so. The 3D view drew square ends that touched their neighbours with one edge and reached into them with a corner, the collision check reported those corners, the cut list gave the box's length as if the cut were square, and the truth stood in a joint's note ("through the angled end"). A miter joint ([decision 0033](0033-grooves-and-miters-come-from-the-joint.md)) marks 45° on two parts that meet square at a corner and says "turned" for anything else.

## Decision

- **A statement on the part, per end** (`Board.endCuts`, at most one entry per end): `{ end, across, cuts, ridge? }`. It is about the workpiece, so moving or turning the part changes nothing of it.
- **The part's own frame.** `l` runs along its length, `w` along its width, `t` through its thickness, each from 0 at the start of that size's own axis (`Board.width` lies along the part's x, `height` along y, `depth` along z, before its rotation) to the size.
  - The length is the longer side of the face and the width the shorter one, by the one rule the cut list and the bar plan have (`utils/cuttingDims.ts`); the thickness is the face's (`utils/boardFace.ts`). `utils/endCuts.ts` `partFrame` reads both and adds no rule of its own.
  - `end: "min"` is the end at `l = 0`, `"max"` the end at `l = L`.
- **A cut is a plane, never a compound one.** `across: "width"`: square to the face, the saw line is seen at an angle on the face, its long and short point lie on the two edges. `across: "thickness"`: square to the edge, the points lie on the two faces. Write `a` for that coordinate (`w` or `t`) and `S` for its size.
- **The angle counts from the square end** (`angle`, degrees, above 0, at most 89), and `long` says to which side of `a` the long point lies (`"min"`: toward `a = 0`, `"max"`: toward `a = S`). The cut keeps the full length at its long point, `a = p`, and sets the end back by `tan(angle)` for every millimetre away from it, on the side it covers: with `long: "max"` that is `a ≤ p`, with `long: "min"` it is `a ≥ p`.
  - **One cut:** `p = S` for `long: "max"`, `p = 0` for `long: "min"`: the long point is on that edge (or face), the short point on the other one, `S · tan(angle)` back.
  - **Two cuts that meet in a ridge** (a point that sits in a corner): both run across the same size, one with `long: "max"` and one with `long: "min"`, and `ridge` is `p` for both, in mm from the `"min"` side, above 0 and below `S`. The cut with `long: "max"` lies between the `"min"` side and the ridge, the other between the ridge and the `"max"` side.
  - Kept at end `"max"`: `l ≤ L − setback(a)`; at end `"min"`: `l ≥ setback(a)`.
- **The box stays the stock piece.** A cut only takes material away and never reaches past the box, so the part's length is the length over the long points ("Spitzmaß"), and its sizes, its place and its rotation mean what they meant.
- **One function gives the real body** (`utils/partBody.ts`): the box less what the cuts take, a convex solid as corner points and faces — `localBody` in the part's own frame, `partBody` in the room. Every reader that shows or measures a cut end asks it ([decision 0379](0379-what-follows-the-body-of-a-part-with-cut-ends-and-what-still-reads-its-box.md)). A part without the field is its box, corner for corner.
- **A worked example.** A batten 1000 long (`width`, along x), 60 high (`height`) and 40 deep (`depth`): its length is its `width`, its width its `height`, its thickness its `depth`.
  - `{ "end": "max", "across": "width", "cuts": [{ "angle": 45, "long": "max" }] }`: at x = 1000 the edge at y = 60 keeps the full length; the edge at y = 0 ends at x = 1000 − 60 · tan 45° = 940.
  - `{ "end": "max", "across": "width", "cuts": [{ "angle": 30, "long": "max" }, { "angle": 40, "long": "min" }], "ridge": 20 }`: the ridge runs through the thickness at x = 1000, y = 20; the edge at y = 0 ends at 1000 − 20 · tan 30° = 988.45, the edge at y = 60 at 1000 − 40 · tan 40° = 966.44.
  - `{ "end": "min", "across": "thickness", "cuts": [{ "angle": 20, "long": "min" }] }`: at x = 0 the face at z = 0 keeps the full length; the face at z = 40 starts at 40 · tan 20° = 14.56.
- **Compound cuts are not modelled:** a plane tilted across the width and the thickness at once cannot be stated. An end holds cuts across one of the two sizes.

## Consequences

- A file without the field is the same part as before, in every number, drawing and document; a test holds a project against itself with empty lists and the body of a box against its corners, and the collision of two boxes as bodies against their collision as boxes.
- An older build keeps the field unread (it names it as unknown) and reads the part as its box.
- **The frame follows the cut list's rule.** A part whose sizes are changed so that another of them becomes its length, or so that its width and thickness change places (a section 40 × 60 made 70 × 60), has its statements read in the new frame: the cut then runs across the other side. `Board.thicknessAxis` pins the thickness; the card shows the cuts with the names of the edges they are at. Listed in [known defects](../known-defects.md).
- **A miter joint's marks are not this.** A miter joint still derives its marks from the two boxes — 45°, the long point at the outer corner — and changes neither body nor collision; it is a statement about a joint. An end cut is a statement about the part and changes its body. They are not reconciled: a part that states an end cut at the end a miter joint marks is listed with both lines.
- `utils/endCuts.ts` and `utils/partBody.ts` use no three.js: the checks' worker and the scripts load them.
