# 0160. Two touching limits for two questions; where they must agree, they do

- **Status:** Accepted, 2026-11-29
- **Code:** `services/static-sim.ts` (`CONTACT_LIMITS`), `utils/collision.ts` (`TOUCH_MM`); the drilling list (`utils/drillings.ts`) and the path of a fastener through a third part (`utils/fastenerPath.ts`) touch by the statics' limit
- **Guard:** `tests/unit/contact-limits.test.mjs`

## Context

"Touching" had several thresholds ([S9](../known-defects.md)): the collision check counts overlaps above 0.01 mm, the statics takes parts within 0.5 mm as touching, air up to 5 mm as carrying where glue, a bed or hardware explains it, a groove deeper than 1 mm as holding, and looks 25 mm into a part for an end without a groove joint. So a shelf drawn 0.3 mm into the part below is a collision and a support at once. Taking one limit for both was tried in thought both ways: the collision check's 0.01 mm in the statics would turn a typed 0.3 mm, or float noise of a sum, into a part that falls; the statics' 0.5 mm in the collision check would hide an overlap the cut list cuts too big.

## Decision

- **A deliberate pair, each for its question.** The collision check answers "would the workshop cut this part too big?" (`TOUCH_MM`, 0.01 mm). The statics answers "does this contact carry?" with the limits named together in `CONTACT_LIMITS`: 0.5 mm touching, 5 mm explained air (and how far a part may sink into the part below and still rest on it), 1 mm groove, 25 mm looked into, 30 mm a runner without a range is bound across, 0.5 mm above the floor. A drawn overlap of 0.3 mm is both a geometry to fix and a contact; both reports are true.
- **Where they must agree, they do:**
  - an end that the collision check reports reaching into another part holds nothing in the statics, unless the groove of a dado or rabbet joint of the pair excuses it there;
  - a groove the statics holds by (deeper than 1 mm, in the joint's host, decision [0090](0090-one-groove-depth-in-the-statics.md)) is excused by the collision check (decision [0100](0100-a-groove-excuses-only-the-overlap-it-cuts.md)); a groove of 1 mm or less is excused and holds nothing, the statics being the stricter one;
  - a groove the collision check cannot place (the let-in part entered as the host, a part turned at an angle) holds nothing in the statics, and the collision check never calls it clear.
- **The drilling list and the fastener path touch by the statics' 0.5 mm.** They keep their own constant; the guard test reads it from their source and compares it with `CONTACT_LIMITS.touchMm`.

## Consequences

- A part moved by a fraction of a millimetre across one of the statics' limits can still change its rating; the [statics guide](../user/statics.md#gaps-and-air) lists them. Changing a limit changes the guard test, which names both sides.
- The cutout editor's 1 mm between two cutouts (`utils/geometry.ts`) is a third question (a sliver that would break) and stays its own.
