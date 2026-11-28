# Model sheet: Numbers a person types in

History at the end. Ground truth: the input itself.

| Field | Content |
|---|---|
| Assumption | A number that someone types in, or does not touch, stays exactly as it is. A handle rounds the dragged distance (whole mm, whole degrees) or snaps to the grid, never the position. The display rounds to tenths, in the app's language. |
| Home | `utils/units.ts`: `parseNumber` (text fields), `numberFieldValue` (browser number fields), `formatValue` (display, mm with tenths). `utils/handleRelease.ts`: what the 3D handles write on release. |
| Rule reading | Comma or point as the decimal separator. A single separator with exactly three digits after it ("1.200", "1,000") is ambiguous and is rejected, never guessed; with a leading 0 it is decimal ("0.125"); several groups are thousands ("1.234.567"); both separators: the last one is decimal. Spaces, the Unicode minus and "mm" at the end are allowed; anything else is not a number and is marked in the field. Browser number fields are read by `numberFieldValue` (the browser has already read them; empty is null). A list of numbers (a material's standard thicknesses) is read by `parseNumberList`: ";" separates, and so does a comma followed by a space; a comma between digits is a decimal comma ("18; 22; 6,5"). |
| Rule handles | Only the moved axis changes, by whole units of the dragged distance; a click or a jitter (under 0.5 mm, in 2D under 3 pixels) changes nothing and adds no undo step. Rotation is measured around the centre of the part. |
| Guard | `tests/unit/input-numbers.test.mjs`: test cases with a known answer; no field in `components/` reads numbers past the two readers (exceptions, with a reason, are in the test). |
| Limits (not checked) | The list of standard thicknesses in the materials panel splits at ";" and at a comma followed by a space, reads a comma between digits as a decimal comma, and names an entry that is no thickness (`utils/units.ts` `parseNumberList`, the one reader of such lists). Empty browser number fields give 0 in some fields (calculator, costs). Formulas (`utils/formulaEval.ts`: there the point is always decimal, the result is rounded to tenths) and the AI import (`services/sketch-parser.ts`) have their own readers. |
| Findings | From a review of the fork's geometry: the position field rounded and misread numbers; a thousands point was guessed; a click on a handle rounded the position; dimension lines on rotated parts labelled the unrotated width (fixed: each line carries the length it spans, `utils/dimensionLines.ts`). |

History:
- Created with the fix "Inputs change nothing unasked".
- After a second review: "1.200" is no longer guessed as 1200 but rejected (the app itself shows decimal points); handles round the distance instead of the position; 2D dragging and the rotation handle under the same rule. Superseded: "German thousands point for groups of three".
