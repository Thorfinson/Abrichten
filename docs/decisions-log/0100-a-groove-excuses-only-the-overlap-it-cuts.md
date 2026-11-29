# 0100. A groove excuses only the overlap the outputs cut, and an unknown groove is neither a collision nor clear

- **Status:** Accepted, 2026-11-29
- **Code:** `utils/collision.ts` (`grooveVerdict`, `detectCollisionsAndUnknowns`, `projectCollisionUnknowns`), `components/overlays/ContextHUD.tsx`
- **Guard:** `tests/unit/calc-collision.test.mjs`

## Context

Two parts joined by a dado or rabbet overlap on purpose: the let-in part sits in the host's groove. The collision check allowed any overlap up to half the thickness of either part, a depth of its own. The shop drawing, the cut list and the DXF cut a different groove: in the joint's host (`boardA`), as deep as the let-in part reaches in ([decision 0033](0033-grooves-and-miters-come-from-the-joint.md)). So a shelf 15 mm into an 18 mm side was a collision that no output showed, and a back 5 mm into a part named as the let-in part was excused although no output made a groove for it ([E28](../known-defects.md)).

## Decision

- **One groove.** The overlap of a dado or rabbet pair is excused exactly when the groove of `utils/machining.ts` `jointGroove` is built in the host: it reaches one face of the host and does not go through. Where the let-in part only touches the host (depth "not known" there), there is no overlap to excuse.
- **Through the host, or inside it without reaching a face,** it is a collision, as before for any overlap deeper than half the thickness.
- **Not known, said apart.** Two cases are neither a collision nor clear:
  - a part is turned at an angle (not in 90° steps): the groove along its faces is not known;
  - the groove would fit only in the let-in part (`boardB`), while every output cuts it into the host: the joint names the parts the other way round.
  These are listed as "not checked" in the collision light (`?1`), with the parts and the reason, and are counted neither as collisions nor as clear.
- **Other overlaps** (no dado or rabbet between the two parts, or none inside a cutout) are collisions, as before.

## Consequences

- A groove deeper than half the thickness that the outputs build is no longer a collision.
- Files with a dado or rabbet that names the let-in part first (as the carcass generator did before its back-panel groove moved into the sides) show "not checked" for that pair instead of nothing; the line says to swap the parts in the joint.
- The drawer pulled-out check and other callers of `detectCollisions3D` see only the certain collisions.
- Still open: the statics lets a board reach up to 25 mm into another (spec 08, "one groove depth").
