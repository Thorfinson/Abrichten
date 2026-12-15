# 0456. A step's angles come onto their parts, and a turned part's screws are drawn through its cut end

- **Status:** Accepted, 2026-12-15. Extends [0454](0454-a-steps-screws-and-nails-are-drawn-where-the-drilling-list-places-them-and-driven-in-after-its-parts.md); builds on [0376](0376-an-angle-sits-in-an-inner-corner-read-from-the-parts-boxes-and-its-joint-may-state-the-side.md).
- **Code:** `src/renderer/src/utils/stepFixings.ts` (`stepBodies`, `turnedFixings`, `fixingPlay`, `bodyProgress`), `components/views3d/StepFixings3D.tsx`, `StepPicture3D.tsx`, `FastenerBodies3D.tsx`
- **Guard:** `tests/unit/step-fixings.test.mjs`

## Context

The step view drove in the screws of an angle but never showed the angle they hold, and it showed nothing at all for a brace or a diagonal: the drilling list does not place the screws of a part turned at an angle, so such a step looked as if its parts were not fixed.

## Decision

- **The angles and plates of the step's joints come onto their parts first**, each from the open side of its corner (a plate onto its face) where the one seat rule puts it (`fastenerBodyCheck`, decision 0376), all at once, then the screws are driven. The layer of bodies (`FastenerBodies3D`) does not draw them a second time while their step is shown.
- **A screw of a part turned at an angle is drawn through its cut end straight into the part it meets**, along the normal of the face it meets, spread across the middle of where they meet, its head where it leaves the turned part. Where the straight line is longer than the way through both and its point would come out into the open, its point stops short of the far face and its head stands out: such a screw is driven at a slant, which is not drawn.
- The drilling list is unchanged: it still does not place those screws, because where to drill on a turned part is not worked out.

## Consequences

- Every step with a brace, a diagonal or an angle shows how they are fixed.
- A drawn screw of a turned part says where and into what, not at which slant.
- Not built: the slant of a screw, hardware on a part without a joint (a hold-down strap), the same in the printed pictures.
