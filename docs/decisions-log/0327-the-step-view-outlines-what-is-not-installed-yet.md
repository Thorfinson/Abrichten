# 0327. The step view outlines what is not installed yet: the finished piece as faint edges, a view only

- **Status:** Accepted, 2026-11-30
- **Code:** `utils/stepOutline.ts` (`boardEdges`, `buildStepOutline`, `outlineRange`), `components/views3d/StepOutline3D.tsx`, `components/UnifiedCanvas.tsx`, `components/canvasTheme.ts` (`CANVAS.finishedOutline`), `components/panels/AssemblyWorkspace.tsx` (`AssemblyBand`), `store/useUIStore.ts` (`showFinishedOutline`, `setShowFinishedOutline`); i18n `montage.finishedOutline`
- **Guard:** `tests/unit/step-outline.test.mjs`, `tests/e2e/267-step-outline.spec.ts`, `tests/e2e/200-no-long-tasks.spec.ts`

## Context

The step view hides the parts that are not installed yet. So step 1 of the example showed a few small parts in an empty view, and nothing said where in the piece they lie. The step panel's small picture has shown the rest of the piece as an outline since [decision 0290](0290-the-step-panels-picture-shows-what-stands-after-the-step.md); the view at full size did not (UI review of 2026-11-30, "Canvas in assembly").

## Decision

- **What is drawn.** In the step view, the parts the shown step does not show yet — those of later steps and those in no step, of the assemblies that count — are drawn as their edges only, as the 3D view draws a part's edges (also round its cut-outs). One chrome grey, a little above the grid's: no state's colour and not the workspace's hue. The lines write no depth: a part in front hides them, they hide nothing. They are opaque, so many lines over each other do not add up to a brighter one. In every view of the canvas.
- **A view only.** `viewHiddenIds` keeps its meaning: an outlined part is a hidden part. No ray hits the outline. Ctrl+A, the marquee, snapping and every layer drawn over the parts take what the step shows, as before. No printed or drawn picture has it — the instruction, the binder and the step panel's picture draw scenes of their own —, and a guard holds the list of files that read it.
- **An empty step is unchanged** ([decision 0186](0186-an-empty-step-shows-the-parts-not-planned.md)): while the shown step holds no part, the parts in no step are the view's own, faint bodies that can be picked, and the outline leaves them out.
- **Framing is unchanged** ([decision 0288](0288-framing-leaves-room-for-what-lies-over-the-canvas.md)): framing reads the model, not the scene, so it frames the same with the outline, without it, and when it is switched.
- **Stepping costs nothing.** A part's edges are made once per part. All of them lie in one buffer in the order in which the parts go in — the parts of step 1 first, the parts in no step last —, and a step only sets from which vertex on, and how many, are drawn. One object in the scene, whatever the number of parts. The buffer is built in a task of its own after the step view has shown: entering the workspace does not wait for the outline, which follows a moment later.
- **A switch in the band:** "Fertiges Stück andeuten" / "Outline of the finished piece". On until the person chooses; the choice is remembered in the browser's storage like the HUD's fold. The band's switches are preferences of the view; none of them changes the plan.

## Consequences

- Step 1 of the example shows its parts inside the outline of the whole piece. Each step on, the outline shrinks to what is still to come; at the last step it is the parts in no step, or nothing.
- For the example's 164 parts the edges are made once in about 15 ms, after the workspace has opened; a step change sets two numbers. Measured on the example, a step change keeps the window's thread as long with the outline as without it (about 25 to 29 ms either way). `tests/e2e/200-no-long-tasks.spec.ts` steps through a piece of that size with the outline on and finds no long task.
- In a 2D view of a large piece the outline is a dense drawing of every edge; it stays one grey.
- Not built: an outline of the next step only, or another look for the parts in no step.
