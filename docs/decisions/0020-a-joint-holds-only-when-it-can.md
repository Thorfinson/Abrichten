# 0020. A joint holds only when it can, and the joints of a pair count together

- **Status:** Accepted. Supersedes in part [0013](0013-a-support-must-be-held.md) (which joints hold) and [0014](0014-one-report-per-contact.md) (a screw joint without a screw still held).
- **Code:** `services/static-sim.ts` (`fastenedJoint`, `jointHolds`, `pairJoints`)
- **Guard:** `tests/unit/sim-supports.test.mjs`

## Context

A screw or pocket-screw joint with no screw entered held in the calculation; it was only reported. Every dado or rabbet counted as holding, also where the board does not reach into the other. And only the first joint between two boards counted, so evidence was lost and where a report landed depended on the order of the joints in the file.

## Decision

- A joint holds (pushes and pulls) when:
  - it is a dowel, biscuit, dovetail, lap or glued joint (by its form or its glue);
  - it is a butt or mitre joint with a fastener entered;
  - it is a screw or pocket-screw joint with its screw entered;
  - it is a dado or rabbet whose boards reach more than 1 mm into each other, or that has a fastener.
- A joint without a type counts as a butt joint. A bed or a loose lay-in never holds ([0021](0021-press-only-joints.md)).
- All joints between the same two boards are read together: the pair holds when one of them does, in any order. A pair that has joints but none that holds is reported once, named by the first of: loose, bed, screw joint without screw, dado without engagement, butt joint.
- A screw joint without its screw that a board needs is reported "needs it: without a screw …, with a screw …; which screw is not given", with the advice to enter the screw. One the boards do not need is reported as harmless, so the plan can still be completed.

## Consequences

- Boards carried only by a screw joint without its screw are now without support, or rated by what else holds them, and the report says why.
- Older files whose screw joints list no screw compute those joints as not holding. The statics window reports each such joint; the load report does not, since the file is not changed.
- The unit-test helpers give their screw joints a screw.
