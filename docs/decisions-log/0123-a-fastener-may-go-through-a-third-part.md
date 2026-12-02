# 0123. A fastener may go through a third part: the statics and the drilling list follow the same path

- **Status:** Accepted, 2026-11-29. Superseded in part by [0406](0406-a-joint-the-drilling-list-cannot-make-holds-nothing-in-the-statics.md): the reach through the part between is the drilling list's rule (`reachRest`), from the outer part the fastener or the joint names, else from either.
- **Code:** `utils/fastenerPath.ts` (`fastenerPath`, `passesThrough`, `pathReached`), used by `services/static-sim.ts` (`throughJoints`) and `utils/drillings.ts` (`jointDrillings` with the other parts, `throughDrillings`; note `throughPart`)
- **Guard:** `tests/unit/fastener-path.test.mjs`

## Context

On a large real model screws went from one part through a second into a third, as a cladding is screwed through a batten into a post, or an end panel through a filler into a carcass side. The joint was drawn between the two outer parts, which do not touch. The statics reported it as a screw "across air" (40 mm of air, connects nothing) and the cladding as unsupported; the drilling list said "the parts do not touch – no holes".

## Decision

- **The path.** A joint whose two parts are apart by more than touching, along one room axis, has a path when exactly one other part touches both, fills the gap between them along that axis, and overlaps the area the two have in common across it, so a fastener has a straight way through (`fastenerPath`). Two parts between them, or none, are no path.
- **What goes through.** Screws, Confirmat screws and nails (driven and drilled straight, or nailed); not pocket screws, dowels, biscuits, cam connectors or brackets, and not a screw fixed into each part on its own (`Fastener.fastenFrom` "each", [decision 0130](0130-a-bracket-screw-goes-into-one-part.md)), which goes into one part only. For the statics the longest such fastener must be longer than an outer part and the part between together (`pathReached`); a fastener without a length does not reach.
- **The statics.** Such a joint holds as its fasteners do: the first part to the one between, and that one to the far part, two joints of its type and fasteners. Without a path it stays a joint across air, reported as before.
- **The drilling list.** A clearance hole through the part the fastener goes in through and on through the part between, and in the far part what the fastener needs for the rest of its length (the rule of `data/fasteners.ts`, with the two parts it passes taken as one), at the same places along the line the three share. It goes in through the part the fastener names (`Fastener.fastenFrom`), else the one the joint names (`Joint.fastenFrom`), as where the parts touch ([decision 0130](0130-a-bracket-screw-goes-into-one-part.md)); else the one that touches the part between with its face while the other touches it with an edge; else it is not drilled and the list says which part is not given. A dowel or a bracket across a third part is said (`throughPart`), not drilled.

## Consequences

- A cladding or end panel screwed through a batten or filler is carried in the statics and drilled in all three parts, and both read one rule.
- The reach check at assembly (`utils/drillingReach.ts`) reads the same places: the tool comes from the outer face of the part the fastener goes in through, and a part installed before in its way is reported. The 3D fastener bodies (`utils/drillingBodies.ts`) are brackets and plates only, which never go through a part, so a way through has none to draw.
- Whether the fastener's length is right for the stack is checked by the drilling rule (too short, comes through); the strength of the fastener in the part between is not checked.
