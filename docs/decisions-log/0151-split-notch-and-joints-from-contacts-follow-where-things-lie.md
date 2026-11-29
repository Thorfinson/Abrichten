# 0151. Splitting, notching around a part and joints from contacts follow where things lie; proposed joints wait for confirmation

- **Status:** Accepted, 2026-11-29
- **Code:** `utils/splitPart.ts` (`splitPlan`, `applySplit`), `utils/notchAround.ts` (`notchAroundPlan`), `utils/jointsFromContacts.ts` (`contactProposals`, `proposedJoint`); the store's `splitBoard`, `notchAround`, `addJoints`; the dialogs in `components/modelling/`
- **Guard:** `tests/unit/split-notch-contacts.test.mjs`, `tests/unit/modelling-headless.test.mjs`, `tests/e2e/120-plane-edit-and-split.spec.ts`, `tests/e2e/121-notch-and-contacts.spec.ts`

## Context

Splitting a shelf into two, cutting a notch around a post that passes through a shelf, and joining a set of touching parts were each done by a script that wrote the file, with the joints, cutouts and fasteners sorted by hand.

## Decision

- **Split.** A part is cut across one of the room axes along its face (never through its thickness) at a place, with a joint gap; each piece keeps at least 1 mm. The first piece keeps the part's id, number and step, so what points at it still does; the second is new, right after it in the assembly and in the same step, named "(2)". What the part carries goes where it lies: a cutout to the piece it is on, measured from the edge that piece kept; a rectangle across the cut is split in two; a round hole across it stays with the piece that holds its centre and is said; machining along the cut's axis goes to both pieces (a stopped groove to those its length reaches), machining at an edge to the piece that has the edge; an edge band to the piece that keeps that edge (the cut edges are not banded); a joint to the piece that touches the partner, to both when both do — its fasteners shared by the length each piece touches, stated places kept on the first and said; a key dimension's face to the piece that has it. A joint between the pieces is added only on request and when they touch.
- **Notch around a part.** A notch in one part around another that reaches into its thickness, through the whole thickness, with a stated air on every side across its face, open towards a chosen edge (or the nearest one), measured from that edge — or a closed hole. One that would cut the part in two, overlap another cutout, or a closed hole the other part reaches the edge of, is refused and said.
- **Joints from contacts.** Pairs of parts that count, touch (a gap or an overlap of at most 0.5 mm, with an area between them) and have no joint yet are proposed with a chosen type and fasteners (one piece per spacing along the contact, at least two). Nothing is added until confirmed; the confirmed ones are added in one change, each in the assembly of its part A. Parts turned at an angle are not looked at and counted.
- Each is one change, one undo step, and a script calls the same actions, naming the ids they create.

## Consequences

- A split moves no other part; a notch changes nothing but the host's cutouts, so the collision check then sees the passing part in the notch.
- Not built: the check that a closed cutout cannot be put in (backlog "Can it be put in?", first stage).
