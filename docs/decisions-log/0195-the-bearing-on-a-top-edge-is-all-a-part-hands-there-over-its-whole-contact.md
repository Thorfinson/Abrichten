# 0195. The bearing on a standing board's top is all a part hands there, over its whole contact

- **Status:** Accepted, 2026-11-29. Corrects the third rule of [0168](0168-a-narrow-load-is-read-as-it-spreads.md) (what rests on the top edge is checked for its bearing).
- **Code:** `services/static-fe.ts` (`bearingOnTop`, `EnteringLoad.contact`), `services/static-sim.ts` (`fromFe` hands the support's region with every piece; `memberKey`)
- **Guard:** `tests/unit/sim-order.test.mjs` ("S52"), `tests/unit/sim-mesh.test.mjs` ("S14", unchanged)

## Context

Decision 0168 gave a standing board a bearing check for what rests on its top edge: "what it hands down over the area it bears on", meant not to depend on the grid. It took the area from the pieces a part hands on: each reaction of the giver's own solution with the patch of the node it sits at, and only the pieces that press.

That is the contact's area where the contact itself is narrow (a beam on a strip 2 mm wide of a post top, the case it was built for). It is not where the giver touches a wider area and its own solution, on rigid supports, puts the load at one node of it:

- a sill lying along one batten and a little way onto the end of another leans on the corner node of that end: its load was read on that node's patch, a few millimetres each way, instead of on the whole overlap;
- a part held on the edge by its row of screws hands a couple, a push at one node beside pulls at the next: the push alone was read as bearing, on that node's patch.

On an invented plinth frame of some 15 kg (`tests/unit/sim-order.test.mjs`) the end of a ring batten read critical, 187 %, in one processing order of a loop and 3 % in the other; on a large real frame two ring battens read several hundred per cent that had been ok before 0168, and a strip standing on the floor moved between far over 100 % and 1 % when parts elsewhere changed what a sill handed it ([S52](../known-defects.md)). The piece's size follows the giver's grid, so the value depended on a grid after all.

## Decision

- **All a part hands on the top edge, over the whole region it touches the edge in.** Per giver, the pieces at the top edge are added up, pushes and pulls alike; what is left, if it presses, bears on the region of the giver's support there (the overlap of the two parts, or the joint's region), counted once however many pieces lie in it. That is the bearing a hand calculation takes: force over contact area.
- **Every piece carries its region.** A force handed from one part to the next names the whole region of the support it comes from (`EnteringLoad.contact`). A region that is a line or a point (an end, a pin) has no area: then the piece's own patch counts, as before.
- **A couple is no bearing.** How the pressure lies inside a contact, and what a clamped joint does to the edge it is screwed on, is not checked; the parts concerned say so ("hangs as a cantilever", "carries a cantilever", [decision 0027](0027-joints-hinge-first-the-pull-is-shown.md)).
- The stresses of the board itself still come from the pieces where they enter, read as they spread (0168, unchanged).

## Consequences

- A narrow contact reads as before: the beam on 2 mm of a post top bears 97 %, whatever the grid.
- A wide contact a part leans on at one edge reads its mean pressure, less than the pressure at that edge. This errs to the favourable side where a part really tips onto an edge; the check has no way to tell that from the artefact, and says nowhere that a contact's pressure is proven ([decision 0162](0162-each-support-says-how-its-capacity-is-known.md): "assumed: the pressure across the contact is not checked").
- **Still open:** the two processing orders of a loop can still give different loads for a part (here 15 % and 3 %); the part then shows the worse and says "depends on how a loop is broken" ([decision 0025](0025-loops-are-closed.md)). Where the two differ by a multiple, "not known" would be the more honest answer than the worse as a rating; that is a requirement point of [spec 10](../specs/10-bracing-joints-loads.md), not built.
