# 0062. A grain direction the check relies on is required in the outputs, derived each time and never stored

- **Status:** Accepted, 2026-11-28
- **Code:** `utils/grainUse.ts` (`grainUse`), `utils/cuttingDims.ts` (`CuttingDims.grainRequired`, `grainText`), `utils/nesting.ts` (`sheetRect`), `utils/dxf.ts` (layer `GRAIN_REQUIRED`), shown in `components/panels/CuttingList.tsx`, `ShopDrawingsPanel.tsx` and `NestingPanel.tsx`
- **Guard:** `tests/unit/grain-required.test.mjs`, `tests/e2e/75-grain.spec.ts`

## Context

The cut list printed "along" or "across" for every part with a grain direction, and the DXF drew an arrow, but none of them knew whether the structural check had used that direction. With "allow rotation" the sheet layout turned every part, also a shelf whose rating rests on its grain running along the span, so the workshop could cut a part the check had never computed. The spec left open whether "required" is a property stored on the part or derived each time from the check.

## Decision

- "Required" is **derived each time**, by one rule (`grainUse`), from the part and its material: the part has a grain direction in its face (not along the thickness about which the statics bends it), and its material is direction-dependent (solid wood, or values across that differ, [decision 0060](0060-values-along-and-across-the-grain.md)) with the values the check needs. This is exactly when the structural check computes the part with its direction (`services/static-fe.ts` `inPlane`).
- Nothing is stored on the part, and there is no new field: a stored flag goes stale as soon as the material, the size or the direction changes, and an older build could not keep it in step.
- The rule does not run the statics. So it does not depend on the payload in the legend or on what else is in the model, and it is the same in the cut list, the DXF and the sheet layout. It also marks a part the check does not bend at the moment (a board on the floor): its direction still decides its numbers once it carries.
- **Cut list** (screen, print, CSV) and **shop drawings**: "längs – Pflicht (Statik)" / "along – required (statics)", with a tooltip on screen. A direction that is not required (a decor chipboard, a veneered plywood with one value) stays "längs" / "quer".
- **DXF**: the arrow of a required direction is on its own layer `GRAIN_REQUIRED` (red), and the part's text ends with "Faserrichtung Pflicht (Statik)". Other arrows stay on `GRAIN`.
- **Sheet layout**: a part with a grain direction keeps it unless rotation is allowed ([W22](../known-defects.md)); a part whose direction is required keeps it also with rotation allowed, laid along the grain of the sheet. The sheet's grain ("Sheet grain along", W21) stays to be chosen with rotation allowed while such parts are in the layout, and the rotation switch says that they keep their grain.
- A part can keep its direction whatever its material's flag says: any part with a direction is kept unless rotation is allowed (W22); "required" adds that the statics needs it, and it holds against "allow rotation" too.

## Consequences

- Every plywood, OSB and solid-wood part with a direction is "required" in the cut list; a cabinet in birch plywood reads "längs – Pflicht (Statik)" on most rows.
- A required part that fits on the sheet only turned is not placed, and is named as not placed, rather than turned.
- The cut list does not say "required" for a part without a direction whose rating needs one: the statics reports it as not checked ([decision 0061](0061-no-direction-is-computed-both-ways.md)).
- `exportDxf` takes the project's materials in its options (`customMaterials`, beside the workshop's drillings and machining), to know the direction of parts of project materials; without them, only built-in materials are recognised.
