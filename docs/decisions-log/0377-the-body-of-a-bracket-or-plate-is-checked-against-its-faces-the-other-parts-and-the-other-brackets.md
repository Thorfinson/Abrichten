# 0377. The body of a bracket or plate is checked against the faces it sits on, the other parts and the other brackets: a check of its own, and a warning

- **Status:** Accepted, 2026-11-30
- **Code:** `utils/fastenerBodyCheck.ts` (`fastenerBodyCheck`, `BODY_SEVERITY`, `bodyProblemKey`, `bodyState`), `utils/fastenerSeat.ts` (`SeatMisfit`, `groundedBoxes`), `utils/fastenerBodyText.ts`, `utils/findings.ts` (the kind `fastenerBody`, the detail `joint`), `components/views3d/FastenerBodies3D.tsx`, `components/findings/findingJump.ts`, `components/manufacturing/workshopKinds.ts`
- **Guard:** `tests/unit/fastener-seat.test.mjs`, `tests/e2e/312-bracket-body-check.spec.ts`; the guards over the kinds of findings (`tests/unit/finding-groups.test.mjs`, `workshop-findings.test.mjs`, `assistant-explain.test.mjs`)

## Context

An angle bracket, a joist hanger or a flat connector is entered with a width and a length, and the 3D view draws it as a body ([decision 0376](0376-an-angle-sits-in-an-inner-corner-read-from-the-parts-boxes-and-its-joint-may-state-the-side.md)). Nothing asked whether that body can be put on. The collision check asks parts of parts. The path of a fastener through a third part ([decision 0123](0123-a-fastener-may-go-through-a-third-part.md)) and the reach of the tool ([decision 0031](0031-a-fastener-needs-a-free-tool-path.md)) ask of screws. The drilling list asks of holes. An angle entered 60 mm wide on a batten's face 36 mm wide was drawn hanging 24 mm over the edge, and no check, list or light said so.

## Decision

- **What is asked,** of the body as the one rule places it:
  - **its faces:** wider than a face it sits on; not wider, but at its place over the face's edge; a leg longer than the face reaches from the corner (a plate: its half longer than the part is); a plate across two faces with a step between them. The finding names the joint by its two parts, the part whose face it is, the face's size, the body's, and by how much;
  - **other parts:** through or into a part that counts and is neither of the joint's two. The finding names the part and the corner that would be free, or says that none of the joint's is;
  - **other brackets:** on the place of another joint's bracket, naming both joints; and several pieces of one joint on each other.
- **An overhang is said once.** Other parts and other brackets are asked of the part of a body that lies on its faces. What hangs over a face is said as that. An angle 4 mm too wide would else also "pass through" whatever lies flush beside its face, and every corner would count as taken.
- **What the rule cannot read is "not known", never silence:** a part of the joint turned at an angle, parts that do not meet, parts that end flush all round, a flat connector between parts that lie face to face with no side stated, a stated side that names no corner, and a part turned at an angle whose box in the room the body meets.
- **A warning, not critical.** Nothing fails and no part is cut wrong: the bracket is another one or sits elsewhere, and its screws with it. The builder has to see it before ordering and before the pilot holes are drilled, so it asks for attention. That holds for every reason the check decides. A bracket in the place of another part is not rated higher than one that hangs over: at the bench both end with the bracket moved or exchanged.
- **A check of its own** in the one list of findings ([decision 0180](0180-one-list-of-findings.md)): the kind `fastenerBody`, "Brackets and plates", after the drilling list's. In the manufacturing workspace it stands under the drilling list, whose holes it places ([decision 0335](0335-the-workshops-findings-stand-under-the-output-they-concern.md)). Its key names the joint, the fastener, the reason and what the reason is about, by id (`fastenerBody:<joint>:<fastener>:<reason>:<part or other joint>`); its number is the millimetres over. It can be marked seen and accepted by an entry like any other finding, and the assistant's tools and the evaluation script read it through the same list.
- **Its detail is the joint.** "Open" at the finding opens the joint dialog, where the side is stated.
- **Always worked out.** It is plain geometry of the joints that have a bracket, kept per version of the parts, so the check is never pending and never "not there".
- **Marked on the model in the colour of its state** ([decision 0181](0181-one-colour-per-state.md)): a body the check decided something of is drawn in the warning's colour with its edges, one of which only "not known" is said in that colour; every other is steel. No colour is added. The mark reads the check, not where the person stands with the finding, as the collision boxes do.

## Consequences

- A plan from before gets findings where its brackets do not fit: that is the gap closed, and the list says each with its numbers.
- The check informs and blocks nothing; a release is not held back by it.
- **Not checked:** the bracket's real shape and holes (the app knows its width and its legs); whether the bracket carries, which the statics judge by the joint ([decision 0020](0020-a-joint-holds-only-when-it-can.md)); parts with cut-outs or notches, which count as their whole box; the bodies of hardware (hinges, runners); and a hand beside the bracket — the reach check asks that of its screws.
- A new reason is a row of `BODY_SEVERITY` with its sentence in both languages; the unit test holds that every reason has both.
