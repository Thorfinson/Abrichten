# Model sheets

A model sheet describes one rule whose correctness is not obvious from the code. There is one sheet per rule. It says what the rule assumes, where it lives, what it does, which test guards it and what it does not check.

Fields:
- **As of**: the date of the sheet's last change, on the first line. The sheets taken over from the fork carry none.
- **Ground truth**: what the rule's results must agree with, on the same line.
- **Assumption**: what the rule assumes.
- **Home**: the files and functions where the rule lives.
- **Rule …**: what the rule does; a sheet can have several, each with a name (for example *Rule reading*).
- **Guard**: the tests that guard the rule.
- **Limits (not checked)**: what the rule does not check, and known wrong values.
- **Findings**: the review findings the rule answers.
- **History**: list of changes, at the end.

**When to write one:** when a fix adds or changes a rule whose correctness is not obvious from the code.

| Sheet | Summary |
|---|---|
| [inputs.md](inputs.md) | Numbers a person types in stay as typed; handles round the dragged distance, never the position. |
| [load-reports.md](load-reports.md) | Loading never changes a file silently: every change is reported, and the project then counts as unsaved. |
| [statics-self-check.md](statics-self-check.md) | Statics gives the same result in any order, and load lost in loops is shown as unsure. |
