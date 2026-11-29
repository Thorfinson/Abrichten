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

## Built

Two fields on a material (`Material.eModulAcross`, `bendingStrengthAcross`), the rule whether a material depends on the direction (`data/materials.ts` `grainDependent`), the rule how the check uses a part's direction (`utils/grainUse.ts` `grainUse`), the orthotropic material for every category (`services/static-fe.ts` `inPlane`), the two-way computation of a part without a direction (`services/static-sim.ts` `grainWays`), and the requirement in the outputs (`utils/cuttingDims.ts` `grainRequired`, `grainText`; `utils/nesting.ts`, `utils/dxf.ts`). Decisions [0060](../decisions-log/0060-values-along-and-across-the-grain.md), [0061](../decisions-log/0061-no-direction-is-computed-both-ways.md), [0062](../decisions-log/0062-required-grain-is-derived.md).

| Criterion | Built | Test |
|---|---|---|
| A material can define stiffness and strength along and across the grain; old files with one value work and give the same numbers | yes: two optional fields, checked and reported on loading, in the materials form (both or neither); one value computes exactly as before | `tests/unit/sim-grain.test.mjs` (the solid-wood numbers recorded before the change, to the last digit; one value or the same value across changes nothing); `tests/e2e/75-grain.spec.ts` (the form) |
| For a panel material with different values, turning a part 90° changes the result | yes, for every category: birch plywood and OSB in the catalogue, any project material with values across | `tests/unit/sim-grain.test.mjs` |
| A part whose result depends on grain direction but has none set is reported | computed both ways; where the two ratings differ it is "not checked" with both ("grain along 564 mm: ok; grain along 300 mm: critical"), never "ok"; where they agree it keeps the rating with the worse numbers | `tests/unit/sim-grain.test.mjs`; `tests/e2e/75-grain.spec.ts` |
| The cut list and DXF mark the required grain direction per part; nesting does not rotate such parts | cut list (screen, print, CSV) and shop drawings: "längs – Pflicht (Statik)"; DXF: layer `GRAIN_REQUIRED` and a note in the part's text; nesting keeps such a part also with rotation allowed | `tests/unit/grain-required.test.mjs`; `tests/e2e/75-grain.spec.ts`, `32-dialogs.spec.ts` |
| Unit test: a plate of a panel material with different values gives a different deflection per direction | yes (birch plywood: about 1.34 times the sag across; a project panel; a standing panel's buckling) | `tests/unit/sim-grain.test.mjs` |
| Regression test: existing solid-wood cases give unchanged numbers | yes: shelves along and across, a rail on edge between posts, a top on posts, and the plate rigidity | same |

Further requirements:
- **A part can require its direction** whatever its material's flag says: a part with a direction keeps it in nesting unless rotation is allowed (W22, built before); a direction the statics relies on is kept also then, and the cut list says "Pflicht (Statik)". The flag `Material.grain` is not read by the check.
- **The sheet says where its grain runs:** "Sheet grain along" (W21, built before); it stays to be chosen with rotation allowed while parts with a required direction are in the layout, and the rotation switch says that they keep their grain.
- **A direction along the thickness** is reported: "thickness?" in the cut list and the drawings (W22), a note in the DXF, and in the statics the part is computed both ways and "not checked" where that matters, with its own sentence.
- **A test that a wrong rotation turns red:** built: an OSB shelf and a beech shelf, ok along the span, critical across.

Answers to the open questions, as built:
- **Source of the values.** Only where a public source gives them, named in `data/materials.ts`: birch plywood across the face grain from UPM's declaration of performance UPM007CPR (18 mm, 13 plies: E 7452, f 34.1 N/mm²; the fork's 24 mm figures 9717 / 7783 are in the same declaration); OSB from EN 12369-1 as declared in West Fraser's UKOSB3DoPv1 (4930 / 1980, 16.4 / 8.2), replacing the EN 300 minimum test values it had. The veneered plywoods keep one value (no source); the Riga Form figures were not checked and are not used. The values do vary with thickness and ply count (most for thin plywood: 6.5 mm has 4270 / 18.5 across); the catalogue keeps one value per material, at 18 mm, and the statics guide says so.
- **Stored or derived.** Derived each time from the part and its material by the rule the check uses, not stored ([decision 0062](../decisions-log/0062-required-grain-is-derived.md)).
- **How far the check goes.** Still a planning aid: bending values along and across, with a shear modulus and a strength criterion that reduce to the isotropic ones when both are equal. Rolling shear, the panel shear strength of plywood and values per thickness are not modelled.
