# 0141. A part must come in along a straight way past what is installed before; one that cannot is said with the step that closes its last way

- **Status:** Accepted, 2026-11-29. Superseded in part by [0322](0322-a-steps-line-carries-its-parts-and-a-part-is-named-once.md): the order within a step is one line per group of parts that go in first, and what the check covers stands once per section (in print once per document). Superseded in part by [0472](0472-what-is-bought-as-one-piece-is-one-line-and-a-step-says-only-what-holds-for-it.md): a part without a way in reads "no straight way in any more", with the note that tilting it in is not checked; what goes in as one is one line.
- **Code:** `utils/insertionPaths.ts` (`insertionPaths`, `insertionProblems`, `INSERT_WAYS`), the words `utils/assemblyInstructions.ts` (`insertionLines`, in `instructionChecks` and `stepChecksHtml`), shown in `components/panels/AssemblyModePanel.tsx` and marked in the step list (`AssemblyWorkspace.tsx`)
- **Guard:** `tests/unit/insertion-paths.test.mjs`, `tests/e2e/115-assembly-order.spec.ts`

## Context

The build-state check ([decision 0093](0093-each-step-is-checked-as-built.md)) said whether what stands after a step stands, the reach check ([decision 0031](0031-a-fastener-needs-a-free-tool-path.md)) whether a screw can be driven, but nothing said whether a part can still be put in. A shelf planned after the door and the back of its carcass read as fine; only a drawer was checked along its travel when it is put in ([decision 0051](0051-travel-direction-comes-from-the-drawer.md)).

## Decision

- **Five straight ways.** A part placed in a step must come in from the front, from above, from the left, from the right or from the back, along a straight path into its place, past the parts installed in earlier steps.
- **A way is free** when the part's box, swept from its place outward, meets no part installed before beyond touching (`utils/collision` `TOUCH_MM`). What the part already overlaps in its place (a dado's groove, or a collision the collision check reports) does not block it; the material of a groove stopped short of the edge does. A notch or hole of the part in the way that the moving part passes through lets it pass; so does a notch of the moving part through its whole length. A notch of the moving part around a part in its place lets it go only towards the notch's open side.
- **Not known is not free.** A part turned at an angle (its box around it too generous) that may be in the way makes that way "not known"; a part with no free way and such a way is "not known", never "can be put in".
- **The step that closes it.** A part with every way blocked is said at its step, with the step before which it must go in: the step whose parts close its last way, and those parts.
- **The order within a step.** A part free of the earlier steps whose every free way passes a part of its own step is said, without a warning: it must go in before that part.
- **Derived, never stored.** The step panel shows it for the shown step, the printed instruction and the workshop binder on every step's page (the same block), and the step list marks a step with a part that cannot be put in, a moment after the last change, together with a step that needs a temporary support or has a fastener out of reach.

## Consequences

- Moving a part to an earlier step, or a blocker to a later one, clears the report at once.
- Not checked: turning or tilting a part on its way, a path that is not straight, the room's walls and floor, the room a hand or a tool needs, and parts put in together as one unit (each part of a step is asked alone, so a pre-assembled drawer box is asked part by part). The drawer's own check along its travel stays as it is.
