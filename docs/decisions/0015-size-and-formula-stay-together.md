# 0015. A size and its formula stay together

- **Status:** Accepted, 2026-11-28
- **Code:** `utils/boardFormulas.ts` (`withSizeRule`, `evaluateFormulas`), applied in `store/useProjectStore.ts` (`updateBoard`, `setParameter`, `renameParameter`) and in `utils/validateProject.ts` (loading)
- **Guard:** `tests/unit/size-formula.test.mjs`

## Context

A board's width, height or depth can carry a formula ("B - 36"). Changing a parameter evaluates every formula again. A resize by handle, by the arrow keys or by a calculator changed the size and left the formula in place, so the size field still showed "B - 36" for a size that no longer was B − 36, and the next parameter change put the old size back without a word. Loading did not evaluate the formulas either: a script that changed a parameter in the file left the sizes as they were, and the size field showed "H − 20" = 700 while 500 was used.

## Decision

- A size set by hand replaces its formula: any change of a size that does not bring a formula for it drops that size's formula, in the same undo step. This is the same as typing a number into the size field, which already did so.
- A change that brings its own formula (typing "=H-18" into the size field) keeps it.
- Undo brings size and formula back together.
- Loading applies every formula with the file's parameters. Each size that changes is reported like any other change on loading ([0008](0008-loading-reports-every-change.md)), with the formula: „Seite: Höhe 500 → 700 (Formel „H - 20“)“. The project then counts as unsaved.

## Consequences

- After a drag the size field shows the number, not the formula; typing the formula again links it again.
- A formula that gives no usable size (an unknown parameter, a size beyond 100 m) leaves its size as it is, as before, on loading too, and is not reported.
- A file saved by the app loads without a report: the app stores what the formula gives, rounded to tenths of a millimetre as on loading.
- An older file in which a size was dragged away from its formula (before this rule) gets the formula's size back on loading, and the report names it. The old app would have done the same at the next parameter change, without a word. Whoever wants to keep the dragged size types it into the size field again.
- A script (`scripts/edit-project.mjs`) does not edit a file in which a size disagrees with its formula. Loading gives the size what the formula gives, and the script would write that size although its request did not ask for it, with nobody to see the report. Here this rule meets the script's rule that it never writes what loading changed ([spec 01](../specs/01-headless-editing.md), [0018](0018-guarded-project-writes.md)); the conservative choice is taken: such a file is refused like any the loader would change (`needs-repair`), and each size is named in the load report's words and listed in `formulaMismatch` (part, size, formula, the file's value and the formula's, read off the loaded project, not evaluated a second time). Opening the file in the app shows the report, and saving it there keeps the formula's sizes. A request that accepts the loader's sizes is not built.
