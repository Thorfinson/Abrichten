# 0401. A number beside a rating is never on the other side of its limit

- **Status:** Accepted, 2026-12-02
- **Code:** `services/static-calc.ts` (`shownPercent`, `sagDigits`), read by `components/panels/StaticSummaryPanel.tsx`, `utils/staticReason.ts` (`ratedText`, `sagWords`), `utils/staticMarks.ts` (the labels on the model), `utils/findings.ts` (the list of findings), `services/chat.ts` (what the assistant is told)
- **Guard:** `tests/unit/static-shown-numbers.test.mjs`

## Context

A part is rated against its unrounded numbers (`rateMember`), and the window printed them rounded: a utilisation in whole per cent, a sag with one decimal. At 99.5 % a part read "warning: max. 100 %", where 100 % means it breaks and the rating beside it says it does not; at 76.9 % "max. 77 %" beside "ok" in the table, where the guide says wood warns from 77 %; a sag of 4.0009 mm over a limit of 4 mm read "Sag 4 mm (allowed 4)" beside "warning" (an audit of 2 Dec 2026).

## Decision

- **A utilisation is shown in whole per cent within the band of its rating** (`shownPercent`): below the warning limit 1/γ_M at most the whole per cent under it (wood 76 %, stone and glass 49 %, metal 90 %), from there below 100 % at least that and at most 99 %, from 100 % at least 100. It is never more than one per cent from the number.
- **A sag over its limit is shown with as many decimals as it takes to read over it** (`sagDigits`), up to four; a sag within its limit is shown as before (rounding keeps the order, so it never reads over).
- One rule, read wherever a part's utilisation or sag is printed beside its rating: the summary's table and level 3, the reason line, the labels on the model, the list of findings and what the assistant is told.

## Consequences

- At a limit the numbers read on the rating's side: "max. 99 %" for a warning at 99.5 %, "Sag 4.001 mm (allowed 4)". Away from the limits nothing changes.
- The colour scale and its contours are unchanged: they show the field, not a rating.
