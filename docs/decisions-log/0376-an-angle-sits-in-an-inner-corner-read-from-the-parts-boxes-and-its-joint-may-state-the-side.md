# 0376. An angle sits in an inner corner read from the two parts' boxes; its joint may state the side, and without a statement the app takes a corner that is free and that the angle fits

- **Status:** Accepted, 2026-11-30. Supersedes in part [0130](0130-a-bracket-screw-goes-into-one-part.md) ("One corner": which corner it is) and [0200](0200-a-bracket-states-its-split-and-reaches-over-a-gap.md) (on which part the corner stays over a gap).
- **Code:** `utils/fastenerSeat.ts` (`jointSeat`, `seatBoxes`, `bracketCorner`, `seatEnd`), `Fastener.seat`, `utils/drillings.ts` (`jointDrillings`: `seats`, the screws fixed into each part; `bridgedGap`), `utils/drillingBodies.ts` (`placedBodies`), `components/panels/JointDialog.tsx` (`JointSeats`), `utils/validateProject.ts` (`validateFastener`)
- **Guard:** `tests/unit/fastener-seat.test.mjs`, `tests/e2e/311-bracket-seat.spec.ts`

## Context

An angle bracket holds two parts in an inner corner: one leg on each. Which corner that is was taken from the two parts alone, by one fixed rule: along the thickness of the part that meets with an edge, toward the middle of the part that meets with its face ([decision 0130](0130-a-bracket-screw-goes-into-one-part.md)). From use on a frame of battens, three things were wrong with it:

- **A part in the corner did not matter.** Where the second batten of a doubled beam, a block or a board stood in that corner, the angle was drawn with a leg inside it, and the pilot holes of its screws were listed there.
- **"The part that meets with its face" is a notion of boards.** It is the part whose thickness lies across the joint. Two battens often meet with neither's thickness across the joint. The angle between them was then drawn as one flat plate across the seam, and its screws were drilled "into a face that is not known"; face to face nothing was drawn or drilled.
- **A person could not say where the angle is.** Someone who puts it under a rail because a drawer runs above it had no way to tell the plan, so the picture and the drilling list said something else than what is built.

## Decision

- **A corner is read from the boxes.** Across the joint there are four sides. On each side where one part reaches past the other by more than 0.5 mm there is an inner corner: the part that reaches further is the **wall**, on whose face at the joint the first leg lies flat; the other is the **stem**, on whose face looking toward that side the second leg lies. Where both end flush there is no corner. A shelf at a side panel has its corners above and below it, as before; two battens have theirs the same way.
- **The joint may state the side** on the bracket's row (`Fastener.seat`): a direction of the room, `"+x"` to `"-z"`, as the places of fasteners, the faces of key dimensions and the side of a wall fixing are kept in the room's axes ([decision 0131](0131-the-part-front-names-its-edges.md)). `"-y"` is the corner under the stem. The joint dialog says it in the words a builder uses, the side named as the part's own sides are named: "under A2 Riegel", "left of …", "in front of …".
- **Without a statement the app chooses.** First the corner it took before, where the parts meet as a face and an edge; else the corner whose wall reaches furthest. Of the corners there are, it takes the first that no other part that counts is in and where the angle fits its faces: free comes before fitting, and a corner that is surely free before one where only the box of a part turned at an angle is met. If none is free it keeps the first, and the check of the body says so ([decision 0377](0377-the-body-of-a-bracket-or-plate-is-checked-against-its-faces-the-other-parts-and-the-other-brackets.md)).
- **Only parts decide the choice,** never another joint's bracket. A choice that read the other joints would move one bracket when a joint elsewhere changes. Two brackets on one place are said by the check, and the person states one of them elsewhere.
- **A stated side that names no corner** — the parts end flush there, or it lies across the joint — is not followed: the app chooses, and the check says "not known" with the side that was stated.
- **Along its own seam.** A bracket's pieces are placed along the side of the contact it sits on (`quantity`, `positions`, [decision 0101](0101-fastener-places-stated-per-joint.md)): along the contact's line as before, and along its short side for an angle that sits there.
- **One rule, four readers.** The drilling list's screws fixed into each part — into the wall's face at the joint and into the stem's face looking toward the side, each a face of the part's own or, on a batten's narrow side or a board's edge, an edge —, the body in the 3D view, the reach of the tool at the step and the check of the body all read `jointSeat` through `jointDrillings`, each with the parts that count.
- **Over a gap** the corner stays on the wall and the other leg runs over the gap onto the stem, whichever way the two meet; `bridgedGap` asks of an angle how far that leg lies on the stem also where neither part meets with a board's face.
- **A flat connector may state its side too.** It then lies across the seam on the two parts' faces looking that way, and its own screws are drilled into those faces. Not stated, it is drawn where it was, and the drilling list says of its screws that their face is not known, as before.
- **A joint without a bracket** places its screws fixed into each part as before ([decision 0130](0130-a-bracket-screw-goes-into-one-part.md)).

## Consequences

- **A file without the field, where nothing is in the way:** where the parts meet as a face and an edge, no other part stands in the corner and the angle fits its faces, the body and every drilling are exactly as before. A test holds the two against each other, with and without the other parts.
- **What changes for an old file, though the file does not:**
  - an angle whose corner another part stands in, or that fits its faces only in another corner, sits in the next corner that is free, and the pilot holes of its screws move with it;
  - an angle between two parts of which neither, or both, meet with a board's face is an L in a corner where it was a plate, and its screws have their faces — before they were drilled into a face "not known", or not at all.

  The joint dialog says of every angle where it sits, and when that is not the corner the app takes first. A release for cutting does not notice: it holds the parts and joints, not the drillings worked out from them ([decision 0080](0080-outputs-are-a-draft-until-released.md)). A plan with angles that was released before should be looked at again; the CHANGELOG says so.
- An older build keeps the field unread and places the angle by its own rule.
- **The side is a direction of the room.** It does not turn with a part that is turned; after a turn it names another corner or none, and none is said.
- **Not modelled:** the angle's hole pattern and legs of two lengths; a place off the corner's line, across the width of the seam; an angle on the outside of a corner; a corner at a notch or a cut-out (a part is its box). For an angle on the contact's short side, the joint dialog's line "contact … mm long" still names the long side, while its stated places run along the short one.
- `bracketCorner` moved to `utils/fastenerSeat.ts` and is handed on by `utils/drillings.ts`: it is the corner of before, the first one the app tries, and the place of a screw fixed into each part on a joint without a bracket.
