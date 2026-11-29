# 0033. A dado's groove and a miter come from the joint, and follow the parts

- **Status:** Accepted, 2026-11-28
- **Code:** `utils/machining.ts` (`jointGroove`, `miterMarks`, `jointMachining`), `components/overlays/JointGrooves3D.tsx`, `components/views3d/Machining3D.tsx`
- **Guard:** `tests/unit/machining.test.mjs`, `tests/unit/ui-jointPosition.test.mjs`, `tests/unit/workshop-dxf.test.mjs`

## Context

The groove of a dado or rabbet joint was drawn into the host at 35 % of its thickness, at most 14 mm, also where the let-in part only touched the host. The cut list and the DXF showed no groove at all, and the statics and the collision check used depths of their own ([E28](../known-defects.md)). A miter joint left both parts square.

## Decision

- **Dado and rabbet.** The joint asks its host (`boardA`) for the groove where the let-in part (`boardB`) reaches in now, as deep as it reaches in, as wide as it is there, along their overlap. It is a groove, or a rebate where it reaches the host's edge. One list feeds the 3D view (with and without the joint markers), the cut list, the shop drawing and the DXF. It is derived, not stored: it follows the parts.
- **Where the let-in part only touches** the model says nothing about the depth. The step is listed with "depth not known" and nothing is drawn — never a guessed depth. This is the conservative choice: before, a drawn groove looked like a fact.
- **Miter.** A miter joint between two parts whose lengths meet at a right angle at a corner marks both parts: 45°, the end that is mitered (E1–E4), and the long point — the part's length from its far end to the outer corner of the L — with the short point. The cut runs across the face (a frame) or through the thickness (a box corner). Parts that meet at another angle, in line, or turned at an angle get no marks and the outputs say why.
- **A part that stops short of the corner** (butted against the other) is still mitered to the long point. The cut list's length column keeps the model's size and its machining column says "the model stops 40 short of the corner: saw to the long point". The size is not changed behind the user's back.

## Consequences

- The sample's back panel touches its side panels without reaching into them: its rabbet joints now list "depth not known", and the markers draw no groove there.
- Carcasses from the generator let the back 8 mm into its grooves and get the groove at that depth.
- Still open: the collision check allows a groove of up to half the thickness and the statics lets a board reach 25 mm into another; they are not this rule's (spec 08, "one groove depth"). Compound miters and miters at other angles.
