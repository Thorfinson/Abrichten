# 0437. A drawer box goes in as one

- **Status:** Accepted, 2026-12-02. Adds to [0339](0339-a-part-is-never-installed-after-a-part-that-rests-on-it.md) (parts glued into one piece go in together) and builds part of what [0337](0337-a-suggestion-is-measured-by-the-apps-own-checks-and-names-its-steps-by-what-they-install.md) left out: parts that go in together as one unit, a drawer box put together on the bench.
- **Code:** `utils/assemblySteps.ts` (`supportGraph`, which reads `RunnerStatic.parts` from the run the graph is read from, `supportStatics`); which parts are one box stays the statics' own reading (`services/static-sim.ts` `bindRunners`)
- **Guard:** `tests/unit/order-drawer-box.test.mjs`

## Context

The suggested order follows what carries what, as the statics finds it ([decision 0336](0336-the-suggested-order-keeps-a-kind-of-work-together-and-does-not-depend-on-what-the-statics-can-rate.md)). The statics hangs a drawer box on its runner pair ([decision 0121](0121-a-runner-pair-carries-its-drawer.md)), each part of the box on the side of its own runner. In the support graph, a box side therefore needed only the carcass side beside it, and the bottom, front and back pieces needed the box's sides. The suggestion puts in the parts of a group that can go in at that moment. Where the two carcass sides came in at different steps, the box side beside the first one went into a step of its own, held by nothing of its box. The build states then asked for a temporary support for it until the rest of the box came.

Invented: a carcass whose right side stands on the floor and whose left side stands on a base block of no role, a later kind of work; a drawer box between them, its runner pair entered on its left side. The order put the right side of the box in a step after the right carcass side and the rest of the box after the block and the left carcass side. Three steps needed a support for that box side.

A larger model shows how such a split can come about. A batten glued to a second one lay in the path of the tool for a joint inside another drawer box. The batten waited for that joint and took its glued partner with it (decision 0339). The drawer step then came while one carcass side of a drawer was not in yet.

## Decision

- **The parts of one drawer box go in together.** In the support graph each part of the box needs the others, as parts glued into one piece do (`builtAsOne`, decision 0339). The box goes in in one step, once every part that carries one of its parts is in: the carcass sides of both its runners.
- **Which parts are one box is the statics' reading,** read from the run the graph is read from. They are the drawer-box parts that touch the part with the runner, and those that touch them, in its assembly, and never another part with a runner (`bindRunners`, `RunnerStatic.parts`). This holds also where the pair does not find its sides: the box is still one piece.
- **The drawer front is not part of the box.** Its role is a front, and it goes in with the fronts.

## Consequences

- An order that split a box now keeps it in one step. The step after which a box side hung on nothing until the rest of its box came is gone. The published example's suggested order does not change, because its boxes already went in one step.
- A box can go in later than one of its sides could: it waits for the last carcass side its runners need.
- Not built: the reach of a box's own joints is still asked in the piece, one joint at a time (decision 0337). A part in the path of the tool for a joint inside a box waits for that joint, though the box is screwed together on the bench.
