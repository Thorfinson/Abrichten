# 0007. A number stays as it was typed

- **Status:** Accepted
- **Code:** `utils/units.ts` (`parseNumber`, `numberFieldValue`, `formatValue`), `utils/handleRelease.ts`
- **Guard:** `tests/unit/input-numbers.test.mjs`
- **Model sheet:** [inputs.md](../dev/model/inputs.md)

## Context

The position field read "450,3" as 450 and "1250.5" as 1251. "1.200" silently became 1.2 mm, although in German it means 1200. A click on a 3D handle rounded all three axes, so a 6.5 mm divider became 7 mm, and in a 2D view a click could snap a board to its neighbour.

## Decision

- A number someone types, or does not touch, stays exactly as it is.
- Comma and dot are both accepted as the decimal mark. A single comma or dot followed by exactly three digits ("1.200", "1,000") could mean two things, so it is refused and marked, never guessed. "0.125", "1,5", "1.234,5" and "1.234.567" are read as meant.
- Handles round the distance moved, never the position. A click or a tremble (under 0.5 mm, in 2D under 3 pixels) changes nothing and adds no undo step.
- The display rounds to tenths, in the app's language.
- Every input field reads numbers through `parseNumber` (text fields) or `numberFieldValue` (browser number fields).

## Consequences

- The guard test fails when a field reads numbers on its own. Exceptions are listed in the test with their reason.
- Still open: empty browser number fields count as 0 in some calculators; formulas have their own reader, in which the dot is always the decimal mark.
- The default-thickness list is read by `parseNumberList` (`utils/units.ts`): ";" separates, and so does a comma followed by a space; a comma between digits is a decimal comma, so "6,5" stays 6.5.
