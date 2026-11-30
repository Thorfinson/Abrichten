# 0324. A step is read first and planned one click away; the overview is a filter, not a second list

- **Status:** Accepted, 2026-11-30. Supersedes in part: [0183](0183-the-assembly-workspace-has-three-levels.md) (what the overview shows; the breadcrumbs) and [0292](0292-a-steps-parts-move-by-checked-rows-and-deleting-a-step-asks-twice.md) (where a row's menu and the planning buttons stand). The three levels, the checked rows with one action and the delete that asks twice are unchanged.
- **Code:** `components/panels/AssemblyModePanel.tsx` (the step's heading, the edit tools, the footer), `components/panels/AssemblyLevels.tsx` (`LevelCrumbs`, `AssemblyOverview`), `components/panels/AssemblyStepParts.tsx` (a row's menu), `utils/assemblyLevels.ts` (`OVERVIEW_FILTERS`, `stepFacts`, `overviewSteps`, `overviewCounts`), `store/useUIStore.ts` (`assemblyEdit`, `assemblyOverview`); words under `montage.edit`, `montage.level.filter`, `montage.level.none`
- **Guard:** `tests/e2e/263-step-panel-reading.spec.ts`, `tests/e2e/264-assembly-overview.spec.ts`, `tests/unit/assembly-levels.test.mjs`

## Context

The step panel serves two people, often the same person at two times: one plans the steps, one follows them at the bench. It was built for the first. A title field, a note box, a row of ↑ ↓ "+ Step" "Split" "Merge" "Delete step" and a bottom row of "Suggest an order", "Suggest from here" and "Print instructions" framed every step; in German and at 1280 px the rows wrapped. The step's number stood three times in the panel (breadcrumbs, pager, badge), beside the band and the timeline.

The overview (level 1) listed every step with its parts and fasteners. The step list on the left already lists every step. What the plan asks for was one sentence of five counts above the list (UI review of 2026-11-30).

## Decision

- **A step is read first.** Its title is a heading with its number and the count ("74 / 76"); its note is text. No field and no planning button stand on a step as it is shown.
- **"Edit" shows the planning tools:** the title and the note as fields, earlier, later, "+ Step", "Split", "Merge", "Suggest from here" and "Delete step" (it still asks twice), each part row's "move to step" menu, and the step's picture view. The switch stays on from step to step, since someone planning plans every step; it is not saved. The boxes of the part rows and their one "move to step" stay as they are.
- **A step without parts starts with the tools,** since there is nothing to read yet, and keeps them while it is shown, also once parts are added. They can be closed.
- **The tools are two rows that do not wrap,** also in German at 1280 × 720. The bottom bar keeps one button, "Print instructions".
- **"Suggest an order" replaces the whole plan,** so it stands with the overview. "Suggest from here" belongs to a step and stands with its tools.
- **The step's number stands once in the panel:** in the step's heading. The breadcrumbs say "Overview › Step" on one line; beside a hand move, where the heading is not shown, they say "Step 74" and the hand move by the part's number. The pager is ‹ ›. The band above the canvas keeps its own line.
- **The overview is a filter.** The plan's summary is a row of chips, each with its count: needs attention (a part that cannot be put in or may not, a fastener the tool cannot reach), temporary support, two people, cannot be undone, and all steps. Below them stand only the steps the chosen chip matches, each with what it is about in one line: the lead of the step's own line and its parts as chips, the weight for two people, why it cannot be undone. It starts on what needs attention; "all steps" is one more chip.
- **Never a false OK in a count.** A chip that reads the checks of the steps shows "…" while they are worked out, never 0; a filter that matches nothing says what the checks found, with "no proof".

## Consequences

- Someone following the steps sees what to do without reading around planning tools; someone planning has them after one click, on every step.
- The older end-to-end specs open "Edit" before they type a title or split a step, read the step's number in its heading, and choose "all steps" to see every step in the overview.
- Not built: the phases of the plan with their step ranges in the overview; a plan-level "this order is a suggestion" in place of the same note on every step (it needs a field).
