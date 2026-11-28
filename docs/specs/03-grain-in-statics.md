# 03 — Grain direction in the structural check

Source: `esany/Abrichten#3` · Depends on: nothing

## User story

As someone designing a timber or panel structure, I want the structural check to use the stiffness of each part along and across its grain, and the cut list and DXF to carry the grain direction the check needs, so that the result matches the real part and the shop cuts it the right way.

## Correction to the original story

The story says the structural check ignores grain direction. That is not so, and it was already not so in the upstream code before the fork:

- `src/renderer/src/services/static-sim.ts:483` hands each board's `grainDirection` to the solver.
- `src/renderer/src/services/static-fe.ts:148-165` treats solid wood with a grain direction in the plane as orthotropic: E/30 and f/60 across the grain, G = E/16 (`CROSS_GRAIN_*` constants at `static-fe.ts:25-32`).

So turning a solid-wood part by 90° already changes its result. What is missing is narrower, and listed below.

## Today (checked against the code in this repository)

- **Materials.** A material has one modulus and a yes/no grain flag: `src/renderer/src/types/furniture.ts:150` (`eModul`), `:159` (`grain: boolean`), read as a boolean at `src/renderer/src/utils/validateProject.ts:219`.
- **Orthotropy for solid wood only.** It applies only when `mat.category === 'solid_wood'` (`static-fe.ts:152`), with the same fixed ratios for every species.
- **Layered panels are solved as isotropic**, even when the board has a grain direction set: plywood, birch multiplex, film-faced plywood. In reality their stiffness along and across the face grain differs, by a ratio that is not 30.
- **No direction means the favourable case.** A solid-wood part without a grain direction is solved as isotropic along the grain, and nothing reports it.
- **Who uses the direction.** Nesting (`utils/nesting.ts:111`), cut dimensions (`utils/cuttingDims.ts:25`) and a grain arrow in the DXF (`utils/dxf.ts:121`). None of them knows whether the structural check relied on that direction.
- **The material's flag overrides the part's direction.** A part can carry a direction while its material says `grain: false`. The cut list then prints "along", but nesting turns the part freely (`utils/nesting.ts:166-168`, `utils/cuttingDims.ts:30-31`). Setting the material's flag instead locks every part of that material, so one part cannot say "this one keeps its direction" ([W22](../known-defects.md)).
- **Nesting puts the grain along sheet X**, the first sheet dimension, and the form calls that only "width" (`utils/nesting.ts:104-113`, `components/panels/NestingPanel.tsx:145`; [W21](../known-defects.md)).
- **A direction along the thickness shows "—"** in the cut list, while the DXF draws something. The setting is lost without a word.

## What to build

1. A material can define stiffness and strength along and across the grain. A material with one value keeps today's behaviour: solid wood uses the fixed ratios, everything else is isotropic.
2. The check uses those values for every category, not only solid wood.
3. A part whose result depends on grain direction but has none set is reported.
4. When the check relied on a part's direction, the cut list and the DXF mark it as required, and nesting does not rotate that part.

## Acceptance criteria

- A material can define stiffness and strength along and across the grain; old files with one value keep working and give the same numbers as before.
- For a panel material with different values, turning a part 90° changes the result.
- A part whose result depends on grain direction but has none set is reported.
- The cut list and DXF mark the required grain direction per part, and nesting does not rotate such parts.
- Unit test: a plate of a panel material with different values along and across gives a different deflection for each direction.
- Regression test: the existing solid-wood cases give unchanged numbers.

## Further requirements from the fork review

Source: fork review. Not yet acceptance criteria.

- **A part can require its direction** whatever its material's flag says, and nesting keeps it. The cut list never prints "along" for a part that nesting may turn.
- **The sheet says where its grain runs.** The nesting form names the sheet dimension that carries the grain.
- **A direction along the thickness** is refused or reported, not silently shown as "—".
- **A test.** A wrong rotation of a part whose direction the check relied on must turn the result red, not leave it unchanged.

## Values found by the fork

These answer part of the first open question below. They are reported by the fork and were not checked here.
- **UPM WISA**, declaration of performance UPM007CPR, 24 mm birch plywood: E 9717 / 7783 N/mm² along and across the face grain. That is a ratio of about 1.25, not 30.
- **Riga Form**, 24 mm: f 44.4 / 39.3 and E 9994 / 8006 N/mm².
- **Norms named:** DIN EN 636 and DIN EN 12369-2.

## Open questions

- Source of the values for built-in panel materials (EN 636 / manufacturer tables per thickness and layer count), and whether they vary with thickness.
- Whether "required" is a property stored on the part or derived each time from the check.
- How far the check has to go. Whether the statics is a planning aid or a proof to a standard is an open decision (see [09](09-design-module.md)).
