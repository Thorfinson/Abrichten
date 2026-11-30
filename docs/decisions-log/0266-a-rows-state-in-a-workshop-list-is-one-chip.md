# 0266. A row's state in a workshop list is one chip; what every row has is said once; a property is no state

- **Status:** Accepted, 2026-11-29. Superseded in part by [0331](0331-a-list-row-is-one-line-what-every-row-shares-is-said-once-and-a-flag-stands-for-a-column-of-dashes.md): a row's state is a dot with a number, the open entries are said once above the table whenever a row has one, cut-outs and machining are flags, and the part role is no column of the screen.
- **Code:** `components/ui/StateChip.tsx` (`StateChip`, `useChipLines`), `utils/stateChipItems.ts` (`chipLines`, `chipState`, `sharedKeys`, `partNoteChipItems`, `NOT_OK_STATE`), `utils/partNotes.ts` (`PartNote.notOk[].ids`), `design/designOutputs.ts`, `design/DesignMarks.tsx` (`useEntryTitle`), `utils/cutListDocument.ts` (`CutRow.designItems`, `edgeBandingMetres`), `components/panels/CuttingList.tsx`, `components/panels/OrderListPanel.tsx`
- **Guard:** `tests/unit/state-chip.test.mjs`, `tests/unit/state-colors.test.mjs` (the cut list off the exception list), `tests/e2e/118-design-outputs.spec.ts`, `tests/e2e/75-grain.spec.ts`, `tests/e2e/206-cut-list-rows.spec.ts`

## Context

The cut list, the document a builder works from, showed 8 of 133 rows of the published example at 1600 × 1000: its "Prüfliste (Entwurf)" column repeated "Nicht OK – ungeprüft: E15, E39, F13, F21 / Nicht OK – unsicher: E15, E39, F13, F21" in nearly every row, once per kind of "not OK yet", ran past the dialog's edge and showed a slug id where an entry's title belonged. The order list's "Stand" column did the same over up to seven lines. The grain "längs – Pflicht (Statik)" stood in the accent amber, the colour of a warning, though it is a property of the part. Three columns of dashes took a third of the width.

## Decision

- **One chip per row.** On the screen, what the design module says about a row is one state chip (`StateChip`): a dot and a count in the state's colour from the one palette (decision 0181), a short word ("offen"), and the items it stands for in the tooltip and, on a click, as a list. Each entry is counted once, with every note it has ("ungeprüft, unsicher"), and shown with its statement where the entries file holds it; an id it does not hold stands alone. The chip takes the worst state of its items: a requirement not met and a contradiction are critical, an outdated entry is a warning, one not checked or unsure is unknown — never ok. A row whose requirements are all met shows that calmly ("2 erfüllt", the ok grey).
- **What every row has is said once,** above the table, as a chip of its own; a row that has only those reads "wie oben". The print and the CSV keep the full lines with a box to tick per line: on paper they are the check list.
- **A property is no state.** The grain is neutral text; a direction the structural check relies on carries a mark (•), with the reason on hover and for a screen reader. A grain along the thickness, which means nothing for a sawn part, is a fault and stays in the critical colour. Machining that does not fit and banded edges without a thickness are warnings. A file written is said without a colour.
- **Columns empty in every row shown are left out on the screen** (edge banding, cutouts, machining); the print and the CSV keep their columns. Long cutout and machining texts take two lines and show whole on hover.
- **Numbers in the reader's form:** the edge banding total reads "5,73 m" in German, on the screen, in print and in the CSV.
- **A project-changing action is not a filter:** "Teilenummern neu vergeben" moved from the filter row to the footer.

## Consequences

- Other lists with a state per row (key dimensions, the statics overview) can take the same chip; the review asked for it there too.
- The chip does not read the design module: the panels that mount it hand in the titles (`titleOf`), so the guard of decision 0142 holds.
- The CSV's edge banding total changed from "5.73 m" to "5,73 m" in German; window and script still write the same bytes.
