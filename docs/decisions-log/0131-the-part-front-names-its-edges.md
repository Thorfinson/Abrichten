# 0131. Where a part's front faces names its edges and lays out its drawing

- **Status:** Accepted, 2026-11-29
- **Code:** `utils/partFront.ts` (`roomEnds`, `withFronts`, `boardWithFront`), `utils/cutoutPlace.ts` (`faceAxesInRoom`), `utils/faceDrawing.ts`, `utils/machiningFace.ts` (`faceRoomName`, `shownFace`), `services/boring-calc.ts` (`frontSideAsDrawn`), `utils/activeParts.ts` (`activeAssemblies`), `utils/roomChecks.ts` (`wallGaps`)
- **Guard:** `tests/unit/part-front.test.mjs`, `tests/e2e/111-part-front.spec.ts`

## Context

The names of a part's edges and faces ("E4 vorne", "Fläche links"), the way its drawing is laid out (a lying part from above with its back on top), and the front edge from which a runner's holes are measured all took the room's +z as every part's front. On a run of cabinets along the left wall, whose front faces +x, the front edge was called "rechts", the drawing lay sideways, and a runner on its side panels was "not drillable: the front edge cannot be told".

## Decision

- **A front per part or assembly.** An assembly may state where the front of its parts faces (`Assembly.front`: +z, −z, +x, −x), inherited by its sub-assemblies; a part may state its own (`Board.front`). Without either, +z, as before.
- **Names from the front.** For each room axis, the names of its two ends come from the front (`roomEnds`): with the front toward +x the larger x is "vorne", the smaller "hinten", and +z is "links" — left and right as seen from in front of the part. Every name of an edge, a face, a sheet side and a wall gap reads them.
- **The drawing follows.** A lying part is drawn from above with its left–right across the sheet and its back at the top; a standing part with its left (or back) on the left of the sheet. The face the drawing shows, and so which drillings and machining are "seen through", follows.
- **The front edge follows.** A runner's holes are measured from the edge named "vorne".
- **One resolution.** The outputs take their parts from `activeAssemblies`, which gives a part without its own front its assembly's (`withFronts`, the same objects when no assembly states one); the properties card, its editors and the hinge calculator resolve the selected part the same way (`boardWithFront`).
- **What stays in room axes.** Positions, stored places (`positionsFrom` "min"/"max"), room elements, key dimensions' faces (`+x` …) and a wall fixing's side stay in the room's axes; only their words follow the part.

## Consequences

- Files without the field are named, drawn and drilled exactly as before; an older build keeps the field unread.
- A release keeps the front with the edges ("Kanten"), only where one is set, so an older release still holds.
- Not modelled: a front at an angle (not one of the four directions).
