# 0009. The same project gives the same statics, and the check says where they cannot hold

- **Status:** Accepted. Superseded in part by [0025](0025-loops-are-closed.md): loops are closed by repeated passes, and the worse of the two orders is shown.
- **Code:** `services/static-sim.ts` (`simulateStatics`), `services/static-fe.ts`
- **Guard:** `tests/unit/statics-selfcheck.test.mjs`
- **Model sheet:** [statics-self-check.md](../dev/model/statics-self-check.md)

## Context

In a real project, reversing the order of the boards in the file changed the result of more than half of the boards; a post flipped between ok and critical. Earlier runs changed later ones as well. The load is passed from board to board in a fixed order, so where boards carry each other in a loop, the loop has to be broken somewhere and load can get lost there.

## Decision

- The result does not depend on the order in the file or on earlier runs. Ties in the order of computation follow the board id, every list a board brings is ordered by id, the standing boards are found in rounds, and the contact solver starts fresh every time.
- Every run checks its balance: what goes in (own weight, payload, placed loads) equals what reaches the floor, plus what was lost in loops, plus what stays in boards with no way down.
- When load is lost, the overview, the legend and the AI say so („Unsicher: … kg kommen nicht am Boden an“, uncertain: … kg do not reach the floor).
- The run is made twice, breaking each loop the other way. Boards that lost or missed load in a loop, or whose result differs between the two runs, are marked "unsicher" (uncertain) with the reason, also when they are rated ok.

## Consequences

- Reversing the board order now changes 0 boards.
- The check takes longer: about 0.3 s instead of 0.17 s from scratch.
- This is an emergency brake, not a better model: payload on every lying piece, no tipping, no bracing are unchanged. Solving the furniture as a whole is still to come.
