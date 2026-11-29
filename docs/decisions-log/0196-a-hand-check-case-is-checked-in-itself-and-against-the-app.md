# 0196. A hand check case is checked in itself and against the app; what the app cannot give is "not comparable"

- **Status:** Accepted, 2026-11-29
- **Code:** `scripts/check-cases.mjs` (`evaluateFormula`, `checkSelf`, `checkAgainstApp`, `appValuesPerPart`, `QUANTITIES`); the format: [dev/check-cases.md](../dev/check-cases.md)
- **Guard:** `tests/unit/check-cases.test.mjs`

## Context

The intent page says a hand calculation is a check case that tests the app, and that a difference is a finding against the app. Nothing ran one: the unit tests compare the finite-element models with textbook results on invented boards, and hand calculations of a real piece lay beside the project in a form of their own. The story behind [spec 10](../specs/10-bracing-joints-loads.md) asks that the check cases run against the app and that a deviation beyond a stated tolerance fails the test.

## Decision

- **A public format** (`abrichten-check-cases/1`): per case an id, its source, the parts it concerns, the load case in words, a formula, its inputs, the expected values, a tolerance per value, the limit it is judged against, and how it maps to the app.
- **Two answers per case, never mixed.** In itself: the formula recomputed from the inputs against the expected values (consistent, inconsistent, not checked). Against the app: the app's value for each named part against the expected value (agrees, deviates, not comparable). A case that contradicts itself is a fault of the case; a deviation is a finding against the app, or against the case's reading of the model. Both fail the run.
- **A formula is arithmetic, and is parsed.** A chain of assignments of numbers, names, `+ - * / ^` and brackets, read by a small parser. No code is run: a cases file comes from outside the repository.
- **Never "ok" for what was not compared.** Where the app has no comparable quantity (a joint's capacity, the stress of a material rated by an interaction), a named part is not in the project or not ticked, the case's loads cannot be set, or a value has no tolerance, the answer is "not comparable" with the reason. A number the app can only derive loosely is given for information and not judged.
- **A tolerance is stated per value,** and may differ for the two comparisons: a hand value rounded to two decimals fits its own formula to a hundredth, while a beam formula and the app's plate differ by a few per cent for a reason that is no fault.
- **What the app shows is what is compared.** The deflection is the final one, creep included; a hand value without creep names the quantity that says so (the app's value divided by its creep factor, which the row prints). The stress is the utilisation times the strength under permanent load.
- **The loads of a case are set on a copy** of the project in memory, through the app's own validation: the part's Payload field or placed loads, and the payload per shelf of the run (0 unless the case says otherwise). A load the app's rules do not take makes the case not comparable. Nothing is written.
- **One function asks the app** (`appValuesPerPart`): it runs the structural check on a project and returns the values per part. The rest only compares, so the runner can be pointed at another way of evaluating a project without touching the comparison.

## Consequences

- A project can carry its hand calculations as a cases file and learn after every change of the app or the model whether the two still agree. Real cases stay outside this repository, as every project does.
- The first comparisons will mostly read "not comparable" or "deviates": the app has no joint capacities, reads some supports otherwise than a builder does ([S41](../known-defects.md), [S47](../known-defects.md)), and a hand calculation often takes loads the model does not hold. That is what the runner is for.
- Not built: a case kind for bracing and for joints (the app has nothing to compare), loads as project settings (spec 10), and the cases as findings in the window.
