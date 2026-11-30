# 0302. A drawer pulls out toward the front its part or its assembly states; only without one along the part's depth

- **Status:** Accepted, 2026-11-30. Supersedes in part [0051](0051-travel-direction-comes-from-the-drawer.md) (the direction of travel from the part's depth axis) and adds to [0121](0121-a-runner-pair-carries-its-drawer.md) (the box runs along that direction).
- **Code:** `utils/pullOut.ts` (`pullOutAxis`, `TravelAxis`), read by `services/static-sim.ts` (`bindRunners`) and `utils/drawerTravel.ts` (`drawerMotion`, `depthAxisOf`; the parts with their assembly's front, `utils/partFront` `withFronts`)
- **Guard:** `tests/unit/pull-out-front.test.mjs`, `tests/unit/sim-spec10.test.mjs` (S50), `tests/unit/sim-runners.test.mjs`, `tests/unit/drawer-travel.test.mjs`

## Context

A drawer pulled out along the depth axis of the part that carries its runner (decision 0051), in the statics' runner pair (decision 0121) and in the pulled-out check alike. That holds for the drawer generator's boxes, whose sides have their depth along the travel. A box drawn by hand in a run along a side wall, its front toward +x, has its sides drawn with their length along x and their thickness along z: the travel was taken along z, across the drawer. The runner then found no part beside the box ("runner: no part stands beside the drawer … it carries nothing"), and the box sides, its bottom, its front and back pieces and the front on it were without support or had their load path end in the box ([S50](../known-defects.md), a requirement point of [spec 04](../specs/04-drawer-runners.md)). The model said where the drawer faces — its assembly's front ([decision 0131](0131-the-part-front-names-its-edges.md)) — and the check did not read it, as the niche did not before [decision 0222](0222-a-niche-follows-the-appliances-front-and-its-sizes-are-key-dimensions.md).

## Decision

- **Toward the front.** The part that carries the runner pulls out toward the front it states, or its assembly states (`Board.front`, `Assembly.front`, inherited down the tree), whichever of its sizes runs that way. A part with a front that is turned by other than 90° steps has no level axis to run along: not known (`noAxis`), whatever the front says.
- **Without a front, as before.** A part that states no front, and whose assembly states none, pulls out along its own depth axis toward its far end, turned with the part (decision 0051): +z on an unturned box.
- **One rule.** `utils/pullOut` `pullOutAxis` is the one place; the statics' runner pair and the pulled-out check read it, and the pulled-out check reads the parts with their assembly's front as the statics does.
- **How a pair is stated** is unchanged (decision 0121): one entry of a runner item (category slides) on one part of the box, its quantity the number of pairs; the box is that part and the drawer-box parts it touches in its assembly.

## Consequences

- A drawer in an assembly that states a front other than +z and whose box is drawn unturned now runs toward that front: its runner pair is bound to the parts beside it across that way, and the box is carried where it was "unsupported". The pulled-out check moves it that way too. A project whose drawers face +z, or that states no fronts, reads as before.
- A part that states a front contrary to the way its drawer really runs now runs the stated way; the front is what the model says the drawer faces.
- Not built, as before: a drawer pulled out (the cantilever on the extended runner), the runner's own fixing.
