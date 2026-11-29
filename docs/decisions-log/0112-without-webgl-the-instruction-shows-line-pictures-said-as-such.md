# 0112. Without the window, the instruction's 3D pictures are drawn in a window that is never shown; without WebGL, line pictures from the model geometry, said as such

- **Status:** Accepted, 2026-11-29
- **Code:** `scripts/lib/hidden-window.mjs` (`renderPictures`), `scripts/lib/hidden-window.cjs`, `scripts/lib/snapshots-entry.mjs`, `utils/assemblyLinePictures.ts` (`assemblyLinePictures`), `utils/assemblyInstructions.ts` (`instructionPicture`, `InstructionImages.lines`), `utils/documentSet.ts` (`PicturesSetting`)
- **Guard:** `tests/unit/export-documents.test.mjs`, `tests/unit/assembly-steps.test.mjs`

## Context

The pictures of the assembly instruction and the binder are drawn with WebGL (`utils/assemblySnapshots`). A script has no WebGL, so its instruction had no pictures at all. A picture that only looks like the 3D view must not be taken for it, and nothing may appear on the screen of whoever works at the machine.

## Decision

- **The window's own pictures, in a window that is never shown.** The export command bundles the window's picture code (`utils/assemblySnapshots` with three.js, built with Vite) and runs it in an Electron window that is never shown and never takes focus (not in the task bar, no Dock icon), started as a child process without a console window, with nothing loaded from outside and a user-data folder of its own. Same scene, camera and colours as the window's print; the same project gives the same pictures on the same machine, other graphics hardware may draw them slightly otherwise (the manifest says so).
- **Line pictures where WebGL draws none.** Each part as its box (position, size and rotation as the 3D view places it; cutouts, miters and machining left out), seen from the 3D pictures' direction in parallel projection, the faces turned to the viewer filled, the far ones first. As the 3D pictures: the whole model, then each step with earlier steps grey, the step's own parts in colour, later parts left out; one frame for all.
- **Said as such**, in the picture and under it: "Vereinfachtes Linienbild aus der Modellgeometrie (jedes Teil als Quader), keine 3D-Darstellung"; and in the manifest's notes, with the reason the 3D pictures were not drawn.
- **The setting `"pictures"`:** `auto` (default: the 3D pictures, else line pictures), `render` (the 3D pictures or a refused run), `lines`, `none`.
- **Accepted only when declared.** The instruction and the binder take an SVG picture only when the images say they are these line pictures (`InstructionImages.lines`); other SVG data, and anything but PNG or JPEG otherwise, is still left out.
- **The window is unchanged:** it prints its 3D pictures, and none where WebGL fails.

## Consequences

- An instruction made by a script shows each step as the window would print it, or as recognisably simplified line pictures.
- In line pictures, overlapping or intersecting parts can be drawn in the wrong order (painter's order by face depth); they are an aid to orientation, not a drawing.
- The 3D pictures need Electron and Vite from the development dependencies (`npm install`); without them the command falls back to line pictures and says so.
