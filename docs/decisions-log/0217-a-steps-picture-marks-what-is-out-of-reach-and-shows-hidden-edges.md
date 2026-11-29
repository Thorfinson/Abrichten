# 0217. A step's picture marks a fastener out of reach and shows the hidden edges of its parts; the step panel has a map

- **Status:** Accepted, 2026-11-29. Superseded in part by [0290](0290-the-step-panels-picture-shows-what-stands-after-the-step.md): the step panel shows what stands after the step, the rest of the piece as an outline, on the dark chrome, in place of the map.
- **Code:** `utils/stepPictureMarks.ts` (`stepPictureMarks`, `markColor`, `DASHED_PARTS_MAX`), `utils/toolPath.ts` (`toolEntry`, `ToolBlock.at`), `utils/drillingReach.ts` (`ReachProblem.at`), `utils/assemblyLinePictures.ts` (the marks, the dashed edges, `stepMapSvg`), `utils/assemblySnapshots.ts` (the same in the 3D pictures), `components/panels/AssemblyModePanel.tsx` (the map)
- **Guard:** `tests/unit/step-picture-marks.test.mjs`, `tests/e2e/159-step-pictures.spec.ts`

## Context

The picture of a step shows what stands after it, its own parts in colour, and since [decision 0212](0212-a-step-says-what-it-builds-on-how-its-parts-come-in-and-when-a-prop-can-go.md) an arrow for the way each part comes in. Three things it did not show:

- **Where the trouble is.** A fastener the tool cannot reach was a sentence under the picture; which of the many screws it means had to be worked out from the names of two parts.
- **What is behind.** A part of the step that sits behind another was a few visible faces; where it goes on behind was a guess.
- **Where in the piece.** In the window a step shows what stands so far. For a step deep in a large piece, nothing said where in the whole piece it works.

## Decision

- **A mark where a fastener out of reach goes in.** One computation gives the marks of a step (`stepPictureMarks`), from the reach check's own reports and the point where the tool is put on, the near end of the path the check judges (`toolEntry`). Both kinds of picture draw them over the parts: a disc with "!" in the line pictures, a dot in the 3D pictures, in the palette's colour for the state ([decision 0181](0181-one-colour-per-state.md)): critical where a part of an earlier step is in the way, warning where the order within the step decides. At most eight per picture; the page lists every report in words and says what the mark is.
- **The edges of the step's own parts once more, dashed, through everything.** Where an edge is visible the dashed line lies on the solid one; where another part or the part itself hides it, it shows as a dashed line, as a drawing shows hidden edges. Only for the parts of the step, and only while they are no more than twelve, or the picture would be lines.
- **A map of the step in the step panel.** The whole piece as it will stand, grey, with the parts of the step in their colour, seen from the fixed direction whatever the step's own view, so it is the same frame from step to step. It is drawn from the model's geometry (`stepMapSvg`, the line pictures' code), needs no WebGL and costs no run.
- **No new field.** All of it is derived from the model and the steps.

## Consequences

- The pictures of the instruction and the binder change wherever a step has parts: the dashed edges are part of every step picture of up to twelve parts. Window and export command still draw the same, since both call the same functions.
- Not built, with the reason: a mark for a part that needs a temporary support — that is known only from the statics of what stands after the step, a run per step that drawing a picture does not make; the step's page says it in words under "After". An exploded view of a step (its parts drawn out along their way in) would need a choice per step in `AssemblyStep.view`, a new field. A short animation per step and per part.
