# 08 — Machining on parts

Source: `esany/Abrichten#8` · Depends on: nothing · Related: 05, 06

## User story

As someone who builds from the plan, I want every machining step on a part that is not a through cut to be part of the model: a drip groove under a worktop, a chamfer on a visible edge, a miter at a corner. Each step is shown on the part, listed in the cut list and drawn in the DXF, so the workshop sees it and it does not live only in a note.

## Why

Three kinds of requirement come up in almost any real piece and have no place in the model today: a groove that belongs to no joint, an edge treatment, and an end that is not square. They end up as text in joint notes or in documents beside the project, where the cut list and the DXF cannot see them.

## Today (checked against the code in this repository)

- **Cutouts go through.** `BoardCutout` (`src/renderer/src/types/furniture.ts:44-64`) is always through the full thickness: a rectangle (a hole, or a notch at the edge) or a round hole. A groove of partial depth, a chamfer or a rebate on a part cannot be expressed.
- **Joint types.** `JointType` (`furniture.ts:4`) knows `miter`, `dado`, `rabbet` and `lap`. `JointGrooves3D` draws the grooves that come from dado and rabbet joints. A groove or chamfer that belongs to no joint has no place.
- **A groove stays at the joint's stored position.** A joint has a position of its own (`furniture.ts:128`), and moving a part does not update it (`store/useProjectStore.ts:560-564`). So the drawn groove stays where it was (`components/overlays/JointGrooves3D.tsx:33`, `utils/geometry.ts:52`; [E28](../known-defects.md)).
- **Three groove depths.** The drawing uses 35 % of the thickness, at most 14 mm (`utils/geometry.ts:43`). The statics lets a board reach up to 25 mm into another (`services/static-sim.ts:81`). The collision check has its own allowance.
- **The carcass generator draws the back-panel groove into the back**, not into the side ([W23](../known-defects.md)).
- **A miter changes nothing.** A joint of type `miter` leaves the parts as boxes, and the cut list and DXF show square ends.
- **An edge is only banded or not**, with no thickness (`furniture.ts:26-31`). So the cut size does not subtract the banding ([W15](../known-defects.md)).
- **A mechanism to reuse.** Cutouts keep their place when the part is resized, measured from a chosen edge (`uFrom` / `vFrom`).

## What to build

1. A part can carry machining steps that do not go through:
   - a groove: width, depth, face, position from a named edge, length or "through";
   - a chamfer or a round on a named edge, with its size;
   - a rebate on a named edge: width and depth.
2. Each step keeps its place from its reference edge when the part is resized, as cutouts do.
3. A `miter` joint marks the miter on both parts: angle, and which end.
4. The 3D view shows the steps. The cut list lists them per part. The DXF draws them on the correct face, on their own layer.
5. For a mitered part the cut list and the DXF give the angle and the long-point length.

## Acceptance criteria

- A part can carry a groove, a chamfer or round, and a rebate as described. Each keeps its place when the part is resized.
- A `miter` joint marks the miter on both parts. The cut list and the DXF show the angle and the long-point length.
- The 3D view shows the steps, the cut list lists them per part, and the DXF draws them on the right face.
- Collision checking and the cut list stay correct: a groove removes no material from neighbouring parts and does not change the part's outer size.
- A step that does not fit its part (deeper than the thickness, longer than the edge) is reported.
- Test: a 35 mm worktop with a groove 4 × 3 mm, 10 mm behind the front edge on the underside, and two profiles joined by `miter`. Groove and miter appear in 3D, in the cut list and in the DXF. Moving the front edge keeps the groove 10 mm behind it.

## Further requirements from the fork review

Source: fork review. Not yet acceptance criteria.

- **A step that comes from a joint follows the part**, not a position stored in the joint.
- **One groove depth** is used by the drawing, the collision check and the statics.
- **Edge banding is an edge treatment with a thickness**, and the cut size subtracts it where the model holds the finished size.
- **Notches are part of the DXF outline.** The DXF draws them into the part's outline, not as separate rectangles touching it ([W11](../known-defects.md)).
- **The statics and grooves.** Today every `dado` joint holds, whatever its engagement, and a board reaching more than 1 mm into another counts as sitting in a groove (`services/static-sim.ts:83, 596, 1537-1538`; review point R06 in [known defects](../known-defects.md#one-report-per-contact-open-review-points)). The rule for grooves in the statics should say how deep a groove must be to hold.

## Out of scope

- Free-form milling paths and curved outlines.
- Tool selection and feed rates. The output says what the part needs, not how a machine makes it.

## Open questions

- Whether the grooves that dado and rabbet joints draw today should become machining steps derived from the joint, so that one list feeds 3D, cut list and DXF.
- How a grooved or rebated part enters the structural check. The simplest rule: reduce the thickness along the groove; state the rule or report "not considered".
- Miters between parts that are not at 90° to each other, and compound miters.
