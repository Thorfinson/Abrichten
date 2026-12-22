# 0212. A step says what it builds on, how its parts come in, and when a prop can go

- **Status:** Accepted, 2026-11-29. Superseded in part by [0322](0322-a-steps-line-carries-its-parts-and-a-part-is-named-once.md): the way in reads "From above: …", one line per way, with the parts by their number. Superseded in part by [0472](0472-what-is-bought-as-one-piece-is-one-line-and-a-step-says-only-what-holds-for-it.md): a standing sheet fastened to one side only comes in from its free side; a part on slides, on shelf pins or on the wall is not only placed.
- **Code:** `utils/buildStates.ts` (`stepChecks` with `before`, the check items `earlier`, `placed`, `propFree`, `proppedIds`), `utils/insertionPaths.ts` (`wayIn`, `wayDirection`), `utils/insertionArrows.ts`, `utils/assemblyInstructions.ts` (`insertionWayLines`, `checkLines`, `stepChecksHtml`), `utils/assemblySnapshots.ts`, `utils/assemblyLinePictures.ts`, `components/panels/AssemblyModePanel.tsx`
- **Guard:** `tests/unit/assembly-step-form.test.mjs`, `tests/e2e/156-assembly-step-form.spec.ts`, `tests/unit/state-colors.test.mjs` (the instruction's print colours)

## Context

A step named its parts, its fasteners and what to check, and the build state said whether what stands after it stands on its own ([decision 0093](0093-each-step-is-checked-as-built.md)). Three things someone needs at the bench were missing. The step did not say what has to be finished before it. It named a temporary support when one was needed, with the step until which, but no step said "now it can go" — and a prop taken away a step early is how a half-built piece falls. And a part that is put up in one step but joined only in a later one looked like any other part. The insertion check ([decision 0141](0141-a-part-must-come-in-along-a-straight-way.md)) knew which ways a part can come in by and said only when none was left.

## Decision

- **Before.** A step names the earlier steps whose parts are joined in it ("done and checked before: step 2"). It is read from the joints the step makes, as "later steps fasten to parts of this step" is.
- **Only placed.** A part that has joints, none of which is made in its own step, is named as only placed, with the step that makes its first joint, and the advice to secure it until then. It asks for attention. A part without any joint is not named: nothing says it should be joined, and the build state says whether it stands.
- **The prop can go.** Where the build state of the step before asked a temporary support or a prop for a part (without support, load path open, in a piece that tips) and the build state after this step no longer does, the step says that the support can go after it. Nothing is said without both build states: the step panel computes the one before the shown step too, the printed instruction has all of them.
- **The way in, in words and as an arrow.** Each part of a step is given one of its free ways: from above where that is free (the part is lowered into place), else from the front, the left, the right, the back; a way that passes no part of its own step before one that does. The step lists its parts by that way. Its picture shows the same way as an arrow from outside to the part's face on that side, in the 3D pictures and the line pictures from one computation; more than three parts with one way share one arrow, and a part without a free way gets none (the instruction says what is wrong with it). The picture of a hand move shows the arrow of its part.
- **The instruction's colours are the palette's.** What asks for attention prints in the warning colour of the one palette ([decision 0181](0181-one-colour-per-state.md)); a step's own note is a grey box, since a note is no state.

## Consequences

- The printed instruction and the workshop binder carry the same lines, because both take a step's block from `stepChecksHtml`.
- The way named is one free way, chosen by a fixed order; it is not a claim that the others are blocked. Turning and tilting are still not checked.
- "Only placed" reads the joints, not the fasteners' reach or the glue's curing.
- Not built: build sections with a hold point, the record of who does a step, a check that a compensating part is fitted last in its chain (it needs tolerance chains), parts that place themselves.
