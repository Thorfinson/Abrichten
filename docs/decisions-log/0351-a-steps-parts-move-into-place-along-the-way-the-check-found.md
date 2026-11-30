# 0351. A step's parts move into place along the way the check found; what has no such way does not move, and the motion is a view only

- **Status:** Accepted, 2026-11-30
- **Code:** `utils/stepMotion.ts` (`orderInStep`, `stepMotion`, `motionProgress`, `startsMotion`, `MOVE_MS`, `STAGGER_MS`, `MOTION_CAP_MS`), `components/views3d/StepMotion3D.tsx`, `components/views3d/StepPicture3D.tsx`, `components/panels/AssemblyWorkspace.tsx` (the band's switch, the timeline's replay button), `store/useUIStore.ts` (`showStepMotion`, `setShowStepMotion`, `stepReplay`, `replayStep`); i18n `montage.stepMotion*`, `montage.stepReplay`
- **Guard:** `tests/unit/step-motion.test.mjs`, `tests/e2e/292-step-motion.spec.ts`, `tests/e2e/200-no-long-tasks.spec.ts`

## Context

The step view shows a step as a state: its parts are there, lit. How a part gets there is an arrow ([0350](0350-the-step-view-carries-the-prints-picture-language-each-kind-with-a-cap.md)) and a line in the step panel. The person who builds with the app asked for animations. [Decision 0217](0217-a-steps-picture-marks-what-is-out-of-reach-and-shows-hidden-edges.md) had left "a short animation per step and per part" as not built.

An animation of putting a part in is a claim: this is how it goes in. The insertion check ([0141](0141-a-part-must-come-in-along-a-straight-way.md)) knows one thing about that — whether a straight way from the front, above, the left, the right or the back is free of what was installed before — and says for some parts "not known" or "no way". A motion that looks better than that would be a false OK in pictures.

## Decision

- **What moves.** When a step is shown after an earlier one, each of its parts that has a free way starts where its arrow starts — a little way out along that way: the arrow's length, between 80 and 450 mm, the print's ([0212](0212-a-step-says-what-it-builds-on-how-its-parts-come-in-and-when-a-prop-can-go.md)) — and moves into its place in a straight line. About 0.9 s a part, eased out; one part after the other, 0.22 s apart, and closer where a step has many parts, so the whole ends within 2.5 s however many there are.
- **In the order the insertion check gives.** A part whose way passes another part of its own step goes in before that part; where the check says nothing, the step's own order holds.
- **What does not move.** A part with no free way, and a part whose way is not known: it fades in where it stands, with its mark where the arrows and marks are on. While the checks' result for the model as it is has not arrived, nothing is known and nothing plays: the step is shown as it stands, as before. The motion never shows a way the check did not find. **Turning and tilting are not checked, so they are not shown:** every motion is a straight line along one room axis.
- **When.** Forward only, from a step that was shown before: stepping back, entering the workspace and showing the same step again play nothing. A jump forward plays the step shown, not the steps passed.
- **Replay.** A button at the end of the timeline plays the shown step once more, whatever the switch says: a person who has the motion off still gets it on request.
- **The switch.** "Einbau zeigen" / "Show the move" in the band; remembered once chosen. Until then it is on — and off where the system asks for less motion (`prefers-reduced-motion`, read when the window starts), until the person turns it on. The arrows are not the motion's ([0350](0350-the-step-view-carries-the-prints-picture-language-each-kind-with-a-cap.md)): with the motion off they still say how the parts come in.
- **Visual only.** The motion moves the meshes the 3D view already draws, found by their name, and nothing else. The model, the selection, `viewHiddenIds`, Ctrl+A, the marquee, snapping and framing ([0288](0288-framing-leaves-room-for-what-lies-over-the-canvas.md)) read the model and are the same during a motion as without it; the step's numbers, arrows and marks stand at the parts' places from the start.
- **Ended at once.** A pointer press or a key ends it before anything else hears of the press (a listener on the window in the capture phase): every part is in its place with its own look, its place in the room brought up to date, when the click picks or the key acts. Any change of the step, the plan or the model, and leaving the workspace, end it the same way.
- **Never in a picture.** The printed instruction, the binder, the step panel's picture and the drawn step pictures build scenes of their own from the model and never read the view's scene, so none can catch a part on its way.
- **Nothing per frame but positions.** The motion is driven by time in the view's render loop, through refs: no React state per frame, no geometry, no check. A step change sets it up from the ways and arrows the view already has. No key was given to replay: the button is reached with Tab and plays with Enter or Space.

## Consequences

- Stepping forward through the plan reads as building the piece; a step with a part that cannot be put in shows that part appearing in place under its mark, not moving through what blocks it.
- The existing end-to-end specs that step through plans and then click parts are unchanged and pass with the motion on: the click ends the motion before it picks.
- `tests/e2e/200-no-long-tasks.spec.ts` steps through a piece of the example's size with the motion on.
- A part waits at its start until its turn, so a step of many parts shows them out along their ways for a moment, like an exploded view closing.
- Not built: a motion for stepping back (taking apart), a path that is not straight, parts that go in together as one unit moving together (the check asks each part alone), a callout that follows its part, a speed setting.
