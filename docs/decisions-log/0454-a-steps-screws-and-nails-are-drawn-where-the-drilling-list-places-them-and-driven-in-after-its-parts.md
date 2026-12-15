# 0454. A step's screws and nails are drawn where the drilling list places them, and driven in after its parts

- **Status:** Accepted, 2026-12-14. Builds on [0351](0351-a-steps-parts-move-into-place-along-the-way-the-check-found.md) and [0325](0325-a-hand-move-draws-its-pictures-without-asking.md).
- **Code:** `src/renderer/src/utils/stepFixings.ts` (`stepFixings`, `fixingPlay`, `driveProgress`, `headAt`, `drawsFixing`), `src/renderer/src/components/views3d/StepFixings3D.tsx`, `utils/assemblyLinePictures.ts` (`handMoveSvg` with its fixings), `components/panels/AssemblyLevels.tsx` (`AssemblyHandgrip`), `utils/toolPath.ts` (`toolLine`, now exported)
- **Guard:** `tests/unit/step-fixings.test.mjs`

## Context

A step listed its fasteners as lines ("6 × wood screw 4 × 40") and the hand move of a line said what it joins, but not where each piece goes in, from which side, nor how deep. That stood only in the drilling list and on each part's drilling diagram, one part at a time: who builds had to put the step and the drilling diagrams of both parts together in their head.

## Decision

- **A fixing is a screw or nail where the drilling list places it**, nowhere else: `stepFixings` takes the places `jointDrillings` gives the joints made in the step (the joints whose second part goes in there) and the side the tool is put on from `toolLine`, the same the reach check uses. Its head sits on that face, its point `length` mm in along one room axis. A piece the drilling list does not place (the parts do not touch, a part is turned, it would come out over a cut-out) has no fixing; the hand move's "not drilled" lines say why, as before. One place for where a piece goes: the drilling list.
- **Only what is driven along its axis is drawn**: wood screws, confirmat screws, nails. Dowels and biscuits go in before the parts meet, a cam connector is turned in its housing, a pocket screw goes in at an angle by a jig, and brackets and plates are drawn as bodies already (`FastenerBodies3D`).
- **In the step view they are driven in after the step's parts have moved in** (decision 0351): one after the other, a screw turning evenly, a nail fast at first, the whole within about 3 s after a short pause; with the same switch ("Show the move"), the same replay button, and ended the same way by a click or a key, every piece then in place. They are drawn over the model in the workspace's hue, so a piece inside a part is seen, and are never picked. Stepping back plays nothing; where nothing plays, they stand in place. The canvas carries `data-step-fixing="running"` while they go in.
- **A hand move of a line of fasteners shows its own pieces**: in the view the other pieces of the step are dimmed and the line's pieces are driven in at once; its picture draws them as a line from head to point with a dot at the head, sliding in where the motion is on and standing still where the system asks for less motion. Under the picture a line says how many of the line's pieces it shows and that the rest have no place in the drilling list. A part's hand move draws the pieces of the step's joints that touch it.

## Consequences

- The view and the hand move show where every placed screw and nail of a step goes in, from which side and how deep, without opening the drilling list.
- A joint whose pieces the drilling list cannot place shows fewer pieces than its line counts; the line under the picture says so, and the checks say why.
- Printed pictures do not draw fixings yet (not built: the instruction and the binder print as before).
- Not built: dowels, biscuits, cams and pocket screws as fixings; a piece through a turned part; a nail's direction other than the drilling list's.
