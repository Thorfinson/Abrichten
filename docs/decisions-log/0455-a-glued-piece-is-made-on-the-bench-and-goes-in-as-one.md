# 0455. A glued piece is made on the bench and goes in as one

- **Status:** Accepted, 2026-12-15. Builds on [0339](0339-a-part-is-never-installed-after-a-part-that-rests-on-it.md) (parts glued along their length go in one step), [0210](0210-the-suggested-order-reads-the-reach-of-the-tool.md) and [0454](0454-a-steps-screws-and-nails-are-drawn-where-the-drilling-list-places-them-and-driven-in-after-its-parts.md).
- **Code:** `src/renderer/src/utils/restingOn.ts` (`madeOnBench`), `utils/drillingReach.ts` (`reachProblems`), `utils/toolPath.ts` (`reachBlocks`), `utils/stepFixings.ts` (`Fixing.bench`, `fixingPlay`), `utils/stepPieces.ts`, `utils/stepMotion.ts` (`stepMotion`), `components/views3d/StepFixings3D.tsx`
- **Guard:** `tests/unit/step-fixings.test.mjs`

## Context

Two battens glued along their length, a doubled beam or a second layer, are one piece (`builtAsOne`, decision 0339), and the suggested order already put them in one step. But the checks treated the joint between them as if it were made where the piece is installed: a screw that presses the glue was "out of reach" because of parts around the finished place, and the step view drove it there. Nobody glues it there: the piece is glued and pressed on the bench, then installed.

## Decision

- **The joints between the parts of one glued piece are made on the bench** (`madeOnBench`), before the piece goes in. The reach of the tool is not asked of them, neither per step nor for the order the app suggests.
- **The step view does not drive them**: they come in with their piece, already in.
- **The parts of a glued piece move in together**: at the turn of the first of them, along the way of the first of them that has one.

## Consequences

- A step lists as "out of reach" only fasteners driven where the piece is installed.
- The step that installs the piece does not glue: it is no hold point ("cannot be undone") for that glue (`utils/buildStates.ts` `stepChecks`).
- What else is put together on the bench (a frame screwed together lying down, a drawer box) is one piece where its step says so ([0457](0457-a-step-may-be-built-on-the-bench-and-goes-in-as-one-piece.md)).
