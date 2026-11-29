# 0073. The AI gets an entry and its neighbours, and why each is shown

- **Status:** Accepted, 2026-11-29
- **Code:** `design/designView.ts` (`designView`, `designViewText`), `design/designAi.ts` (`designAiContext`), `components/ai/ChatPanel.tsx`, `scripts/edit-design.mjs` (`--show`)
- **Guard:** `tests/unit/design-entries.test.mjs`, `tests/unit/design-headless.test.mjs`

## Context

Spec [09](../specs/09-design-module.md) part 6: an AI assistant should get an id and its neighbours, at the smallest size that still answers the question, with relevance computed per question and its path shown, and every view saying what it leaves out. Sending every entry with every message costs, and a superseded entry offered among the valid ones gets used.

## Decision

- **Only with the module.** The AI context gets entries only when an entries file is loaded and usable; otherwise the context is exactly as without the module.
- **The question is the selection.** With parts selected, the view holds the entries that point at them (or at their cutouts) and, one step along the relations both ways, their neighbours; the script also takes a topic (a word in statement, wording or competence group). Without a question: the entries that are open or not OK yet.
- **Each entry says why it is shown** ("concerns Regal 1 Seite links", "reads E1"), its kind, status, statement, what it points at with the values it reads (from the model), its relations, its criterion with the result per part, and its reasons for "not OK yet".
- **Superseded entries are named, never offered:** "Superseded, do not use: E4 (superseded by E5)". The view says how many entries it leaves out, and the limits of what is evaluated.
- **No stored weights.** Relevance is the path from the question; nothing is ranked by a number kept anywhere.

## Consequences

- A correction by the designer ("belongs", "does not belong") is not a relation yet (spec 09 part 6).
- The words are those of the window (i18n), in the project's language.
