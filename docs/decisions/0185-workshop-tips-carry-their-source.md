# 0185. Workshop tips are a framework, and every tip carries its source

- **Status:** Accepted, 2026-11-29
- **Code:** `utils/workshopTips.ts` (`WORKSHOP_TIPS`, `tipsFor`, `sourceLine`), the words in `i18n/*.json` under `tips`, `components/panels/WorkshopTips.tsx`
- **Guard:** `tests/unit/workshop-tips.test.mjs`

## Context

The backlog asks for workshop help from experience: what to watch, the tricks of the trade. Its risk is the content, not the code: advice without a source looks like the app's knowledge, and the app would pass on what nobody can check.

## Decision

- **A framework, not a body of knowledge.** A tip belongs to a kind of step (it glues, closes a frame, needs two people by weight, screws) or to a part (its role, the fasteners that go into it). Each has a statement, the reason for it, its source by its own title and publisher, and the kind of source (a handbook of a public research institute, a standard, guidance of a public authority, a rule of geometry).
- **Three tiers:** a short line at the step, a hint where the step comes up (the hold point, the hand move), and the whole tip unfolded with what, why and the source.
- **Only tips with a public, named source**, a handful: the assembly time of a glue joint and the clamping (Wood Handbook, chapter 10, FPL-GTR-282), the durability classes of wood glues where a joint gets wet (EN 204), lead holes for wood screws (Wood Handbook, chapter 8), equal diagonals for a square frame (plane geometry), the guideline weights for lifting (HSE, INDG143). The two-person rule by length is the app's own rule; no tip claims a source for it.
- The guard fails for a tip without its four texts in both languages, without a named source or kind, and for tip words without a tip.

## Consequences

- Adding a tip means naming its source; a tip whose source cannot be named is not added.
- Not built: tips per manufacturing step (plane, cut to length, drill), the moves in order, tips at the input fields.
