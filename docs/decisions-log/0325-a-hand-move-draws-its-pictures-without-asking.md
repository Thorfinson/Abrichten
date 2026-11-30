# 0325. A hand move shows its part and draws its pictures without asking

- **Status:** Accepted, 2026-11-30. Supersedes in part: [0183](0183-the-assembly-workspace-has-three-levels.md), where the picture of a hand move was drawn on request. The three levels stay.
- **Code:** `components/panels/AssemblyLevels.tsx` (`AssemblyHandgrip`), `utils/assemblyLinePictures.ts` (`handMoveSvg`), `utils/assemblySnapshots.ts` (`renderStepPicture`, unchanged); words under `montage.grip`
- **Guard:** `tests/unit/hand-move-picture.test.mjs`, `tests/e2e/265-hand-move.spec.ts`, `tests/e2e/200-no-long-tasks.spec.ts`

## Context

The hand move, level 3 of the step panel ([decision 0183](0183-the-assembly-workspace-has-three-levels.md)), is one part or one line of fasteners of a step. Opened on the published example it showed one line of small text with the part's name and size, a button "Draw the picture", and one sentence under "Check". The picture is the point of the level, and it was behind a button because drawing it was thought to hold the window. The breadcrumbs broke into three lines, the step's number under the word "Step" and the part's name cut. The UI review of 2026-11-30 asked to draw the picture without asking, or to fold the level into the parts table.

## Decision

- **The level stays,** and says what it is about: a part with its number as a chip, its name, its cut size and the way it comes in; a line of fasteners with what it joins, as chips.
- **Two pictures, neither behind a button.**
  - At once: a close-up drawn from the model's geometry (`handMoveSvg`), like the step's own picture ([decision 0290](0290-the-step-panels-picture-shows-what-stands-after-the-step.md)) — what stands after the step around the parts of the hand move, these in colour, the rest of the piece as an outline, the arrow of the way in. It is framed on the parts of the hand move with what is around them, so a small part is not a dot in a picture of the whole piece. No WebGL and no run: it costs a few milliseconds.
  - Once the window is idle: the picture as the print draws it (WebGL, `renderStepPicture`), in a room kept for it, so nothing jumps when it comes. Where WebGL draws none, that is said.
- **The limit is the window's:** no task over 400 ms on its thread ([decision 0260](0260-the-checks-that-cost-a-run-are-worked-out-in-workers-once-per-version-and-only-while-shown.md)). Measured on the example in a headless browser with software rendering, the picture as the print draws it is one task of 123 to 173 ms; an end-to-end test opens a hand move on the large fixture and holds the limit.
- **Its checks are lines** with a marker, a lead and chips ([decisions 0322](0322-a-steps-line-carries-its-parts-and-a-part-is-named-once.md), [0323](0323-a-state-colours-a-marker-never-a-paragraph.md)). The way in is said with the part, not as a check.
- **The breadcrumbs are one line:** "Overview › Step 3 › Regal 3"; a line of fasteners with a long name gives way with "…".

## Consequences

- A hand move costs one drawing of the print's picture each time it is opened or the plan changes. On a model much larger than the app is made for this may come near the limit; the test fails then, and the picture would go back behind a button.
- Not changed: the picture as the print draws it frames the whole piece or what stands, as the step's own view says ([decision 0184](0184-a-step-may-choose-its-picture-view.md)).
