# 0186. An empty step shows the parts not planned yet, to be picked

- **Status:** Accepted, 2026-11-29
- **Code:** `utils/assemblySteps.ts` (`boardStepState` with `view`, `stepIsEmpty`, `stepHiddenIds`), `components/views3d/Board3D.tsx`, the hint in `components/panels/AssemblyModePanel.tsx`
- **Guard:** `tests/unit/assembly-levels.test.mjs` (E30), `tests/e2e/137-assembly-levels.spec.ts`

## Context

Known defect E30: once steps exist, every part in no step is hidden while a step is shown. A new, empty step — a first step, or one inserted with "+ Step" — showed only the earlier steps, so the parts to put into it could not be picked in the view; only the list of parts not planned yet offered them.

## Decision

While the shown step holds no part, the view (the 3D boards, the marquee, Ctrl+A, what picks parts) shows the parts in no step, faint, so they can be picked and added with "Add selection". As soon as the step holds a part, the view shows the build state again: earlier steps ghosted, the step's own parts highlighted, later and unplanned parts hidden. The pictures of the instruction and the binder never show a part not planned yet; the step panel says why the parts are there.

## Consequences

- An empty step is a place to fill, not an empty picture.
- A step that holds parts keeps showing exactly what stands after it.
