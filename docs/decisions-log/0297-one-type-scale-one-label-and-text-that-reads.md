# 0297. One type scale and one label; nothing that is read is smaller than 11 px or fainter than 4.5:1

- **Status:** Accepted, 2026-11-30
- **Code:** `index.css` (`--text-label`, `--text-meta`, `--text-body`, `--text-title`, `@utility section-label`, `--color-chrome-hint`), `components/ui/Dialog.tsx` (`SECTION_LABEL_CLASS`)
- **Guard:** `tests/unit/type-scale.test.mjs`, `tests/e2e/232-assembly-step-text.spec.ts`, `tests/e2e/223-room-and-panels.spec.ts`

## Context

Of 757 size classes, 212 were 10 px and 76 were 9 px, four small sizes within 3 px, so hierarchy came from opacity. The text that matters most when deciding was the smallest: the piece problems in the properties card (9 px), a finding's reason (10 px), why a part is unsure in the statics (10 px), all thirty inputs of the card (10 px). Uppercase labels came in 23 recipes across 9–12 px, three trackings and seven colours. The hint grey (#71717a) stood at 3.1:1 on the panels and carried words 116 times; the glass card's white at 30–40 % stood at 2.7–3.8:1 (UI review 2026-11-29, 7.2 and 7.6).

## Decision

- **Four steps,** named in `index.css`: **label** 10 px — uppercase labels, keys (`kbd`) and small badges only; **meta** 11 px — hints, field labels, inputs and every small content; **body** 12 px; **title** 14 px. Nothing that is read is smaller than meta. The few arbitrary small sizes that remain (the HUD lights' labels, two key marks on the toolbar) are counted, and the count can only fall.
- **One uppercase label,** the `section-label` utility (10 px, semibold, uppercase, wider tracking) in the hint grey (`SECTION_LABEL_CLASS`), or in a state's colour where the label says a state. A warning or a critical heading is no label: it is meta, in its state's colour, not in capitals.
- **The hint grey is #8e8e96,** 4.6:1 on the panels. The glass card's faint white (30–45 %) is the hint grey.

## Consequences

- The properties card, the step panel, the findings, the statics legend, the calculators and the parts column read at 11 px where they were 9–10 px; the card is a little taller and scrolls sooner.
- The step panel's section labels are the one label at 10 px (they were 11 px); its critical "Nicht erreichbar" heading is 11 px, no longer in capitals.
- Not changed: the HUD lights keep their 10 px capitals (decision 0284); the step panel's phase headings keep 11 px; the printed documents keep their own style sheets.
