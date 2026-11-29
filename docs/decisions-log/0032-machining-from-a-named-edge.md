# 0032. A machining step is measured from a named edge, on a named face

- **Status:** Accepted, 2026-11-28
- **Code:** `types/furniture.ts` (`MachiningStep`), `utils/machining.ts` (`placeStep`, `isBuilt`, `describeStep`), `components/overlays/MachiningEditor.tsx`
- **Guard:** `tests/unit/machining.test.mjs`, `tests/e2e/61-machining.spec.ts`

## Context

A part could carry only cutouts through its thickness. A drip groove under a worktop, a chamfer on a visible edge or a rebate lived in notes beside the model, where the cut list and the DXF could not see them.

## Decision

- A part may carry machining steps that do not go through: a groove (width, depth, its distance from the edge, its length or through), a rebate (width × depth along the whole edge), a chamfer (45°, its leg) or a round (its radius).
- Each step runs along one face edge E1–E4, named as for edge banding, and sits on one face of the part: the face at the start of its thickness axis (`min`) or the other (`max`). The outputs name both in the room ("E2 vorn", "Fläche unten").
- It is measured from its edge, so it keeps its place from that edge when the part changes size, as cutouts do from their reference edges. A stopped groove is measured from the start or the end of its edge.
- A step that does not fit its part is kept as entered and said in the card, the cut list, the shop drawing and the DXF text: as deep as the part is thick or deeper, past the face, larger than the part (not built), or a stopped groove longer than its edge (built to the end of the edge).
- A step takes material only from its own part: the outer size, the cut size, the sheet layout and the collision check stay as they are.

## Consequences

- An older build keeps the field unread and does not show the steps (unknown field, named on loading).
- The statics does not consider grooves or rebates: a grooved part is computed with its full thickness. That is said here and in the user documentation, not yet in the statics window.
- Still open: free-form paths and profiles other than a 45° chamfer and a round; several steps that cross each other are not checked against each other.
