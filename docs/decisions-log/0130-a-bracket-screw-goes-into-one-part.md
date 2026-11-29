# 0130. A fastener has its own direction; a bracket's screws go into one part each

- **Status:** Accepted, 2026-11-29
- **Code:** `utils/drillings.ts` (`jointDrillings`, `bracketCorner`), `data/fasteners.ts` (`intoEach`), `utils/drillingReach.ts` (`toolPath`), `utils/drillingBodies.ts`, `components/panels/JointDialog.tsx`
- **Guard:** `tests/unit/fastener-direction.test.mjs`, `tests/e2e/110-fastener-direction.spec.ts`

## Context

A joint said once which part its fasteners are driven in from (`Joint.fastenFrom`, [decision 0030](0030-every-drilling-from-one-list.md)), and every screw of the joint followed it. An angle bracket holds with its own short screws, which go from the bracket's side into each part; they never pass through one part into the other. Entered as a screw row on the bracket's joint, they were drilled as through-screws and reported "too short" — a false finding on every bracket joint, and no drilling where the screws really go.

## Decision

- **A direction per fastener.** A fastener may state how it is driven (`Fastener.fastenFrom`): `"a"` or `"b"` through that part first, before what the joint says, or `"each"`: fixed into each part on its own from outside the joint.
- **Not derived from the kind.** A wood screw on a bracket's joint may be the bracket's screw or a through-screw beside it; the kind does not tell. The direction is stated; a short screw on a joint that has a bracket or plate gets the note that says how to enter it, instead of a silent guess.
- **Into each part.** Half of the pieces go into each part (the one more of an odd count into part A, and said); stated places go alternately into A and B. Each sits on the bracket's leg: in the face part's contact face, and in the edge part's face toward the face part, half the leg from the seam (a plate across a seam: a quarter of its length; without a bracket or plate, 20 mm as a guide value, said). The hole is a pilot as long as the screw; a screw as long as the part is thick would come out of its other face, and that is said per part. Across a seam of two edges the face the plate sits on is not known: drilled with the face not known, and not checked for reach. Face to face nothing is drilled, and that is said.
- **One corner.** The bracket's body in 3D and its screws use the same inner corner (`bracketCorner`).
- **Reach from the corner.** Such a screw is driven from inside the corner, away from the part it goes into; a part placed earlier in that path blocks it.

## Consequences

- Files without the field drill exactly as before; an older build keeps the field unread and drills the pieces as through-screws.
- The bracket itself is still "fixed without drilling"; its screws are counted in the order list as entered (the total), as before.
- Not modelled: two brackets with different leg lengths on one joint (the first one's leg is taken), and screws of one bracket split unevenly between its legs.
