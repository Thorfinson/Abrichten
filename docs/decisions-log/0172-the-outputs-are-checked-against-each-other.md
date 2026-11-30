# 0172. The outputs are checked against each other, and every change has an impact report

- **Status:** Accepted, 2026-11-29. Superseded in part by [0383](0383-the-bar-plan-is-a-workshop-output-of-its-own-with-its-bars-edited-in-it.md) (the bar plan is read from its own builder) and [0384](0384-the-cut-list-lists-what-is-sawn-and-the-fasteners-stand-in-the-order-list.md) (the fasteners: the order list against the model's joints, no longer against the cut list).
- **Code:** `src/renderer/src/utils/outputCrossCheck.ts` (`crossCheckOutputs`, `crossCheckLines`, `dxfParts`), `src/renderer/src/utils/impactReport.ts` (`impactReport`, `impactLines`), `src/renderer/src/components/onboarding/FileChecksDialog.tsx`, `scripts/check-project.mjs`
- **Guard:** `tests/unit/output-cross-check.test.mjs`, `tests/e2e/132-file-checks.spec.ts`

## Context

- Each workshop output has its own builder ([decision 0110](0110-every-workshop-document-has-one-builder-for-window-and-script.md)): the cut list, the sheet layout, the bar plan, the order list, the DXF, the drilling list. They share rules (`isSawn`, `cuttingDims`, `partSupply`, `collectDrillings`), but each reads the parts on its own, and the order list, for one, lays out the sheets and plans the bars again itself. Nothing checked that they still list the same parts at the same sizes in the same numbers; the guard tests check where a value is read, not what the consumers make of it (T10).
- After a change nobody could say which outputs it touches, short of printing everything twice. The fork compared files by hand.

## Decision

- **One function checks the outputs against each other.** `crossCheckOutputs` makes every output with its own builder, as the window and `scripts/export-documents.mjs` do, reads each back (the DXF from its text: the label line, the outline, the drillings of each part), and compares, in every pair that shares something:
  - cut list and sheet layout: every sawn part once, laid out at its cut size, or left out with a reason;
  - sheet layout and order list: the sheets per material and thickness, and the parts that fit on no sheet;
  - bar plan and order list: the bars per material and section, and the parts too long for a bar; sheet layout and bar plan: every part left to the bars is on a bar;
  - sheet layout and order list: supplier cuts, parts by the piece, parts after a survey, each at its cut size;
  - cut list and order list: parts not sawn, bought as items; the fasteners as bought;
  - cut list and DXF: the same parts at the same size, each outline as large as its part (smaller only where a notch takes a side);
  - drilling list and DXF: every drilling of a part drawn; a drilling into a part that is not sawn has no DXF, and is said.
- A difference names the part by its label and both values. The outputs are made with the panels' start values (sheet 2800 × 2070 mm, kerf 3 mm, bars 4000 mm, the 32 mm rows), and the report says so.
- **One function says what a change does.** `impactReport(before, after)` makes every output from both versions and compares them per part, group or line, and runs the checks on both: statics (the window's scope, 20 kg per shelf unless given), collisions, key dimensions, the release, and the cross-check itself. Both versions are made as a draft, so an output counts as changed only when what it says about the parts changes; whether a release still holds is a check of its own. The changes to the design itself come first, in the words of the load report.
- **The window and a script.** The command palette opens both in one dialog ("Ausgaben gegeneinander prüfen", "Auswirkung der ungespeicherten Änderungen": the version last opened or saved against the window's), in lines that can be copied; `scripts/check-project.mjs` gives the same for a file, or two, as JSON or text.

## Consequences

- A builder that drifts is found by the next run of the check, in the window or in `npm run test:unit` (the sample project and an invented shelf unit must agree, and a stood-in builder that drifts must be named).
- Not compared: the shop drawings, the plan set, the binder and the assembly instruction (they print what the other builders give; their pictures are not read back), the cost list, and the panels' own settings when they differ from the start values. The impact report does not run the build states of the assembly steps, which cost a statics run per step.
