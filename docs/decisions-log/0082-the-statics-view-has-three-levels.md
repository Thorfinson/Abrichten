# 0082. The statics view has three levels, read from the one simulation; only what fails is loud

- **Status:** Accepted, 2026-11-29. Superseded in part by [0285](0285-the-statics-say-quietly-with-a-marker-what-is-quiet.md): a quiet state is a marker on the part with its text on hover, no longer a label; a part without support has its label also when not selected; the labels give way to each other. Superseded in part also by [0293](0293-the-statics-overview-says-its-answer-first-and-fits-its-table.md): on level 1 a part's notes are a row under it that opens on a click, what the answer rests on (payload, limits, load balance, stability) is one closed disclosure, and a crumb shows once its level can be reached.
- **Code:** `utils/staticLevels.ts` (`staticCounts`, `staticAnswer`, `loadChain`, `problemPlaces`, `adviceFor`), `components/panels/StaticSummaryPanel.tsx`, `components/overlays/StaticOverlay3D.tsx` (`isLoudLabel`, the path highlight, labels in one quadrant), `components/CameraController.tsx` (`frameRequest`), `store/useUIStore.ts` (`staticFocus`, `frameParts`)
- **Guard:** `tests/unit/static-levels.test.mjs`, `tests/e2e/87-statics-levels.spec.ts`

## Context

The statics summary was one table: a row selected its part and closed the table, the camera stayed where it was (S31). On the model every part with a note got a label, the four-view layout repeated each label four times (S30), and nothing ranked them. The backlog item "A statics view in three levels" describes what a person asks in turn: does it hold, where does it break, why here and what to do.

## Decision

- **Level 1, does it hold.** One sentence (`staticAnswer`): "Hält nicht: …" when a part is critical, has no support or its load does not reach the floor; "Nicht sicher: …" when nothing fails but a part is not checked or unsure, the load balance lost load, or a weight is unknown — never a plain "holds" then; "Hält nach dieser Rechnung" only otherwise, with the limits next to it. Below it the counts by rating (critical, unsupported, warning, ok — every part has exactly one), and apart from them not checked, unsure, load path broken and contacts. Each count filters the table.
- **Level 2, where it breaks.** A row selects its part, frames the camera on it in every view, switches the colours on and keeps the view open, docked beside the model. It lists the chain of parts the part's load goes through, breadth first, down to the floor or to where it ends (`loadChain`, read off the reactions the simulation handed on and its own `loadPath`; a part lying on the floor hands its load to the floor). On the model the chain is outlined and every other part steps back. The other places to look at follow, worst first (`problemPlaces`).
- **Level 3, why and what to do.** The part's numbers, where it hands its load, everything said about it (the same sentences as the summary), and what to do (`adviceFor`: a support, a thicker part or a shorter span, where the load ends, the gap of a joint across air, overloaded pins, the values that are missing, each contact's own advice).
- **Moving between levels.** Breadcrumbs lead to each level; Esc goes back one, from level 1 it closes. A part picked on the model while the view is docked becomes its part.
- **Calm.** A label on the model is loud only for what fails (critical, no support, overloaded pins, a broken load path, a joint across air, a contact that is a real problem); a warning, a doubt or a contact to look at is said quietly. An ok part is grey in the table, never green: an "ok" is no proof.
- **Each label once.** In the four-view layout only the 3D quadrant draws the statics labels, the gap and load labels.
- **Nothing new is computed.** Every level reads the one memoised simulation; `utils/staticLevels.ts` only puts its answers together.

## Consequences

- The chain is what was computed: in a loop the simulation broke at one part ([decision 0025](0025-loops-are-closed.md)), and the chain follows that order. The part's own notes say when its numbers are unsure.
- The docked view covers the properties card on the right; its level 3 holds the same numbers.
- The fork's mock-up's "labels only where something does not hold" is softened to "only problems loud": a quiet label still says a warning or a doubt, so nothing is hidden.
