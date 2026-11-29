# 0222. A niche follows the appliance's front, and its sizes are key dimensions under one limits rule

- **Status:** Accepted, 2026-11-29
- **Code:** `utils/limits.ts` (`limitState`, `toleranceLimits`, `limitsText`); `utils/installation.ts` (`nicheAxes`, `installationCheck`, `nicheKeyDimensions`); `utils/keyDims.ts` (`keyDimensionCheck`, `keyDimensionChecks`, `KeyDimCheck.from`, `toleranceText`); `utils/release.ts` (`releaseSnapshot`); the card's `ApplianceInstallationFields`, the key dimension panel
- **Guard:** `tests/unit/niche-limits.test.mjs`, `tests/unit/appliance-installation.test.mjs`, `tests/e2e/160-model-truth.spec.ts`

## Context

Three things about an appliance's installation requirements ([decision 0137](0137-an-appliance-states-its-installation.md)) did not hold on a real plan:

- **The niche was read in the room's axes:** its width along x, its depth along z from the part at −z. An appliance whose front faces +x or −x (a run along a side wall) could state neither, and one facing −z got its depth from the wrong side.
- **A connection zone ignored cut-outs.** A back panel with a cut-out over the socket was reported as reaching into the socket's zone, although the cut-out is what frees it.
- **Two systems for limits.** A niche size and a key dimension ([decision 0102](0102-a-key-dimension-is-an-annotation-checked-against-the-model.md)) are the same thing — a distance between faces of parts that must lie within limits — but each had its own judgement, and a niche size showed only in the appliance's card: on no drawing, at no assembly step, in no release.

## Decision

- **The niche follows the appliance's front** (`Board.front`, or its assembly's): its width across the front, its depth from the part behind the appliance to the frontmost front face of the parts beside it. A part that states no front is read as before (+z). Sides of gaps, zones and fixings stay in the room's axes.
- **A cut-out frees a zone.** A part that reaches into a connection zone does not block it where the zone, as far as it crosses the part, lies inside the part's cut-outs (a round hole as its circle, cut-outs side by side as one opening). The check names such a part as "free: cut-out in …".
- **One limits rule.** `utils/limits.ts` holds the one type (a smallest and a largest value, either may be missing), the one judgement and the one way to write limits. A key dimension's target with its tolerance and a niche's range are both judged there; a value that cannot be measured, or limits not given, is "not known".
- **A niche size is a key dimension the appliance states.** `keyDimensionChecks` lists, after the project's stated key dimensions and numbered on, one key dimension per niche size of every appliance that counts: between the faces the niche is measured between, with the appliance's limits (which may be open on one side: "≥ 590"), its source, and the step that installs the appliance as the step it is checked at. So it shows wherever key dimensions do — in 3D, on the shop drawings of the parts it lies between, in the step panel and the instruction, in the list of findings — with no second view to build.
- **Derived, never stored.** The limits have one place, the appliance's installation requirements. The derived key dimensions are not in `Project.keyDimensions`, cannot be edited or deleted in the key dimension list (they are edited on the appliance), and carry `from` to say so.
- **A release holds them.** A release's fingerprint of the key dimensions includes the niche limits of the appliances that count, since the drawings now print them.

## Consequences

- An appliance that states a front other than +z, and a niche width or depth, is now measured along other axes than before; the card says along which. A zone a cut-out frees no longer reports the part.
- A niche out of its limits is one finding, a key dimension's; the installation finding keeps gaps, zones and fixings.
- A project released before this change that has an appliance with a niche reads as changed in its key dimensions once: its drawings gained lines.
- A niche height measured from the floor names the appliance's own bottom face as its lower end, the floor being no part.
- Not built: the room's walls as niche sides, the appliance's fixing joints generated from its fixing sides, gaps, zones and fixing sides at the assembly step and in the workshop documents, a compensating part for a niche size, a stated key dimension with a limit on one side only.
