# 0290. The step panel's picture shows what stands after the step, the rest of the piece as an outline, on the dark chrome

- **Status:** Accepted, 2026-11-30. Supersedes in part [0217](0217-a-steps-picture-marks-what-is-out-of-reach-and-shows-hidden-edges.md): the map of the step panel.
- **Code:** `utils/assemblyLinePictures.ts` (`stepMapSvg`, the look `CHROME`), `components/panels/AssemblyModePanel.tsx` (the picture); i18n `montage.stepMap`
- **Guard:** `tests/unit/step-picture-marks.test.mjs`, `tests/e2e/159-step-pictures.spec.ts`

## Context

Decision 0217 gave the step panel a map of where the step works: the whole piece as it will stand, grey, the parts of the step in their colour, on white. In a fitted kitchen the parts of most steps are small against the whole — levelling pads, a post, a rail — so the map looked the same at every step: a white picture of the finished kitchen, a light block on the dark panel (UI review of 2026-11-29, 6.3).

## Decision

- **The picture shows what stands after the step:** the parts of the step in their colour with a light outline, those of the steps before grey. What later steps install, and the parts in no step, are a faint outline only — so the picture still says where in the piece the step works, and it changes from step to step.
- **On the dark chrome:** the picture has no ground of its own (the panel shows the canvas colour behind it) and no caption; its greys and outlines are chrome greys, never a state colour.
- **No picture rather than the same one:** a step without parts has none (it would repeat the step before), nor has a model without parts.
- **Unchanged from 0217:** drawn from the model's geometry in the line pictures' code, no WebGL, no run; seen from the fixed direction whatever the step's own view and framed on the whole piece, so the frame stays and only what stands changes; no arrows, marks or dashed edges in it. The printed instruction, the binder and the export keep their pictures byte for byte.

## Consequences

- Stepping through, the picture grows with the piece; the 3D view beside it shows the same state at full size.
- The faint outline of a piece of a few hundred parts is a few hundred thin lines; it costs what the map cost.
