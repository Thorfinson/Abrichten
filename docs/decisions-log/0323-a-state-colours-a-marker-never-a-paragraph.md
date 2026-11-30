# 0323. A state colours a marker, never a paragraph

- **Status:** Accepted, 2026-11-30. Extends [0181](0181-one-colour-per-state.md) (one colour per state): that record says what a colour means, this one how far it reaches.
- **Code:** `components/panels/StepLines.tsx` (`StateDot`, `StateMark`, `leadClass`, `StepLineView`, `LineBody`), `utils/assemblyInstructions.ts` (`StepLine.state`, `lineWarns`, `linePrintHtml`), `components/panels/AssemblyLevels.tsx` (`HoldPoint`, `AssemblyOverview`), `components/panels/AssemblyStepParts.tsx`, `components/modelling/CompensationStepSection.tsx`, `design/DesignMarks.tsx` (`DesignStepSection`)
- **Guard:** `tests/unit/step-panel-colours.test.mjs`, `tests/unit/instruction-print-lines.test.mjs`, `tests/e2e/262-step-panel-list.spec.ts`

## Context

Decision 0181 gave each state one colour. It did not say where the colour goes. In the assembly workspace's step panel a line that asked for attention was amber as a whole (`warn: true` coloured the line), so "Two people …", "Made to measure …" and "Not checked at this step: <every part the check cannot rate>" were screens of amber text. A new step without parts showed one screen of amber that listed every part of the piece. Amber paragraphs read as alarm and are hard to read; when most of a page is amber, the colour says nothing. The print did the same in bold (UI review of 2026-11-30).

## Decision

- **A state colours a marker:** a dot, a mark of a character or two ("!", "↯", "✂"), and the few words of a line's lead. The sentence stays in the body colour.
- **A line has a state, not a flag.** Critical: a part that cannot be put in any more, a fastener the tool cannot reach behind a part of an earlier step, a key dimension out of its limits. Warning: two people, a temporary support, a part only placed, what must not be loaded yet, what cannot be undone. Not known: a weight or a wall fixing's capacity that is not entered, a way a turned part may block, a key dimension the check cannot decide. Not checked: the parts the statics cannot rate at a step. A line without a state informs and carries no marker.
- **Not checked is not a warning.** It has its own state (slate) and is never painted or counted as one.
- **One place takes the colour.** In the step panel every file takes a state's text colour through `StateDot`, `StateMark` and `leadClass` of `components/panels/StepLines.tsx`; none writes `STATE_CLASSES.….soft` or `.text` itself. A frame may carry a state's border and tint: the hold point keeps its rule.
- **In print too.** A line with a state prints its lead in the state's print colour, bold (without a lead: a dot in that colour), and its sentence in black. No list item carries a colour; the hold point's title is the one coloured heading of a step's page.

## Consequences

- There is no amber, red or violet paragraph in the step panel. An end-to-end test reads the computed colours: nothing longer than a lead is painted in a state's colour, on any step.
- A weight not known and a capacity not entered are violet where they were amber: they were never warnings.
- The rule is held for the step panel and the printed step page. The findings list, the cut list's notes and the statics view keep their own use of the colours until they are looked at; the guard names the files it covers.
