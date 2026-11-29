# 0274. An entry is one line that opens, each reason it is not OK is said once, and the kinds of "not OK" take the state colours

- **Status:** Accepted, 2026-11-29
- **Code:** `design/DesignPanel.tsx` (`EntryCard`), `design/designUi.tsx` (`NOT_OK_STATE`, `notOkTone`, `NotOkMarks`, `StatusChip`, `resultTone`), `design/designChecks.ts` (`DesignFilter`, `filterEntries`), `design/DesignHudPill.tsx`, `design/DesignPartSection.tsx`, `design/DesignMarks.tsx`
- **Guard:** `tests/e2e/215-design-entries-rows.spec.ts`, `tests/unit/state-colors.test.mjs` (the design module is off the exception list)

## Context

The entries panel showed 147 cards of about nine lines each, three to a screen. Each card said "Per Skript eingetragen, im Fenster nicht bestätigt" twice (the door line and the reason "unsicher: …") and "noch nie gegen das Modell geprüft" twice (beside the date and as the reason "ungeprüft: …"). "Ungeprüft", "unsicher" and the status chip "entschieden" were all amber, so the panel was amber from top to bottom, and a real contradiction was a small red ✕ among them. The status chip was 9 px, and "Stand: festgelegt" next to the status "im Modell" gave a first-time builder two state words that cannot be told apart. The module was on the list of views that keep colours of their own ([decision 0181](0181-one-colour-per-state.md)).

## Decision

- **One line per entry:** its id, kind, statement, status and the marks of what is not OK yet. A click opens the rest; what is opened stays open while the panel is (a filter, an edit, a write keep it). An entry opened from elsewhere — the card, a relation, a finding — opens.
- **Contradictions first,** then the file's order; superseded entries stay last.
- **Each reason is said once.** The list of reasons is the one place: when an entry came in through a script and is not confirmed in the window, that is the list's line, with the button that confirms it, and the door is not said again beside it; when it was never checked against the model, the line beside its date does not say so again.
- **The kinds of "not OK yet" take the state colours:** never checked against the model is "not checked", unsure is "not known", outdated (something it rests on changed or is gone) is "to look at", a contradiction is critical — and is said in words on the critical tint, not as a sign alone. A criterion not met is critical, not known is unknown, met is the ok grey.
- **The status of an entry is no check result:** proposed, decided, in the model and superseded are calm, in the chrome's greys, at 11 px. How a value is known is "Woher bekannt: …" / "How known: …" (was "Stand: …"), in the colours of [decision 0218](0218-how-a-value-is-known-has-one-key.md); the decisions log uses the same words.
- **"Not OK" can be filtered by its kind** (contradictory, unchecked, uncertain, outdated), beside the filters there were.
- **The module's light in the HUD is drawn like the others** (`components/overlays/hudLight` `lightClass`): in the colour of the worst kind it counts, a file that cannot be used as a warning.
- A refused write in the entry form is an input problem and keeps the danger token.

## Consequences

- The design module's files are off the exception list of the state colour guard.
- A spec that acts inside an entry opens it first; reading its text needs no opening.
- The decisions log reads "Woher bekannt: festgelegt" where it read "Stand: festgelegt".
