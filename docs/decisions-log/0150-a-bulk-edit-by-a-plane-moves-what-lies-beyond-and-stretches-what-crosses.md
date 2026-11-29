# 0150. A bulk edit by a plane moves what lies beyond it and stretches what crosses it; what is measured keeps its reference edge

- **Status:** Accepted, 2026-11-29
- **Code:** `utils/bulkEdit.ts` (`planeEditPlan`, `applyPlaneEdit`), the store's `editByPlane`, the dialog `components/modelling/PlaneEditDialog.tsx`
- **Guard:** `tests/unit/bulk-edit.test.mjs`, `tests/unit/modelling-headless.test.mjs`, `tests/e2e/120-plane-edit-and-split.spec.ts`

## Context

Changing an overall height or length — a worktop raised by 15 mm — meant moving every part above it and making every post and side panel longer, one by one, or a script that wrote the file. The fork's scripts did it outside the app; joints stayed where they were, and a stretched part's cutouts went unchecked.

## Decision

- **A plane and a distance.** A plane across a room axis at a place, a distance, and which side is "beyond" it. Every part that counts and lies wholly beyond the plane (touching it on that side counts as beyond) moves by the distance; every part that crosses it gets that much longer (a negative distance: shorter), its face beyond the plane moving, the other staying.
- **Along the part's own dimension.** A part turned in 90° steps stretches along the dimension that runs along the axis. A part turned at an angle, a part bought ready (an appliance, a bought part, origin "ready") and a part that would become 0.5 mm or shorter are not stretched: they stay, and the plan names them with the reason.
- **What is measured keeps its reference edge.** A cutout, a machining step and a fastener stated from an end of its contact keep their distance from the edge they are measured from: one measured from the moving edge moves with it, one measured from the other edge stays. The plan says which, and warns where that contradicts where it lies: a cutout beyond the plane that stays, one before it that moves, one across it (it keeps its size). A stretched size drops its formula ([decision 0015](0015-size-and-formula-stay-together.md)); a placed load that no longer lies on a shortened part is removed and said.
- **Joints follow.** A joint of a changed part is put where its parts touch afterwards; one whose parts no longer touch (the plane on their seam) is kept and said.
- **Shown before, one change.** The window shows the plan before anything changes — parts, joints, the key dimensions whose measured value changes, the parts of unticked assemblies left as they are; "Change" is one change, one undo step, also from a script (`editByPlane`).

## Consequences

- The parts of an unticked variant are not changed, so a variant may no longer fit; the plan counts them.
- Not built: changing the cross-section of all parts of one kind with neighbours following (the other half of the backlog item), and formulas for positions.
