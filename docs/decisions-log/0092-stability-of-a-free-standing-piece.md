# 0092. Whether a free-standing piece tips is estimated about the sides of its footprint, against a stated outside load

- **Status:** Accepted, 2026-11-29
- **Code:** `utils/stability.ts` (`pieceStability`, `DEFAULT_OUTSIDE_LOAD`, `STABILITY_REQUIRED`), `services/static-sim.ts` (`stabilityParts`, `StaticSimulation.stability`, `SimulationOptions.outsideLoad`), the words `services/contactText.ts` (`stabilityLines`), shown in `components/panels/StaticSummaryPanel.tsx` and `services/chat.ts`
- **Guard:** `tests/unit/stability.test.mjs`

## Context

The check said in every result "not checked: tipping of the whole piece". A tall shelf unit with a heavy top reaching forward, or a narrow unit someone leans on, could read all ok. There was no weight of the whole piece, no centre of gravity and no tipping edge anywhere in the code.

## Decision

- **A piece** is what holds together: parts that rest on each other or are held by a joint that holds and connects, down to what stands on the floor. A part with no support that lies in a piece is counted where it lies, and makes the piece uncertain. Two units standing side by side without a joint are two pieces. A piece that only a wall fixing holds (no part on the floor) is not free-standing and is listed as hung on the wall.
- **Its weight and centre of gravity:** every part's weight at the middle of its box, empty (own weights) and loaded (with the payload and placed loads the statics puts on it). The worse of the two counts in each direction.
- **Its tipping edges** are the four sides of the extent of what stands on the floor (front is the largest z, as in the room). Tipping over a corner of an irregular footprint is not checked.
- **The safety factor** per direction is the moment that holds the piece (its weight times the distance of its centre of gravity inside the edge, plus the pull of its wall fixings on the side facing away from that direction, pieces × capacity, at their height above the floor) over the moment that tips it (a vertical load at the piece's furthest point beyond the edge, a horizontal push at worktop height, and its own weight where its centre of gravity lies beyond the edge).
- **The outside load**, configurable (`SimulationOptions.outsideLoad`), defaults to 27.2 kg vertical and 4.5 kg-force horizontal at 900 mm. The two forces are those of the US safety standard for clothing storage units, 16 CFR part 1261 (which makes ASTM F2057-23 mandatory): a 60 lb test weight, the weight of a child, on the door or drawer most likely to tip the unit, and a 10 lbf force at the highest handhold, as summarised by the CPSC ("Clothing Storage Units" FAQ) and Intertek (insight bulletin 1350, 2023); the standard itself was not read. The 900 mm worktop height is an assumption. An adult leaning on a worktop pushes more; the numbers are stated with every result so they can be judged.
- **The rating:** ok from a factor of 1.5 / 0.9 ≈ 1.67 (EN 1990, Table A1.2(A), static equilibrium: a stabilising permanent action at 0.9, a destabilising variable action at 1.5), marginal from 1, tips below 1. Without an outside load the piece stands, or tips on its own when its centre of gravity lies beyond an edge by more than its wall fixings hold.
- **Never a false ok.** A piece with a part that has no support, is not checked, has no known weight, is turned at an angle, or hangs on a wall fixing is uncertain: a direction that would be ok reads "uncertain", with the parts named. A direction that only a wall fixing of unknown capacity could hold is "held", not rated.
- **One place, one set of words:** the result is on the simulation (`StaticSimulation.stability`), so the window, the AI context and a script read the same, and `stabilityLines` words it for both.

## Consequences

- The summary and the AI context give, per piece, its weight, centre of gravity, footprint, the factor per direction and why it is uncertain. The limits line no longer says that tipping is not checked, only over a corner, with doors or drawers open, and by sliding.
- Open doors and drawers are not modelled, so the case the clothing-storage rule tests (the weight on an open drawer) is approximated by the load at the piece's furthest point as drawn. Sliding, the floor (soft or uneven), impact and racking are not checked.
- The outside load cannot be set in the window yet; the statics view can offer it.
