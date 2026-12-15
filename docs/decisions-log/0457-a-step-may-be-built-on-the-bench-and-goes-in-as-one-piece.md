# 0457. A step may be built on the bench, and goes in as one piece

- **Status:** Accepted, 2026-12-15. Builds on [0455](0455-a-glued-piece-is-made-on-the-bench-and-goes-in-as-one.md), [0031](0031-a-fastener-needs-a-free-tool-path.md), [0141](0141-a-part-must-come-in-along-a-straight-way.md), [0351](0351-a-steps-parts-move-into-place-along-the-way-the-check-found.md) and [0437](0437-a-drawer-box-goes-in-as-one.md). Closes "parts put in together as one unit", which 0141 and 0351 left open.
- **Code:** `src/renderer/src/utils/stepPieces.ts` (`stepPieces`), `types/furniture.ts` (`AssemblyStep.bench`), `utils/insertionWays.ts` (`insertionOf`), `utils/drillingReach.ts` (`reachProblems`), `utils/stepFixings.ts` (`Fixing.bench`, `fixingPlay`), `utils/stepMotion.ts` (`stepMotion`), `utils/assemblyInstructions.ts` (`pieceLines`), `store/useProjectStore.ts` (`setAssemblyStepBench`), `components/views3d/StepFixings3D.tsx`
- **Guard:** `tests/unit/step-pieces.test.mjs`

## Context

A carpenter screws a frame together lying on the floor, then stands it up. The order could only say that its parts go in at one step. So the checks judged each of them at its final place: a screw from below through a sill into a post was "out of reach", because the rail the sill lies on was already there, and the same for every angle under a rail. An order that is good practice read as full of faults, and the step view drove the screws through the parts below.

## Decision

- **A step may say that it is built on the bench** (`bench: true`). The parts joined to each other by the joints made in it are one piece; a step may hold several. Parts glued along their length are one piece in every step (0455). `stepPieces` is the one place for what goes in as one.
- **The insertion check asks the piece as a whole**: a way is free where it is free for each of its parts, and they are not in each other's way.
- **The reach of the tool is asked with only the piece around it** for a joint within the piece, and for the screws of an angle or plate that go into a part of the step: the angle is on the piece when it goes in. Its screws into what already stands are asked where it stands, as before.
- **The step view shows it in that order**: the piece stands out on its way, its angles come on and its screws are driven, then it moves in as one; then what fastens it is driven.
- **It is part of the order**: changing it takes a confirmation of the order back (0338), and the step panel and the print say which parts are put together first.

## Consequences

- The app does not decide what is built on the bench: the suggested order marks no step.
- Whether the bench is big enough, the piece's weight and how it is stood up are not checked beyond what the crew line of the step says.
- The build state of a step is still the finished step: how the piece stands while it lies on the bench is no state of the plan.
