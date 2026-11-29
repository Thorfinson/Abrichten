# 0232. A script runs the structural check through one door, and that door reads the entries file beside the project

- **Status:** Accepted, 2026-11-29
- **Code:** `scripts/evaluate-project.mjs` (`runStatics`, `evaluateProject`, `designEntries`), `scripts/check-cases.mjs` (`appValuesPerPart`)
- **Guard:** `tests/unit/check-cases.test.mjs`, `tests/unit/evaluate-contract.test.mjs`, `tests/unit/design-module-guard.test.mjs`, `tests/unit/statics-graded-inputs-guard.test.mjs`

## Context

Outside evaluations come through one interface with a contract ([decision 0224](0224-outside-evaluations-come-through-one-interface-with-a-contract.md)). Beside it, the runner of hand check cases ([decision 0196](0196-a-hand-check-case-is-checked-in-itself-and-against-the-app.md)) asked the app in one function of its own, which validated the project, read the statics' inputs and ran the simulation itself. That was a second copy of how the window runs the statics: the next change to the inputs (a graded material, the joints of a piece of several plates) would have had to be made in both.

The interface also handed the list of findings no design entries. It named "design" as absent although an entries file lay beside the project, an entry that is not OK yet was missing from its findings, and its result could read ok.

## Decision

- **One door for a run.** `runStatics(project, { all, payloadKg })` in `scripts/evaluate-project.mjs` is the one place a script runs the structural check: the file check of opening, the scope, the statics' own inputs and one run. The interface reads it for a file; the check cases call it for a project with a case's loads on it and hold no run of their own.
- **The entries are read.** The interface reads the entries file beside the project as the export command does and hands the list of findings the entries not OK yet through the list's one reader (`components/findings/designFindingList.ts`).
- **Absent means there is none.** "design" is absent only without an entries file. A file that is there and cannot be read is named as pending: its check was not worked out.

## Consequences

- The fields of the contract are unchanged, so its version stays 1. A result may now hold findings of the kind `design`, and `ok` is false while an entry is not OK yet.
- `runStatics` returns the app's own objects (the simulation, the boards). It is for scripts of this repository; an outside tool reads the contract.
- Not built: the check cases' values per part as part of the contract; the cross-checks of the outputs and the drilling list through the interface (named as absent and pending).
