# 0140. The suggested order follows what carries what; the part roles only break ties

- **Status:** Accepted, 2026-11-29. Superseded in part by [0336](0336-the-suggested-order-keeps-a-kind-of-work-together-and-does-not-depend-on-what-the-statics-can-rate.md): what carries what is read from geometry and joints, not from the forces of the statics; a kind of work is kept together instead of the first group in the order of the roles always going first; a loop of carriers goes in with its kind. Superseded in part by [0339](0339-a-part-is-never-installed-after-a-part-that-rests-on-it.md): a part waits for everything it rests on, also what it is not fastened to (a top screwed to its sides goes in after a back panel whose edge it lies on).
- **Code:** `utils/assemblySteps.ts` (`supportGraph`, `finishedStatics`, `suggestSteps` with `SuggestOptions`), `utils/buildStates.ts` (`finishedState` reads the same run)
- **Guard:** `tests/unit/assembly-order.test.mjs`, `tests/unit/assembly-steps.test.mjs`

## Context

The suggested order was one step per part role in a fixed order: substructure (bay by bay), back panels, carcass, end panels, worktop, appliances, drawer boxes, fronts, plinth. On a kitchen run built on a frame that stands on a plinth, the plinth came last, so every step before it put the frame on nothing: each of them needed a temporary support, and the build-state check ([decision 0093](0093-each-step-is-checked-as-built.md)) said so at nearly every step. The roles say what a part is, not what it stands on. The reach check and the build-state check only judge the steps they are given, so a poor suggestion made both look worse than the piece is.

## Decision

- **The support graph.** What a part rests on or hangs from is read from the statics of the finished piece, computed empty as the build states compute it (`finishedStatics`): every part it hands a force to, pushing or pulling. Where it is fastened to some of those (a joint that counts), it needs only the fastened ones: a top screwed to its sides that also rests on the edge of the back panel goes in with the sides. A part the statics finds no support for (a front on hinges, a drawer box on runners, [decision 0052](0052-a-runner-is-no-support.md)) hangs on the parts it is joined to, unless those hang on it. The floor and a wall are no part.
- **Bottom-up.** A step installs only parts whose every carrier is installed before or in the same step. So what stands on the floor goes first, then what rests on or hangs from what is already there.
- **The roles break ties.** Among the parts that can go in, the groups come in the order: plinth, substructure (one step, per assembly, or bay by bay as before), back panels, the carcass of each assembly — without a substructure the carcasses before the back panels fixed to them —, then end panels and covers, worktop, appliances, drawer boxes, fronts, and parts without a role per assembly. A group whose parts cannot all go in yet is split: what can go in now, the rest once its carriers are there.
- **Loops.** Where carriers wait on each other across groups, the first group takes every part it needs with it, so nothing is installed before what carries it.
- **Suggest from here.** The steps before the shown one can be kept (`keep`); their parts count as installed and only the rest is suggested again.

## Consequences

- On a frame-on-plinth kitchen the plinth is the first step and no step needs a temporary support unless the geometry asks for one; a cabinet standing on the worktop comes after the worktop, whatever its role.
- The suggestion costs one run of the statics (the step panel hands in the run it already has).
- A part the statics cannot rate (no material) has no carriers but its joints; a piece that tips while it is half built (an L of one side and a bottom) is still found only by the build-state check, which the suggestion does not run.
- The roles still name the steps; a part without a role goes with the other parts without a role of its assembly.
