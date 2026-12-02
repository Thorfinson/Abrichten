# 0413. A load enters a part where it touches material, and what a part's solution hands on nowhere never reaches the floor

- **Status:** Accepted, 2026-12-02
- **Code:** `utils/fe/planeStress.ts` (`loadPieces`, read by `solvePlaneStress`); `services/static-sim.ts` (`balanceShare`, `Outcome.downN` set by `fromFe` and `rigidShare`, the unsure reason `verloren`); the words `sim.unsure.verloren`, `sim.balanceUnsure`, `services/chat.ts`
- **Guard:** `tests/unit/sim-notch-load.test.mjs`, `tests/unit/statics-balance.test.mjs`

## Context

A rail laid into notches at the tops of two posts rests on the notches' bottoms (known defect S15, fixed by `notchUnder`). An audit of the structural check on 2 Dec 2026 (finding C1) found that the posts counted the rail in their load but did not hand it on: the plane-stress model put a line load on the cells above its line, and dropped the pieces over cells that are a hole, so where the line is the bottom of a notch, all of it. Each post handed on its own weight only. Invented: 200 kg on such a rail, the posts standing on battens that span 800 mm: each batten read ok at 1.6 % with 1.1 kg; with the rail on top of shorter posts it carries 101 kg and is critical at 187 %. The load balance took what a part carries less what it hands to other parts, and sent the rest to the floor where the part stood on it: with the posts on the floor the balance closed, and nothing said that 200 kg had been lost.

## Decision

- **A line or point load enters the material where it touches it** (`loadPieces`). At the height of a hole, the cell under it in that column takes it on its top edge: a rail in a notch bears on the notch's bottom, whether its line is that bottom's grid line or lies a little above it. A load with no material under it in any of its columns goes to the nearest material as a point. The shares always add up to the whole load. (A lying part's plate already does this: a load over a cutout goes to the cells beside it.)
- **What a part's solution hands to the floor and a wall is what its solution hands there** (`Outcome.downN`: the reactions of a finite-element solution there; all of the load of a part that does not bend on the floor or a wall). What the part carries beyond everything its solution hands on, more than the noise of a solution (5 g), is lost: it is not sent to the floor, it counts in the balance as not reaching the floor ("… kg in parts without support or not handed on by a part's calculation"), and the part is unsure ("its own calculation hands on … kg less than it carries; what carries it is rated without that"). A part without a solution of its own that gives these (a lying part on the floor) hands the rest to where it stands, as before.

## Consequences

- A post or panel with a notch at its top hands on what lies in the notch, and what it stands on is rated with it. In the invented frame above the battens read critical at 187 %, as under shorter posts.
- A defect of the same kind in a later model shows as load that does not reach the floor, with the part that lost it named, never as a clean balance. The balance's words name both causes of load that stays in parts.
- Not built: the bearing of what lies in a notch on the notch's bottom is not rated (the bearing on a standing part's top edge reads only its top: [known defects](../known-defects.md) S69).
