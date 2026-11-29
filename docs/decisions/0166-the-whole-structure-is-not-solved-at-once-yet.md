# 0166. The whole structure is not solved at once yet; each part is solved alone on rigid supports

- **Status:** Accepted, 2026-11-29
- **Code:** `services/static-sim.ts` (`simulateOnce`, `loopPasses`, the per-part solve `solveMember`), `services/static-fe.ts`
- **Guard:** `tests/unit/statics-selfcheck.test.mjs`, `tests/unit/statics-balance.test.mjs` (the balance closes on 400 random models), `tests/unit/sim-mesh.test.mjs`

## Context

The backlog item "Solve the whole structure at once" proposed two stages: the forces of the whole piece together, every part a rigid body, contacts that only push and joints that hold both ways; then each part's finite-element check with those forces. It was to remove the load lost in loops ([S2](../known-defects.md)) and the false alarm of S14. A prototype in the fork matched the app on a simple, determinate shelf and was never checked a second time; it is not in this repository.

## Decision

Not built in this wave, for these reasons:

- **What it was to fix is fixed otherwise.** Loops are closed by repeated passes, and the load balance closes, also on 400 random models (decisions [0025](0025-loops-are-closed.md), [0122](0122-a-pull-is-handed-on-only-where-it-is-held.md)). The S14 alarm was the grid of one post under a narrow bearing, not the load split (`rowSnap`, `loadNodes`, `bearingOnTop` in `services/static-fe.ts`, this wave).
- **Rigid bodies do not tell how a load splits.** A frame of posts and rails carrying each other is statically indeterminate: how much each post gets depends on the bending of the beams and the give of the joints. Rigid bodies on contact springs replace that by the stiffness chosen for the springs; the split would look exact without being more true than the per-part solve with its stated estimate.
- **It needs a model the app does not have:** a three-dimensional frame or shell model of the whole piece (every part a beam or shell with its own stiffness), joints as springs with a stated stiffness (EN 1995-1-1 gives a slip modulus for dowel-type fasteners, K_ser = ρ_m^1.5 · d / 23 per shear plane, which would be a source; glue lines, grooves and fittings have none), contacts that only push in three dimensions solved by an active set with a guaranteed end, and a sparse solver for thousands of unknowns (the band solver handles one part of a few hundred elements). Then the per-part check would have to take those forces in at the real contact areas.

## Consequences

- Every part is still solved alone on rigid supports; how a load splits between two carriers is an estimate, said in the limits. Frames are a hint; what matters is to be calculated by hand.
- The backlog item stays open with what it needs. Size: L, a spec of its own (the 3D model, the joint stiffnesses with sources, the solver, and a comparison with the per-part solve on test frames).
