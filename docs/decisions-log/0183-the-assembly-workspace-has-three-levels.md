# 0183. The assembly workspace has three levels; a step that cannot be undone gets a hold point

- **Status:** Accepted, 2026-11-29. Superseded in part by [0324](0324-a-step-is-read-first-planning-is-one-click-away-and-the-overview-is-a-filter.md) (the overview is a filter with the steps it matches, not the list of all steps; the breadcrumbs) and [0325](0325-a-hand-move-draws-its-pictures-without-asking.md) (a hand move draws its pictures without asking).
- **Code:** `utils/assemblyLevels.ts` (`stepMarksOf`, `stepTraits`, `cannotBeUndone`, `jointsOfLine`, `partsOfLine`), `components/panels/AssemblyLevels.tsx` (`LevelCrumbs`, `AssemblyOverview`, `HoldPoint`, `AssemblyHandgrip`), `components/panels/AssemblyModePanel.tsx`, `store/useUIStore.ts` (`assemblyLevel`, `assemblyFocus`, `setAssemblyLevel`)
- **Guard:** `tests/unit/assembly-levels.test.mjs`, `tests/e2e/137-assembly-levels.spec.ts`

## Context

The step panel showed one step at a time with everything about it at once: parts, fasteners, hardware, build state, putting in, the check list, key dimensions, design entries. There was no place to see all steps with what each asks for, and no place for one hand move — one screw line, one part — with its own picture and check. A gluing step, which cannot be taken back, looked like any other.

## Decision

- **Three levels** with breadcrumbs: 1 the overview — every step with its parts and fasteners, its marks (a temporary support a warning; a fastener the tool cannot reach or a part that cannot be put in any more critical; a way that may be blocked unknown), "2×" for two people and "↯" for a step that glues; 2 the step as before; 3 the hand move — one line of fasteners (what it joins, the reach of its fasteners, what the drilling list does not drill for its joints) or one part (putting it in, a temporary support, two people, its key dimensions at the step), each with a picture drawn on request with its parts in colour and the rest grey, and the workshop tips that belong to it ([decision 0185](0185-workshop-tips-carry-their-source.md)). Esc goes back one level: from a hand move to its step, from a step with nothing selected to the overview. Showing another step brings a hand move back to its step.
- **The marks have the palette's severities** ([decision 0181](0181-one-colour-per-state.md)), the same in the step list and the overview, worked out once.
- **A hold point** where a step cannot be undone (its check list has glue): dry fit first, two people when the check list asks for them, the temporary support it needs, the plumb, level and diagonals to check before the glue sets, and what to do if it does not fit — stop before gluing.

## Consequences

- Everything on the three levels is read from the checks the step panel already shows, in their words; nothing is judged twice.
- Not built: build sections that end in a stable, measurable state; storing the persons, the insertion direction and the temporary supports with a step; the form of the instruction (open decision in the backlog).
