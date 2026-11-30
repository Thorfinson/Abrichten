# 0380. What follows the body of a part with cut ends: the views, the collision check, the cut list and the drawings; the statics, the joints and the drillings still read its box, and that is said

- **Status:** Accepted, 2026-11-30
- **Code:** `utils/boardGeometry.ts` (`buildBoardGeometry`), `utils/collision.ts` (`partsOverlap`, `boardHitsBox`), `utils/machining.ts` (`describeMachining`, `machiningRefs`), `utils/endCutText.ts`, `utils/cutListDocument.ts` (`CutRow.lengthNote`), `utils/barCutting.ts` (`BarPart.lengthNote`), `utils/binderDrawings.ts`, `utils/dxf.ts`, `utils/planSet.ts` (`drawnParts`), `utils/assemblyLinePictures.ts`, `utils/release.ts`, `utils/planSetLog.ts`, `design/designRefs.ts`, `utils/splitPart.ts`
- **Guard:** `tests/unit/end-cuts.test.mjs`, `tests/unit/end-cuts-outputs.test.mjs`, `tests/e2e/313-end-cuts-drawn.spec.ts`, `tests/e2e/314-end-cuts-panel.spec.ts`

## Context

A part may state the ends it is sawn at an angle on, and one function gives its real body ([decision 0379](0379-a-part-states-the-ends-it-is-sawn-at-an-angle-on-in-its-own-terms-and-its-box-stays-the-stock-piece.md)). Dozens of places read a part as its box. Which of them ask the body now, and what the others mean for a person, must be a decision and not what happened to be changed.

## Decision

### What asks the body

