# 0025. Loops are closed by repeated passes, and the worse order is shown

- **Status:** Accepted. Supersedes in part [0009](0009-same-input-same-statics.md) (load lost in loops; the first order shown). Superseded in part by [0311](0311-a-part-the-two-orders-of-a-loop-rate-differently-is-not-known.md): a part the two orders rate differently is not known, with both ratings; the worse is no longer its rating.
- **Code:** `services/static-sim.ts` (`loopPasses`, `simulateStatics`)
- **Guard:** `tests/unit/statics-selfcheck.test.mjs`
- **Model sheet:** [statics-self-check.md](../dev/model/statics-self-check.md)

## Context

Where boards carried each other in a loop, the loop was broken at one board and what had to go to a board already computed was lost: marked unsure, but short. The rating showed the first of the two processing orders, also when the second was worse, and the follow-on note marked every board down to the floor as unsure, however little was missing.

## Decision

- A pass that hands load to a board already computed is repeated; the next pass gives that load to the board from the start, until what goes round changes by less than 0.05 N. Then nothing is lost, and both orders agree.
- What goes round must at least halve with every pass. A pair whose loop does not settle, and two boards resting on each other's ends (who carries whom is not defined), keep their loss and stay unsure, as before.
- Where the two orders still differ, the worse one is shown, the other in the note, and the counts follow what is shown.
- A follow-on note needs at least 0.5 kg and 2 % of the board's load.

## Consequences

- Frames whose boards carry each other get their full load. The run takes a few passes more where loops exist.
