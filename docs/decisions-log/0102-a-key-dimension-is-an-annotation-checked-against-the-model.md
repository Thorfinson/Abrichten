# 0102. A key dimension is an annotation between two faces, checked against the model and never shown as ok when it cannot be

- **Status:** Accepted, 2026-11-29. Superseded in part by [0250](0250-the-views-draw-the-key-dimensions-not-within-their-limits-with-short-labels.md): in the design and manufacturing workspaces the views draw the key dimensions a setting asks for (by default those not within their limits) and those of a selected part, with short labels; the full line on hover and for a selected part.
- **Code:** `utils/keyDims.ts` (`keyDimensionCheck`, `validateKeyDimension`, `keyDimensionOnDrawing`), `components/panels/KeyDimensionsPanel.tsx`, `components/overlays/KeyDimensions3D.tsx`, `utils/binderDrawings.ts`
- **Guard:** `tests/unit/key-dimensions.test.mjs`, `tests/e2e/97-key-dimensions.spec.ts`

## Context

Not every dimension matters equally: the clear height an appliance needs, a reveal, a worktop's height. Nothing in the model named such a dimension, so the shop drawing could not show it with its limits, and no assembly step said "check this here" ([backlog](../specs/backlog.md), "Key dimensions and tolerances", stage 1). The fork kept such dimensions in scripts with heights written into their code, which went stale when the model changed.

## Decision

- **Between two faces of two parts.** A key dimension names a face of one part and a face of another (`+x` right … `-z` back, the side of the room the face looks to), a target and how far below and above it the result may lie, where the target comes from, the part that takes up a deviation, and the assembly step at which it is checked. It is stored in the project (`Project.keyDimensions`) and changes no part.
- **What it measures.** The distance along the axis both faces lie across, between where they are now: it follows the parts.
- **Four answers.** Within its limits it is ok, outside it is out (with the deviation). A dimension marked "not final" is to be marked on the workpiece: the model's value is shown as provisional, never as ok. It is not checked, with the reason, when a part is missing or does not count, a part is turned at an angle, the faces lie across different axes, or its limits are not given — a missing limit is not read as 0.
- **Where it shows.** On the parts in 3D (a line with its toleranced value and the result, in every workspace; in the assembly workspace only at its step, as "Check:"), in the key dimension panel, on the shop drawing of every part it names (a toleranced dimension where it runs along the part's face, and a line below the drawing), and at its step in the workshop binder's assembly instruction.
- **Design, not plan.** Adding, changing and removing one belongs to the design workspace (`setKeyDimension`, `removeKeyDimension`, on the design lock and on the list of `scripts/edit-project.mjs`); the assembly workspace reads them.

## Consequences

- A file without key dimensions loads, saves and behaves as before; an older build keeps the field as an unknown field and names it.
- The step panel of the assembly workspace does not list them yet (it belongs to the assembly steps' own code); the 3D view and the binder do.
- Stages 2–4 (joint gaps, tolerance chains, measured sizes) are not built. The installation data of appliances ([backlog](../specs/backlog.md)) should use the same annotation instead of a second system.
