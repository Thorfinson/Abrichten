# 0112. Without WebGL the assembly instruction shows line pictures from the model geometry, said as such

- **Status:** Accepted, 2026-11-29
- **Code:** `utils/assemblyLinePictures.ts` (`assemblyLinePictures`), `utils/assemblyInstructions.ts` (`instructionPicture`, `InstructionImages.lines`), `utils/documentSet.ts`
- **Guard:** `tests/unit/export-documents.test.mjs`, `tests/unit/assembly-steps.test.mjs`

## Context

The pictures of the assembly instruction and the binder are drawn with WebGL (`utils/assemblySnapshots`). A script has no WebGL, so its instruction had no pictures at all; a picture that only looks like the 3D view must not be taken for it.

## Decision

- **Line pictures from the geometry.** Without WebGL, the command draws each part as its box (position, size and rotation as the 3D view places it; cutouts, miters and machining left out), seen from the 3D pictures' direction in parallel projection, the faces turned to the viewer filled, the far ones first. As the 3D pictures: the whole model, then each step with earlier steps grey, the step's own parts in colour, later parts left out; one frame for all.
- **Said as such**, in the picture and under it: "Vereinfachtes Linienbild aus der Modellgeometrie (jedes Teil als Quader), keine 3D-Darstellung".
- **Accepted only when declared.** The instruction and the binder take an SVG picture only when the images say they are these line pictures (`InstructionImages.lines`); other SVG data, and anything but PNG or JPEG otherwise, is still left out.
- **The window is unchanged:** it prints the 3D pictures, and none where WebGL fails. The command's `"pictures"` setting gives line pictures (default) or none.

## Consequences

- An instruction made by a script shows each step; its pictures are recognisable as simplified.
- Overlapping or intersecting parts can be drawn in the wrong order (painter's order by face depth); the pictures are an aid to orientation, not a drawing.
- Not built: the 3D pictures without a window (a hidden Electron window or an offscreen renderer).
