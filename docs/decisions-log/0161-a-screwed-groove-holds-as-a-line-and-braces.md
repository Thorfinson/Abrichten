# 0161. A groove engaged and screwed holds an end as the groove alone does, as a line; the screws make the difference where it is known

- **Status:** Accepted, 2026-11-29
- **Code:** `services/static-fe.ts` (an end or a joint line holds as a hinge first, `JointMode`), `services/static-sim.ts` (`jointHolds`, `bracesAcross`, `PairJoints.pullsAcross`)
- **Guard:** `tests/unit/sim-joints.test.mjs` ("R06")

## Context

Review point R06 on the contact reports: "engaged and screwed" is stiffer than the groove alone; a board screwed at one end becomes a clamped cantilever; a dado held at zero engagement; a ventilation gap is not shown. The last two are settled (a dado holds only where its groove is deeper than 1 mm, decision [0090](0090-one-groove-depth-in-the-statics.md); a cantilever on its joints is marked unsure, decision [0027](0027-joints-hinge-first-the-pull-is-shown.md)).

## Decision

- **No rotational stiffness without a number for it.** A shelf in a dado, with or without screws, holds at its end as a line: a hinge that pushes and, with fasteners, pulls. How much a screwed groove resists turning depends on the fit of the groove, the screws' withdrawal from end grain and the glue, for which no source gives a stiffness; a clamp would be a guess in the favourable direction for the shelf's span and sag. As a hinge the span is checked on the safe side: the sag and the moment in the middle are those of a simply supported shelf.
- **Where the screws do differ, they count:** a dado with fasteners holds a pull and braces its host against buckling; the groove alone holds what is let into it and does not brace the host (decision [0165](0165-a-joint-braces-only-in-the-direction-it-holds.md)). A part held only at one end, by a groove or screws, hangs as a cantilever on its joint and is unsure (decision 0027).
- **A ventilation gap is air that is meant.** A gap behind a shelf or beside an appliance wider than 5 mm is "apart" in the statics: no support, no air note, no contact report, as it should be for air that carries nothing on purpose. An appliance's required ventilation gaps are its installation requirements, checked against the furniture around it (decision [0137](0137-an-appliance-states-its-installation.md)); the statics says nothing of them.

## Consequences

- A screwed groove that in truth holds part of the end moment gives the shelf less sag than computed: the result errs on the safe side. The moment it would put into the side panel is not computed; loads across a standing panel are not checked anyway.
- A gap between 0.5 and 5 mm is still air the statics reports ([decision 0006](0006-air-counts-only-when-explained.md)), whatever it is meant for.
