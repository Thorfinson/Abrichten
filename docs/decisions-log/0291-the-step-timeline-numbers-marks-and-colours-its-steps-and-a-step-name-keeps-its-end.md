# 0291. The step timeline numbers its steps, marks the shown one and colours a step by its worst mark; a step's name keeps its end

- **Status:** Accepted, 2026-11-30. Superseded in part by [0326](0326-the-step-list-says-a-runs-shared-words-once-and-never-cuts-a-name.md): the step list cuts no name; a name keeps its end only where it has one line, in the band and the overview.
- **Code:** `utils/assemblyFrame.ts` (`stepNameParts`, `timelineLabelEvery`, `timelineNumbered`), `components/panels/AssemblyWorkspace.tsx` (`AssemblyTimeline`, `StepName`, `AssemblyStepList`, `AssemblyBand`), `components/panels/AssemblyLevels.tsx` (`AssemblyOverview`)
- **Guard:** `tests/unit/assembly-frame.test.mjs`, `tests/e2e/230-assembly-timeline.spec.ts`

## Context

The timeline at the foot of the canvas was one grey pill per step, without a number, a mark for the shown step or a state: 75 identical pills that read as a loading skeleton. It was wider than the canvas from about ten steps, so its ‹ › buttons were cut off. In the step list a suggested step's name was cut at its end — "Unterkonstruktion: Küche › Gestell, Fe…" — so every row read alike and the part that tells the steps apart was gone (UI review of 2026-11-29, 6.3).

## Decision

- **Numbers:** every pill carries its number while the steps are no more than 24; up to 60 every fifth, beyond every tenth; always the first, the last and the shown one.
- **The shown step** is taller than the others, with a ring and its number, and `aria-current`.
- **A step with a mark** — a temporary support, a fastener out of reach, a part that cannot or may not be put in — is in the colour of its worst mark, from the same marks as the step list and the overview ([decision 0183](0183-the-assembly-workspace-has-three-levels.md)) and the palette ([decision 0181](0181-one-colour-per-state.md)); its tooltip says the step's name and what it asks attention for. A step without one is neutral, those before the shown one a shade lighter. While the marks are being worked out ([decision 0260](0260-the-checks-that-cost-a-run-are-worked-out-in-workers-once-per-version-and-only-while-shown.md)) the timeline says so with the pulsing "…", and no pill reads as checked.
- **It scrolls, it does not clip:** the box keeps inside the canvas, the ‹ › buttons stay whole at its ends, the strip of pills between them scrolls (also with the wheel) and brings the shown step into the middle when it comes near an end.
- **A step's name keeps its end** where its row is narrow: what follows the last separator — " › " of an assembly path, ": " after a kind, ", " — stays whole, the head before it gives way with "…"; a name without one is cut at its end as before. The whole name is the tooltip. The same in the step list, the band and the overview.

## Consequences

- The timeline answers at a glance where the shown step is and which steps ask for attention.
- The timeline positions itself in the canvas as before (`absolute`, above the HUD); a shared bottom bar of the canvas may take it as it is.
