# 0120. Small changes give small changes: a layer carries no moment at its own ends, and a joint's area presses only at its nodes

- **Status:** Accepted, 2026-11-29. Superseded in part by [0398](0398-a-part-bears-at-the-middle-of-what-it-rests-on-and-spans-between-those-middles.md): a joint's area that presses holds the nodes of its bearing (the middle of what the part rests on), not all of its nodes.
- **Code:** `services/static-fe.ts` (`layerShare`, `layerShareAlong`, `LAYER_TRANSFER_THICKNESSES`, `layerCurvature`, `hostMoments`, `layerField`; `isLine` and `acrossShare`, `BEAM_ACROSS_FROM` in `solveLyingWith`), `utils/fe/plate.ts` (`PlateResult.cornerK`), `services/static-sim.ts` (`layerResult`)
- **Guard:** `tests/unit/sim-smooth.test.mjs`

## Context

On a large real model, two stone worktop pieces glued onto a fibre cement underlay on a timber frame were shortened by a few millimetres each for their joint. One piece went from ok to several hundred per cent, and the underlay under it too, with the same forces and almost no sag. The same happens on an invented model of that construction (30 mm granite on a 12 mm underlay): 1 % to 41 % for a 1 mm shortening, falling again as the joint grows.

Two mechanisms were behind it, both in the finite-element model of a lying board:

- **The joint cell.** A layer (a lying board resting on another over most of its area) stiffened every cell whose middle it covered, fully, up to its edge. With a joint between two pieces the grid gets a cell a few millimetres wide that only the underlay stiffens, about 125 times softer than its neighbours. It bends that much more, and the curvature, averaged per node over the cells around it, was read by the stone as its own. Two pieces butted at 0 mm bent as one stone.
- **A joint's area held as a line.** In the contact mode, the first mode a joint is tried in, the whole region of a joint held its slopes both ways between held nodes. A board screwed onto a rail top or a post was clamped by a contact that only presses: the clamp hid the pull a lever needs, and the moment it held grew with the number of grid lines in the area.

## Decision

- **A layer's moment builds up from its free ends.** Over one layer thickness from each free end (`LAYER_TRANSFER_THICKNESSES`), the layer's rigidity rises from nothing to its full value. A cell gets the rigidity that bends as much as its stretch does, the harmonic mean over it, so a joint narrower than a cell, or one the grid merges away (lines closer than 1.5 mm), still counts. An edge of the layer on the board's own outline is no free end.
- **Each in its cells.** A layer takes the common curvature only from the cells it lies on (per cell corner, `PlateResult.cornerK`), weighted by its share there, and carries no moment across its own end. The board under it carries the moment there, of every layer that ends at that node (`hostMoments`). So a joint 0 mm and one 3 mm wide load the underlay alike, and a joint is a weak place of the underlay whatever its width.
- **A joint presses at its nodes.** While a joint only presses (contact mode, or a joint that may not pull, decision 0122), a line region stays a line and an area holds its nodes, as a resting contact does. In the fastened modes only the row of fasteners is a line, as before.
- **From a beam to a plate in proportion.** A lying board narrower than two thicknesses is a beam (its bending across is left out, as for a 40 × 60 timber); from two to four thicknesses its bending across counts in proportion to how far it is on the way, from four on fully. Before, a flat 20 mm cleat screwed at its edge went from 1 % at 77.5 mm wide to 172 % at 80 mm.

## Consequences

- A joint between two stone pieces over a thin underlay now shows as a load on the underlay, also where the pieces butt; the pieces themselves stay as low as one piece.
- A board screwed onto a rail or a post is a hinge there until its joints have to pull; a lever then pulls at the far support by the lever law.
- The transfer length is one layer thickness, a modelling choice: how fast a stone piece takes up its share depends on its bed (glue, cork), which the model does not have. Stiffness sharing between the layers beyond "the same curvature" (composite action through the glue) is still not modelled.
- Other thresholds still give steps: the contact limits (0.5 mm air, 5 mm explained, S9), and a span shorter than four thicknesses not being checked for deflection. They are listed in the [statics guide](../user/statics.md#limits).
