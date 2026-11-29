# 0154. A material's grade names its strength class and who graded it; an unknown class is not checked

- **Status:** Accepted, 2026-11-29
- **Code:** `data/materials.ts` (`STRENGTH_CLASSES`, `UNKNOWN_GRADE`), `utils/materialGrades.ts` (`gradedMaterial`, `gradedMaterials`, `cleanMaterialGrades`), `Project.materialGrades`, the store's `setMaterialGrade`; read by `utils/activeParts.ts` `staticInputs` and `store/useStaticStore.ts`; `components/modelling/MaterialGradeFields.tsx`
- **Guard:** `tests/unit/grades-consumables.test.mjs`, `tests/e2e/122-material-checks.spec.ts`

## Context

The catalogue's spruce is C24, and every spruce part was computed with C24's values, whatever was bought; old, ungraded timber had no way to say that its strength is not known.

## Decision

- **Per material, in the project.** A solid wood, catalogue or project alike, may be given a grade: a strength class of EN 338:2009 (Table 1: C14–C40, D18–D70) with who graded it and how, or "unknown" — kept by material id (`Project.materialGrades`), like the stock forms ([decision 0134](0134-each-material-says-how-it-is-bought.md)).
- **The statics takes the class's values**: bending and compressive strength, the mean modulus along the grain and the mean density; across the grain the statics keeps its fixed ratios from them. One reading for the window, the AI context and a script (`staticInputs`).
- **Unknown is not checked.** A material graded "unknown" has no bending strength, so its parts are "not checked" with that reason ([decision 0024](0024-unknown-is-not-checked.md)) — never a silent C24.
- A grade on a material that is not solid wood is kept but not applied, and the panel offers none; a class the app does not know is dropped on loading and reported.

## Consequences

- Without a grade a material is computed as before.
- Not built: veneer quality and bond classes, quality groups of one cross-section, aluminium fasteners.
