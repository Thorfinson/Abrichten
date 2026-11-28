# 0021. An elastic bed and a loose lay-in only press

- **Status:** Accepted
- **Code:** `services/static-sim.ts` (`PRESS_ONLY`, `gapExplainer`, `bracesAcross`), `components/panels/JointDialog.tsx`, `utils/validateProject.ts`
- **Guard:** `tests/unit/sim-gaps.test.mjs`, `tests/unit/sim-supports.test.mjs`, `tests/unit/sim-joints.test.mjs`

## Context

A stone top laid on cork or silicone so that it can be lifted off, or a shelf laid in loose, had no joint type of its own. Entered as "glued", it was a connection that pushes and pulls, explained a gap of up to 5 mm, and braced the frame under it. And every joint braced a standing panel against buckling, also a glue line in the panel's own plane.

## Decision

- Two joint types: **bed** (*Elastisches Bett (abnehmbar)*) and **loose** (*Lose eingelegt*). Both only press: they are no connection, never pull, brace nothing and hold no end.
- A bed explains a gap up to 5 mm, like a glue bed. What rests on a bed is computed as on rigid supports and marked unsure ("elastic bed"): how the bed spreads the load is not known.
- A contact of either kind is "detachable or moving on purpose"; only what carries a removable part is advised (shelf pins, a cleat, a groove), never a screw, bracket or dowel.
- A joint braces a standing panel against buckling only when the other board is not in the panel's plane: a batten on its face or a panel across its edge does, a neighbour glued edge to edge does not.
- The joint dialog says under the type list what each type means in the check.

## Consequences

- An older build reads either type as "butt", and its load report says so.
- A frame under a top on a bed is no longer braced by the top; the buckling of thin panels glued edge to edge is computed as for loose ones.
