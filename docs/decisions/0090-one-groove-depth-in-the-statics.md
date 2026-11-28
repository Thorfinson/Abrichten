# 0090. The statics reads a groove from the joint's machining; an end in a part without a groove joint holds nothing

- **Status:** Accepted, 2026-11-29. Supersedes in part [0013](0013-a-support-must-be-held.md) (a board reaching more than 1 mm into the other held its end as in a groove) and [0020](0020-a-joint-holds-only-when-it-can.md) (a dado or rabbet held where the boards' boxes overlapped by more than 1 mm).
- **Code:** `services/static-sim.ts` (`jointGrooveDepth`, `jointHolds`, `pairJoints`, `findSupports`, `endContact`), reading `utils/machining.ts` `jointGroove`
- **Guard:** `tests/unit/sim-supports.test.mjs` ("one groove depth"), `tests/unit/statics-selfcheck.test.mjs`

## Context

The groove of a dado or rabbet had three depths ([E28](../known-defects.md)). The drawing, the cut list and the DXF were made one by [decision 0033](0033-grooves-and-miters-come-from-the-joint.md): the joint asks its host (`boardA`) for a groove where the let-in part reaches in, as deep as it reaches in, and says "depth not known" where it only touches. The statics kept its own rule: any end that reached more than 1 mm and at most 25 mm into another part sat "in a groove" and was held, with or without a joint, and a dado held wherever the two boxes overlapped. So a shelf drawn 6 mm into its side panels was "ok" although no output asked the workshop to cut a groove there (and the collision check reported the overlap), a dado drawn with the shelf as its host held although the cut list said the groove would go through the shelf, and a groove deeper than 25 mm was not seen as an end contact at all.

## Decision

- **The groove is the joint's.** A dado or rabbet without fasteners holds its end only where `jointGroove` gives a groove the outputs can cut, deeper than 1 mm: in the host (`boardA`), as deep as the let-in part reaches in. The statics computes no depth of its own.
- **Not known is not held.** Where the let-in part only touches the host, the depth is not known and the joint holds nothing (kind `dado`, as before). Where the groove would go through the host or lie outside it (for example the shelf entered as the joint's first part), it holds nothing either and is reported as a groove that cannot be cut as drawn (kind `grooveFault`).
- **An end in another part without a groove joint holds nothing.** An end that reaches into another part, with no dado or rabbet of the pair giving a groove there, is reported (kind `overlap`, "the end reaches into the other part, but no dado or rabbet joint is drawn there") with the usual remedies, a groove among them. The check looks 25 mm into the other part for such ends; that number is no groove depth any more.
- **As deep as the groove.** Where the pair has a dado or rabbet with a known depth, an end may reach that deep into the other part and still be an end contact, also beyond 25 mm (a 30 mm groove in a 40 mm post).
- Fasteners on a dado or rabbet still make it hold, whatever its groove.

## Consequences

- A part modelled reaching into its neighbour without a joint is now without support where it was carried before, with a report that says why and advises the groove. A dado or rabbet entered the wrong way round (the let-in part first) holds nothing until it is entered the right way round; the cut list says the same.
- Two boards whose ends reach into each other no longer hold each other up, so the loop that could not settle ([decision 0025](0025-loops-are-closed.md)) is not reached by such a model.
- Carcasses from the generator let the back into grooves of the sides as hosts and are unchanged.
- The collision check keeps its own allowance (half the thickness); aligning it is not this decision's.