- **The 3D view, both looks, and every view and picture made from its geometry.** `buildBoardGeometry` builds the body (with the part's cut-outs: the outline with its holes, less what lies beyond each cut, closed by the cut faces). The working look, its outline, its selection and its highlight are that geometry; the front, side and top views are the same scene; the realistic look cuts the same geometry into its places and gives a cut face the look of a cut edge; the 3D pictures of the assembly instruction and a step's outline are built from it.
- **The plan set's views and sections and the line pictures of the assembly instruction** draw the body's corners, edges and faces for a part with cuts, and the box's for every other part.
- **The collision check.** A pair with a cut part is asked by the separating axes of the two convex bodies, with the measure the boxes have (`TOUCH_MM`), and the box around a cut part in the check is the box around its body. So a cut face lying on a neighbour is no collision, the corners the cuts take away are not reported, and a real overlap is. A room element is asked the same way (`boardHitsBox`), and with it whether a part reaches into an element of the room or stands in the channel of a cut-out.
- **The cut list and the bar plan.** The length stays the box's: the long point. The row says so on the number, and the bar plan names the piece "(Spitzmaß)". Each end's cuts are a line of the part's machining, from the one place that words machining for the cut list, the shop drawing, the DXF, the card and the findings: which end (its edge E1–E4 with its name in the room), the angle from square, across the width or the thickness, where the long point is, how far the short side lies back, for two cuts where the ridge sits and to which side each falls, and that the length is the long point.
- **The shop drawing** draws the cut outline of the face for a cut across the width and, for a cut across the thickness, the line where it meets a face with its short point (dashed on the face not shown). **The DXF** cuts a cut across the width into `OUTLINE` and draws one across the thickness on `MITER`.
- **What notices a change.** A release for cutting, the change list of the plan sets and an entry that follows a part's machining hold the statements, each only where a part states any, so what was released or printed before still holds.
- **A split** across the part's length gives each piece the statement of the end it keeps. Split along its length, or so that a piece gets another size as its length, the part's statements could not be kept as they are: the split is refused and says why.

### What still reads the box

Each reads the part as before the cut was stated — no better and no worse.

| Reader | What it means for a person |
|---|---|
| **The statics** (`services/static-*`) | A part is computed as its box, with the weight of its box; a part turned at an angle is "not checked", as before. A cut end's bearing face and what its joint carries are not rated. |
| **Joints: contact, kind, capacity** (`utils/drillings.ts` `jointContact`, `utils/jointsFromContacts.ts`, the contact reports) | Whether two parts touch, and where, is read from their boxes; of a part turned at an angle the answer is "turned", as before. A joint at a cut end reads exactly as it did. |
| **Drillings, bracket seats and their check, the path and reach of a fastener** (`utils/drillings.ts`, `utils/fastenerSeat.ts`, `utils/fastenerBodyCheck.ts`, `utils/fastenerPath.ts`, `utils/toolPath.ts`) | Holes and brackets at a cut end are placed on the box's faces, or not at all at a part turned at an angle; a screw through an angled end is still said in the joint's note. |
| **Miter marks from a miter joint** (`utils/machining.ts` `miterMarks`) | Derived from the boxes; not reconciled with a stated end cut ([decision 0379](0379-a-part-states-the-ends-it-is-sawn-at-an-angle-on-in-its-own-terms-and-its-box-stays-the-stock-piece.md)). |
| **Snapping, the handles, the dimension overlay, the marquee, framing** (`utils/snap.ts`, the overlays) | A dragged part snaps to box faces; a cut face is no snap target, and the sizes shown are the stock piece's. A cut end is placed by its numbers. |
| **Key dimensions** (`utils/keyDims.ts`) | Measured between box faces: at a cut end, to the long point. |
| **Whether a part can be put in, a drawer's travel, what rests on what** (`utils/insertionWays.ts`, `utils/drawerTravel.ts`, `utils/restingOn.ts`, `utils/buildStates.ts`) | The part that moves is taken as its box (a part turned at an angle that stands in its way is asked with its body). A part square to the room that would pass thanks to its own cut may so read as blocked — never the other way round. A part turned at an angle is not judged, with or without cuts: where a part installed before lies in the box around it — as the post and the rails a fitted strut lies against do — every such way reads "not known, a part turned at an angle may be in the way", never "shut out" and never free; the suggested order does not count it as shut out. A drawer's travel asks the collision check and so the body. What rests on what is read from the boxes. |
| **Distances to the room** (`utils/roomChecks.ts` `wallGaps`, `utils/gapReport.ts`) | Measured from the box; only "reaches into an element" asks the body. |
| **The sheet layout and the bar plan's packing** (`utils/nesting.ts`, `utils/barCutting.ts`) | A part takes its whole rectangle or its whole long-point length; two pieces with parallel cuts are not laid into each other. |
| **Weights, areas and costs** (the order list, the cost list) | By the stock piece, which is what is bought. |
| **A part's own machining and cut-outs** (`utils/machining.ts`, `utils/geometry.ts`) | Placed on the box's face: a groove "through" runs the whole edge, a cut-out in a corner that a cut takes away is still listed, and a cut face is drawn closed over a cut-out it runs through. |
| **Edge banding** (`utils/cuttingDims.ts`) | A banded end takes the band's thickness off the length as before; a banded end that is also cut at an angle is not checked. |
| **A notch around another part** (`utils/notchAround.ts`) | Cut for the other part's box. |
| **The assistant's reading tools and its preview of a proposal** (`assistant/readings.ts`, `components/assistant/ProposalPreview3D.tsx`) | A part is given with its box and the words "end cuts at …"; a proposal that sets a cut shows the part as its box until it is accepted. |
| **The preview of a part while it is dragged in a 2D view** | A box. |

- **A person can run into** the statics, the joints and drillings at a cut end, the snapping and the way in; they stand in [known defects](../known-defects.md).

## Consequences

- With nothing stated no reader takes a new path: `hasEndCuts` is false and each keeps the code it had.
- A reader that is moved to the body later asks `utils/partBody.ts` and leaves this list in a new record.
- The body is convex, so the separating axes decide a pair exactly; a part with cut-outs and cuts is still asked for its cut-outs as before (`insideCutout`).
