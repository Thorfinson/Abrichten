# 0122. A pull is handed on only where something holds it

- **Status:** Accepted, 2026-11-29
- **Code:** `services/static-sim.ts` (`simulateOnce`: the rounds over `Pass.unheld`, `UNHELD_N`, `MAX_PULL_ROUNDS`; `loopPasses`: the last pass feeds only loops that close; unsure reason `zug`), `services/static-fe.ts` (`ContactSupport.pushOnly`, `collectReactions` with `canPull`)
- **Guard:** `tests/unit/statics-balance.test.mjs` (a property test over 400 seeded random models)

## Context

The load balance is the self-check of a run: everything put in (`inN`) reaches the floor, a wall fixing, is lost in a loop (`droppedN`) or stays in a part without a way down (`stuckN`). On a real kitchen the "lost" load was negative, −21 to −37 kg at 0 kg payload: more reached the floor than was put in. Random models of touching boards and joints found three ways to make load from nowhere:

- **A pull nothing holds.** Fastened joints hand on push and pull (decision 0027). A plank screwed onto two rails with a load on its overhang pulls the far rail up. Where that rail stands loose on a block, nothing holds it down: it ended with less than nothing (−15 kg), and the push the plank gave the near rail was more than the plank weighs.
- **A pull through a contact.** A node held by a joint and by a contact beside it split its reaction evenly between both, so a pull went into a board the node only rests on.
- **A loop found not to settle in its last pass.** It kept the load it was fed there, which the giver no longer handed round.

## Decision

- **A pull goes to what can pull.** A node that pulls hands its pull only to the supports there that can pull (a joint; a base held by the carcass assumption), never to a board it only rests on.
- **What nothing holds down does not pull.** A part that would end with less than nothing and does not reach the floor or a wall, or a pull dropped in a loop that does not close, makes the joints that pulled on it press only (`ContactSupport.pushOnly`), and the run is made again, until no such pull is left (at most `MAX_PULL_ROUNDS` runs). The part that gave the pull is unsure `zug`: "its joint to … would have to pull, but nothing holds … down; computed with that joint pressing only". It may then tip or hang as a cantilever, which its rating says.
- **On the floor that is the carcass assumption.** A part on the floor pulled up by more than it weighs is computed as held down by the carcass, as before (unsure `kippen`); the floor's share is then less, and the balance still closes.
- **The last loop pass feeds only loops that close.** A pair found not to settle in it is passed once more without being fed.

## Consequences

- On every model the balance adds up, and neither the loss in loops nor what stays in parts without a way down is less than nothing; no more reaches the floor than goes in (guarded on 400 random models at 0 and 20 kg).
- A screwed overhang over a light or loose support is no longer held by a pull from nowhere; it is computed as it would act, and says so.
- A run with such a pull costs a few more passes. Whether a support that does pull (a screw into a fixed part) holds that pull is still not checked: the pull is shown (`BoardStatic.pulls`).
