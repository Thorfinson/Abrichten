# 0330. The cross-checks compare the outputs as they are printed: at the project's workshop settings

- **Status:** Accepted, 2026-11-30. Supersedes in part [0265](0265-one-set-of-workshop-settings-kept-in-the-project.md): the line of its Consequences that the output cross-checks "still compare the outputs at the start values unless they are given others".
- **Code:** `utils/outputCrossCheck.ts` (`crossCheckOutputs`, `crossCheckSettingsOf`, `crossCheckSettingsText`, `CROSS_CHECKS`, `crossCheckRows`, `crossCheckCounts`), `components/manufacturing/crossCheckRun.ts` (`useCrossCheckRun`), `components/onboarding/FileChecksDialog.tsx`, `components/manufacturing/ManufacturingWorkspace.tsx` (the column's cross-checks), `scripts/check-project.mjs`
- **Guard:** `tests/unit/cross-check-settings.test.mjs`, `tests/unit/output-cross-check.test.mjs`, `tests/e2e/270-release-once-and-cross-checks.spec.ts`, `tests/e2e/132-file-checks.spec.ts`

## Context

The cross-checks ([decision 0172](0172-the-outputs-are-checked-against-each-other.md)) make every workshop output and compare them: the same parts, the same sizes, the same counts. They made the sheet layout, the bar plan and the order list with the panels' start values — a 2800 × 2070 mm sheet, a 3 mm kerf, 4000 mm bars — and said so in the dialog. Since [decision 0265](0265-one-set-of-workshop-settings-kept-in-the-project.md) the outputs are printed with the project's own workshop settings, and since [decision 0320](0320-the-workshop-settings-change-in-the-manufacturing-workspace.md) these change in the workspace where the cross-checks are shown. A project tuned to a 2500 × 1250 mm sheet printed one sheet layout and was checked on another: "10 agree" was a statement about outputs nobody prints. The checks were also shown as ten sentences of the same build, and the column showed the last result until the next was there.

## Decision

- **What is printed is what is checked.** `crossCheckOutputs` makes the outputs with the project's workshop settings (`crossCheckSettingsOf`: the sheet, kerf, rotation and grain, the bars, as `utils/workshopSettings` `workshopOf` gives them to every output). A caller may still name other settings; the report keeps the ones it compared at. The window, the list of findings and `scripts/check-project.mjs` call it without settings and so check the project as it prints.
- **The window names the settings.** The dialog and the manufacturing workspace's column say what the outputs were made with, in the words of the workshop settings' line ("Platte 2500 × 1250 mm · Schnittfuge 3 mm · Stab 4000 mm · …").
- **A run being worked out is "being checked", never "the same".** The window makes one run per version of the project, a moment after the last change, for the column and the dialog alike (`useCrossCheckRun`). Until the run for the project as it is now is there, every row reads "wird geprüft …" / "being checked …" and the column counts nothing: the result of the version before is not shown as this one's. A check that fails is "nicht bekannt" / "not known", and so is a check a report does not hold (`crossCheckRows`).
- **The checks are a table:** a row per check with the two outputs, what is compared, how many were checked, and the result with its state's dot — grey for "the same" (nothing found, no proof), the critical red for a difference (one of the two outputs is wrong, [decision 0180](0180-one-list-of-findings.md)), violet for not known. Each difference stands in words below its check. "Copy" gives the report's text as before, with the settings.
- **One list of the checks** (`CROSS_CHECKS`): each with its two outputs, in the report's order. The report and the table read it.

## Consequences

- A project with its own sheet or bars is checked on that sheet and those bars; a difference that shows only there (a builder that falls back to its start values) is found.
- A project that keeps the start values is checked as before, with the same result.
- Not changed: the 32 mm rows are no part of the project (a setting of the drilling panel for the session, decision 0265), so the drilling list and the DXF are compared at the rows' start values, both at the same. The impact of the unsaved changes (`utils/impactReport`) compares two versions of a project at one set of settings, the start values unless it is given others, and says so in its result.
