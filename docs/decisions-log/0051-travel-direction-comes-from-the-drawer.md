# 0051. A drawer pulls out along the depth of the part that carries its runner; two checks, in use and when put in

- **Status:** Accepted, 2026-11-28. Superseded in part by [0302](0302-a-drawer-pulls-out-toward-its-front.md): a part that states a front, or whose assembly states one, pulls out toward it; only without a front along its own depth axis.
- **Code:** `utils/drawerTravel.ts` (`drawerMotion`, `depthAxisOf`, `pulledOutCheck`, `insertionCheck`, `shiftedCollisions`), shown in `components/panels/DrawerTravelCheck.tsx`
- **Guard:** `tests/unit/drawer-travel.test.mjs`, `tests/e2e/71-drawer-travel.spec.ts`

## Context

Collisions were looked for in the closed state only (`utils/collision.ts` `detectCollisions3D`). A drawer that runs into a post when pulled out, or into the back panel when push-to-open presses it in, showed nothing. Spec [04](../specs/04-drawer-runners.md) left open where the direction of travel comes from: derived from the drawer front, or stated on the runner's joint. The fork's review added that pulling a drawer out in use and putting it in during assembly meet different obstacles.

## Decision

- **Derived, not stored.** The part that carries the runner pulls out along its own depth axis (local +z), towards the far end, turned with the part. Without a runner on the drawer's parts, the first part with the role drawer box decides, else the first part. On an unturned box this is +z, the room's front, where the drawer generator puts the front ([file format](../dev/file-format.md#units-axes-and-conventions)). No field is added; the panel names the axis it used.
- **Unknown is not checked.** A part turned so that this axis is not level and along x or z gives no direction. The check is then not made, and the panel says so. It never reports "nothing in the way".
- **Which parts move.** One selected part stands for its whole assembly, so a box and its front stored together move together ([decision 0014](0014-one-report-per-contact.md) treats them as one part too). Several selected parts move as they are. The panel lists what moves.
- **The same collision rule.** The check only moves parts and asks `detectCollisions3D` (overlap beyond touching, cutouts and grooves excepted). At 0 travel the answer is exactly today's list. The positions are closer together than the thinnest moving part is long along the axis, so no part is passed over.
- **Travel.** The runner's nominal length, taken as full extension, else the drawer's own length; it can be typed.
- **Two checks.** *In use:* every part that counts, from pushed in by the runner's push-to-open gap to pulled out by the travel. *Put in (assembly):* only the parts installed up to the drawer's step stand in the way, and only its parts installed by then move. The drawer's step is the first that holds one of its parts. Without steps there is no order to check against, and the panel says so.

## Consequences

- A drawer in a cabinet turned by 90° pulls out along x, as its box does. A drawer whose box is stored unturned inside a turned cabinet would pull out along +z; the panel shows the axis, so this can be seen.
- Handles and hardware are not bodies, the box is not lifted off its runners, and a runner whose travel is shorter than its nominal length is checked further than it moves. The last of these reports more hits, never fewer.
- The bridged gap stays as the statics has it ([0052](0052-a-runner-is-no-support.md)). The travel is not bound to a joint.
