# 0094. Racking is "braced by …" or "not checked", per vertical plane, never "ok"

- **Status:** Accepted, 2026-11-29
- **Code:** `utils/stability.ts` (`racking`, `RackingPlane`, `BRACE_SPAN`, `BRACE_HELD_TO`), `services/static-sim.ts` (`stabilityParts`: thickness axis, diagonal, `heldTo`), the words `services/contactText.ts` (`stabilityLines`)
- **Guard:** `tests/unit/stability.test.mjs` ("racking")

## Context

Whether a piece stays square was not modelled at all: a frame of posts and rails with no back read the same as a carcass with a nailed back panel, and the limits line said only that racking is not checked.

## Decision

- **A first indicator, per free-standing piece and vertical plane:** the front plane (x–y, the piece leaning sideways) and the side plane (z–y, leaning forward or back).
- **Braced** when a part of the piece lies in that plane and is held there: a sheet panel whose thickness lies across the plane (a back panel for the front plane, a side panel for the side plane), spanning at least half the piece's width and height in that plane, or a diagonal (a part turned at an angle in that plane only), held by joints that hold to at least two other parts of the piece. The result names the parts: "braced by … (a fastened panel or diagonal; its strength and fastening are not checked)".
- **Otherwise not checked**: "not braced by a fastened panel or diagonal, not checked". There is no "ok": a frame without a brace may still be stiff through its joints, which the model cannot tell, and a brace may be too weak, which it does not check either.
- Shown with the stability of the piece, in the statics summary and the AI context.

## Consequences

- A carcass with solid sides reads braced in the side plane; its front plane is braced only by a back panel or a partition fastened in it. A back that only rests against the carcass braces nothing.
- The stiffness of joints (a corner that holds its angle), a brace's strength and its fastening, and racking of a wall cabinet hung on the wall are not checked.
