# 0061. A part without a usable grain direction is computed both ways, and rated only where both agree

- **Status:** Accepted, 2026-11-28
- **Code:** `services/static-sim.ts` (`grainWays`, `layerResult`, `BoardStatic.notChecked` reason `grain`), `utils/grainUse.ts` (`grainUse`), `services/static-fe.ts` (`plateRigidityEitherWay`), `services/contactText.ts` (`notCheckedText`)
- **Guard:** `tests/unit/sim-grain.test.mjs`

## Context

A solid-wood part without a grain direction was solved as if it had the stiffness and strength along the grain in every direction, the most favourable case, and nothing said so. A beech shelf with its grain across the span is critical, the same shelf without a direction was "ok". The same would have held for plywood and OSB once they have values across ([decision 0060](0060-values-along-and-across-the-grain.md)). A direction set along the thickness (from a file, or after the part was resized) was treated the same way.

## Decision

- A part of a direction-dependent material (`grainDependent`) whose direction is missing, or lies along its thickness (its smallest size, about which the statics bends it), is computed twice: with its grain along one axis of its plane and along the other. For a lying part these are its two plan axes, for a standing part its horizontal axis and the height.
- Where both give the same rating, that rating holds whatever the direction, and the part keeps it, with the numbers of the worse way. A lightly loaded plywood shelf stays "ok".
- Where they differ, the rating depends on a direction the model does not have: the part is **not checked**, with the reason "no grain direction is set, and the rating depends on it (grain along 564 mm: ok; grain along 300 mm: critical)", or the same for a direction along the thickness. Its numbers, and the load it hands to what carries it, are those of the worse way, so nothing below it is computed too light. Its contact reports are "class unknown" with the reason that its grain direction is missing.
- A layer (a part bending with the board under it) without a usable direction is rated the same way, and stiffens that board only as much as its weaker way (`plateRigidityEitherWay`).
- A part that the check does not bend (on the floor, a block, without support, of an unknown material) is not computed twice.

## Consequences

- No part is "ok" because of a favourable direction it was never given. A solid-wood shelf without a direction is usually not checked until the direction is set; a birch plywood part mostly keeps its rating, since its two ways differ by about a third.
- Such parts cost a second finite-element solution.
- The numbers of a part without a direction are no longer those along the grain: a plywood shelf without a direction shows the sag of its grain across the span.
- The properties card offers only directions in the face, so a direction along the thickness comes from a file, a script or a resize; the cut list and the drawings already say "thickness?" for it, and the check now reports it too.
