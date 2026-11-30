# 0292. A step's parts move to another step by checked rows and one action; deleting a step asks twice; one paging hint; one word for leaving a workspace

- **Status:** Accepted, 2026-11-30. Superseded in part by [0324](0324-a-step-is-read-first-planning-is-one-click-away-and-the-overview-is-a-filter.md): a row's menu, split, merge and delete are shown with the step's "Edit"; the bottom bar keeps "Print instructions".
- **Code:** `components/panels/AssemblyStepParts.tsx` (`AssemblyStepParts`), `components/panels/AssemblyModePanel.tsx` (split, delete, footer), `components/panels/AssemblyWorkspace.tsx` (`AssemblyBand`), `components/manufacturing/ManufacturingWorkspace.tsx` (`ManufacturingBand`); i18n `workspace.leave`, `montage.close`, `montage.removeStepConfirm`, `montage.moveToPick`, `montage.moveCheckedTo`, `montage.partsChecked`, `montage.checkPart`, `montage.checkAllParts`, `montage.uncheckParts`, `montage.partMenu`
- **Guard:** `tests/e2e/231-assembly-step-parts.spec.ts`, `tests/e2e/230-assembly-timeline.spec.ts` (the leave word), `tests/e2e/33-assembly-mode.spec.ts`

## Context

The step panel gave every part row its own step picker ("1 · Sockel" sixteen times in a row) and no way to move several parts at once. "Schritt löschen" was a red text button between "+ Schritt" and "Teilen", deleting at the first click. "← → blättern" stood in the band and again in the panel's footer, where it wrapped between two buttons. The assembly band said "Beenden", the manufacturing band "Verlassen" for the same act (UI review of 2026-11-29, 6.2 and 6.3).

## Decision

- **Checked rows, one action.** Each part row has a box; a box above the list checks them all. Once rows are checked, one "In Schritt verschieben …" moves them to another step or out of every step, one undo step. The checked rows belong to the step panel, not to the model's selection (which stays one assembly's), and are forgotten when another step is shown.
- **One part through its row's menu.** "⋯" on a row opens its own "In Schritt verschieben" for that part; Esc closes it.
- **Split takes the checked rows,** else, as before, the parts of the step selected in the model.
- **Deleting a step is the last button of its row and asks twice:** the first click turns it into "Wirklich löschen", the second deletes; Esc, or leaving the button, takes the question back. Its parts become "not planned yet", as before.
- **One paging hint,** in the band beside the shown step; the step panel's ‹ › say their key in their tooltip.
- **One word for leaving a workspace,** "Verlassen" / "Exit", in both bands from one key (`workspace.leave`), and in the step panel's × ("Montage verlassen").

## Consequences

- A step of many parts is a list of rows with a box, a hand move and a menu, not a column of pickers.
- The band's leave button stays beside the workspace switcher, which does the same; whether the bands can go is for the shell (review 6.2).
