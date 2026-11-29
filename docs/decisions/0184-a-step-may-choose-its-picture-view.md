# 0184. A step may choose its picture view; without one it keeps the fixed view

- **Status:** Accepted, 2026-11-29
- **Code:** `types/furniture.ts` (`AssemblyStep.view`, `StepView`), `utils/stepView.ts` (`cleanStepView`, `stepViewDirection`, `STEP_VIEW_PRESETS`), `utils/assemblySnapshots.ts`, `utils/assemblyLinePictures.ts`, store `setAssemblyStepView`, `components/panels/StepViewPicker.tsx`
- **Guard:** `tests/unit/step-view.test.mjs`, `tests/unit/load-unknown-fields.test.mjs` (the fixture holds the field), `tests/unit/montage-read-only.test.mjs` (a plan action), `tests/e2e/138-step-view.spec.ts`

## Context

Every picture of the printed instruction and the workshop binder looked from one direction, the front right a little from above, framed on the whole model. A back panel put in from behind, or a fixing below a bottom, could not be seen in its own step's picture.

## Decision

- A step may store its own view: the direction it looks from (`from`, in the room's axes, any length but zero) and what it frames (`frame`: the whole model, or what stands after the step). The step panel offers ten directions and the framing; a script may write any direction through `setAssemblyStepView` on the fixed list.
- The view is part of the assembly plan: it is changed in the assembly workspace, one undo step each, and a release does not hold it.
- The 3D pictures and the line pictures without WebGL both look from it. A step without one is drawn as before, so a project without views gives the same pictures, byte for byte for the line pictures; the overview keeps the fixed view.
- Loading drops a view that does not read (no direction, zero, numbers beyond 1000) and the load report says so.

## Consequences

- Older builds keep the field unread and draw the fixed view.
- Not built: taking the current 3D camera as a step's view, a zoom of its own, the live 3D view following the step's view.
