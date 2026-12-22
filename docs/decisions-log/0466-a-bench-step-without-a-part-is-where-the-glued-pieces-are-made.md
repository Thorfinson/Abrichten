# 0466. A bench step without a part is where the glued pieces are made

- **Status:** Accepted, 2026-12-17. Extends [0455](0455-a-glued-piece-is-made-on-the-bench-and-goes-in-as-one.md), [0457](0457-a-step-may-be-built-on-the-bench-and-goes-in-as-one-piece.md) and [0464](0464-a-bench-piece-is-shown-being-put-together.md). Superseded in part by [0472](0472-what-is-bought-as-one-piece-is-one-line-and-a-step-says-only-what-holds-for-it.md): the glued joints, and the hold point with them, belong to the step that glues.
- **Code:** `src/renderer/src/utils/assemblySteps.ts` (`gluedAt`, `partsAtStep`, `PlannedStep.glued`), `utils/stepMotion.ts` (`benchBuild`), `utils/assemblyInstructions.ts` (`glueLines`)
- **Guard:** `tests/unit/step-pieces.test.mjs`, `tests/e2e/292-step-motion.spec.ts`

## Context

Glue needs a day to set, so the first step of a frame of doubled battens is to glue all of them. A part is in one step only, the one that installs it, so such a step held no part: it was a text, and its picture was empty. Putting the parts into it would say that they are installed there, and every check of what stands, what is joined and what is in the way would be wrong.

## Decision

- **A step that is built on the bench and installs no part is where the glued pieces of the later steps are made.** These are the parts glued along their length (`builtAsOne`) that go in together at one later step. A piece whose parts go in at different steps is glued in place and does not count, nor do the plates of one bought profile. With several such steps a piece is made in the last one before it goes in.
- **The step shows them as its own**, each where it goes later: in the view, where the battens of each piece come onto each other one after the other, in the pictures and in the parts list of the print. Panel and print name each piece and the step it goes in at.
- **Nothing else changes.** Where a part is installed, what is joined and what every check says stay with the later step, and the steps between do not show the piece.

## Consequences

- No new field: the flag `bench` and an empty parts list say it. An older build shows the step empty, as before.
- The pieces stand where they go in the finished piece, not laid out on a bench.
- "Suggest an order" does not add such a step by itself.
