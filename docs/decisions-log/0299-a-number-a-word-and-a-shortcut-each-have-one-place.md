# 0299. A number is shown one way, and a word and a shortcut each have one place

- **Status:** Accepted, 2026-11-30
- **Code:** `utils/units.ts` (`localeOf`, `formatPlain`, `formatQuantity`, `formatMoney`, `formatAreaMm2`, `formatValue`)
- **Guard:** `tests/unit/number-format.test.mjs`, `tests/e2e/207-order-list-honest.spec.ts`, `tests/e2e/212-cost-incomplete.spec.ts`, `tests/e2e/73-order-list.spec.ts`

## Context

Numbers were formatted in each component: `toFixed` in the measuring tool (a point in the German window, "45.0°"), about twenty-five `toLocaleString` calls of their own, one of them in the system's locale rather than the window's language (the statics legend's scale), and money in two forms — "€12,50" in the cost list, the order list and the variants, "12,50 €" in the hardware list (UI review 2026-11-29, 3 and 7).

## Decision

- **One formatter** in `utils/units.ts`: `formatPlain` for a number, `formatQuantity` for a number with its unit, `formatValue` for a length in the project's unit, `formatAreaMm2` for the measuring tool's areas and `formatMoney` for a price. They take the UI language's numbers — a decimal comma in German, a point in English —, put a space before a unit (a degree sign stands right after the number), and never show "-0".
- **Money is the locale's currency format** (`Intl`, euros): "12,50 €" in German, "€12.50" in English, in the cost list, the order list (on screen, in the print and the CSV), the hardware list and the variants.
- **No component formats a number by hand:** `toFixed(` and a `toLocaleString(` of its own are counted in `components/` and `design/`, and the counts can only fall (both are 0).

## Consequences

- The order list's CSV and print say "20,00 €" where they said "€20,00".
- The measuring tool's angle and area read "45,0°" and "25 cm²" in German.
- Not changed: the printed documents' own number helpers outside the components, which read the same locale.
