# 0168. A standing board reads a narrow load as it spreads, and what rests on its top for its bearing

- **Status:** Accepted, 2026-11-29. Adds to [0120](0120-small-changes-give-small-changes.md) (small changes give small changes).
- **Code:** `services/static-fe.ts` (`rowSnap`, `THIN_ROW_SHARE`, `loadNodes`, `bearingOnTop` in `solveStandingWith`), `utils/fe/planeStress.ts` (`PlaneResult.centre`)
- **Guard:** `tests/unit/sim-mesh.test.mjs`

## Context

A post was shown as critical by its grid ([S14](../known-defects.md)): a beam bearing on a strip a few millimetres wide of the post's top, and a rail screwed to the post whose top ends a few millimetres below the post's top. The rail's load entered on a line just below the top, so the post's grid had a row a few millimetres high under the beam, and the corner stresses of those cells read the concentrated load several times over: 95 % with the rail 1 mm below the top, 370 % with it 5 mm below, the same forces. With no thin row the same narrow strip still read 76 % with a 40 mm row under it and 138 % with a 20 mm one: the stress at the corner of a cell next to a concentrated load grows without bound as the cell gets smaller.

## Decision

- **No thin row next to where load enters** (`rowSnap`): on a standing board's grid the outline and the lines where load enters (the strongest first) are lines; a height closer than half an element to one of them (a weaker load line, the edge of a support's region) is taken onto it. A load moved so moves by less than half an element along its own direction, which changes no force; cutout edges stay.
- **A narrow load is read as it spreads** (`loadNodes`): at a node where a load narrower than an element enters, the stresses are read between the cells' corners and their centres in proportion to the load's width (a point, such as a shelf pin, at the centres). A load spread over an element or more (a payload along a rail's top, a shelf's end along a side) is read at the corners, as before, where a beam's extreme fibre is.
- **What rests on the top edge is checked for its bearing** (`bearingOnTop`): what it hands down over the area it bears on, in compression against the strength along the board's height. This value does not depend on the grid: the beam on 2 mm of a 60 mm spruce post bears 12.2 N/mm² against 12.6, 97 %, whatever the rail.

## Consequences

- The post reads 98 % for the 2 mm strip, whatever the rail; with the strip 5 mm wide or more, the post's foot governs. Stresses right under a pin are lower than before (they were the grid's, not the pin's); the pins are compared with their capacity.
- Lying boards (plates) are not changed: their loads come in over areas, and the case was not found there.
