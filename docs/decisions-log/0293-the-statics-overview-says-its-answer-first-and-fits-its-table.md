# 0293. The statics overview says its answer first and fits its table; what the answer rests on is one disclosure

- **Status:** Accepted, 2026-11-30. Supersedes in part: [0082](0082-the-statics-view-has-three-levels.md), in how level 1 shows a part's notes and what the answer rests on, and which breadcrumbs show. The three levels, what each says, and the labels on the model are unchanged.
- **Code:** `components/panels/StaticSummaryPanel.tsx` (`SummaryDialog`, `COLUMNS`, `RATING_STATE`, `CHIP_STATE`, `CONTACT_STATE`, `Crumbs`), `utils/staticLevels.ts` (`answerText`, `kgText`), `components/ui/Dialog.tsx` (`CloseButton`)
- **Guard:** `tests/unit/static-overview.test.mjs`, `tests/unit/state-colors.test.mjs`, `tests/e2e/233-statics-overview.spec.ts`

## Context

The UI review of 2026-11-29 found the statics overview, level 1 of the statics view ([decision 0082](0082-the-statics-view-has-three-levels.md)), hard to read:

- **The table was wider than its dialog.** At 1600 × 1000, "Max. Auslastung" was cut at "155". Ort, Durchbiegung, Mindestdicke and the rating were off the right edge, with no scrollbar. So the column that says critical, no support or OK could not be seen.
- **Prose came before the table.** About 390 px of paragraphs (the payload, what is not checked, the load balance and the stability) came first. The stability was cut mid-line at its own height, so four rows of the table fit.
- **The notes were small.** Each part's notes were 10 px paragraphs inside its cell, up to 100 px per row.
- **One weight, two formats.** The answer said "55.2 kg", and the paragraph below it said "55,2 kg".
- **Colours of its own.** "Unsure" was the warning's amber, and "no support" the AI purple. The counts of not checked and unsure were the grey of OK.
- **A dialog of its own.** It said aria-modal without holding the focus, and closed with a primary blue "Schließen".
- **Crumbs like a locked wizard.** At level 1 the crumbs showed levels 2 and 3 greyed out.

## Decision

- **The answer first.** The sentence and the counts stay on top.
  - What the answer rests on is one disclosure, "Annahmen und Grenzen (n)" (n is its number of sections), closed by default. Its sections are the payload in use, what is not checked, the load balance and the stability, each in its state's colour.
  - Nothing in it is hidden without a trace. Its head says when the load balance is unsure or a weight is unknown, with the dot of what is not known, and the counts keep their numbers.
  - A piece that tips, or whose stability is marginal or not sure, is one line above the disclosure, in its state's colour. The line opens the disclosure at the stability; the answer's "(siehe unten)" points to it.
- **The table fits its dialog.**
  - It has a fixed layout with set column widths, and the rating and the highest utilisation come right after the part.
  - A long name or group is cut, with the whole on hover; the rating is never cut.
  - In a window too narrow for the set widths, the table scrolls instead of cutting.
- **A part's notes are a row under it.** The row spans the whole width at the table's size. It opens on the count beside the part's name, which carries the dot of its worst state. "Alle Hinweise" opens every part's notes, also those a part gets after the next run. A click on the count does not choose the part; a click on the row does. Level 3 shows all the notes of its part, as before.
- **One colour per state** ([decision 0181](0181-one-colour-per-state.md)):
  - No support and a broken load path are critical (they do not hold). Unsure, and a capacity or play not entered, are not known. Not checked is slate, a warning amber, OK grey.
  - Each count carries its state's dot.
  - A contact report takes its class's state: a real problem is critical; a capacity not proven, or a class the model cannot tell, is not known; a part that moves on purpose, and a harmless contact, are plain text.
  - The table's utilisation is plain text unless it breaks (100 % or more: critical). The heat map's colour scale stays on the model and in its legend; in a table, its green would read as OK.
- **One format for a weight.** `kgText` writes every weight the view writes itself, as the language writes it ("55,2" in German). A number is formatted before it is put into a sentence.
- **A dialog like every other.**
  - Level 1, and the view before the first run, are `components/ui/Dialog`: focus stays in it, it has its ×, and it closes with a secondary "Schließen" (it is read-only).
  - Levels 2 and 3 keep their panel docked beside the model, with the same × (`CloseButton`). While a newer run is worked out, they say "computing" as level 1 does ([decision 0260](0260-the-checks-that-cost-a-run-are-worked-out-in-workers-once-per-version-and-only-while-shown.md)).
- **The crumbs show what can be reached.** Level 1 shows "1 Hält es?" alone until a part is chosen; then all three show.

## Consequences

- A part's notes on level 1 are a click away. The count beside a part says how many there are, and its dot the worst. Tests that read notes in the table open them first.
- The view no longer keeps colours of its own: it is off the colour guard's exception list.
- Not changed here: the statics overlay on the model and its legend (decision 0082's quiet labels, the legend's head line).
