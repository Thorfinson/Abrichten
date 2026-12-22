# 0468. Fasteners of two joints that meet in the wood are said, and a fastener may state its place across the joint

- **Status:** Accepted, 2026-12-22
- **Code:** `utils/fastenerCrossing.ts` (`fastenerCrossings`, `crossingNotes`, `WOOD_BETWEEN_MM`), `utils/drillings.ts` (`FastenerPlace.span`, `acrossAt`, `fastenerPlaces` `pieces`, the note `acrossOutside`), `types/furniture.ts` `Fastener.positionsAcross`, `utils/validateProject.ts` `cleanAcross`, `components/panels/JointDialog.tsx` (`AcrossField`), `utils/findings.ts` `drillingSeverity`
- **Guard:** `tests/unit/fastener-crossing.test.mjs`, `tests/unit/fastener-across.test.mjs`, `tests/unit/file-format-new-fields.test.mjs`, `tests/e2e/347-crossing-screws.spec.ts`

## Context

A joint places its fasteners from its own two parts: along the contact as stated or spread evenly, across it always in the middle ([decision 0101](0101-fastener-places-stated-per-joint.md)). No joint knew of another. Where three parts meet in one corner, a screw driven down through a beam into a post and a screw driven through the beam's side into a cross beam both sat on the middle of the same 40 mm. The drilling list gave both holes, the 3D view drew both screws, and the second one could not be driven. In a frame of battens with a few hundred screws that happened dozens of times, and the only things checked against other joints were the bodies of brackets ([decision 0377](0377-the-body-of-a-bracket-or-plate-is-checked-against-its-faces-the-other-parts-and-the-other-brackets.md)).

Nor could it be put right. A place along the joint can be stated; the place across it could not, and on a post's end of 40 × 60 there is no room to move both rows along.

## Decision

- **Every placed fastener is asked against every other one.** Its body is a straight line in the wood, from its head to its tip, as thick as its diameter. Two bodies less than 3 mm apart are a note of the drilling list, under the part they come together in: how many times, the least wood between them, and the other joint by its two parts. One note per pair of joints.
- **Meeting is critical, passing too close is a warning.** A screw that meets another does not go in as entered: that is the drilling list's critical state, as for a screw that comes out of the other side. With 0 to 3 mm of wood between, it may go in; a hole of 80 to 120 mm drilled by hand wanders by about that much. The 3 mm are a guide value and are said as one.
- **What is not in the way is not said.** Two bodies on parallel lines count only where they lie beside each other: the screws of two cabinets that stand side by side meet head to head at the seam and are fine. What lies behind a screw's head is not in its way; a dowel and a cam connector's bolt have no such end.
- **A fastener may state its place across the joint** (`Fastener.positionsAcross`): in mm from the start of the contact across its line (left, bottom, back), one number for every piece, or one per piece in the order of `positions`. For the screws of a bracket or a plate, fixed into each part, the number is the distance from the corner or the seam along the leg, so two screws can sit one behind the other on a narrow face. Missing: the middle, as before; no plan changes until someone states it.
- **A list that does not fit is dropped whole on loading, and reported.** Which piece a number is for would be a guess. A place past the contact or the leg is not placed, and said. The same where the leg is longer than the part reaches: a screw beside the part is no screw. Over a gap a stated place counts from where the leg starts, not from the middle of the gap.
- **A part cut in two along the joint** takes the place with the piece it lies in, measured from that piece's start.
- **One place for all.** The drilling list, the DXF, the 3D bodies, the driven screws of a step and the reach check read the place from the same function, so a screw moved across moves everywhere.

## Consequences

- A plan from before can get critical findings where its screws meet: that is the gap closed. Nothing is moved by the app; the person states the places.
- The check informs and blocks nothing by itself; a release names its open findings as before.
- **Not asked:** nails (they are neither marked nor pre-drilled, and go in beside what is there), pocket screws, biscuits, the housing of a cam connector (its bolt is), a bracket's or hanger's body against a screw, a screw's wider head, the holes of fittings and shelf pins, and screws of a part turned at an angle, which the drilling list does not place.
- **Not judged:** whether the distances to an edge or between two screws keep the wood from splitting. The guide end distance along the joint is said as before; across it there is no such rule yet.
- **"Along" and "across" are the longer and the shorter side of the contact.** Where a part is resized so that the other side becomes the longer one, both numbers change places. As with the places along the joint before, nothing says so unless a number no longer fits.
- The statics read the number of fasteners and their place along the joint, not the place across it.
