# 0158. A cutout dragged on the part drawing keeps its reference edges; the drawing shows what the DXF cuts

- **Status:** Accepted, 2026-11-29
- **Code:** `utils/cutoutDrawing.ts` (`drawingShapes`, `sheetToFace`, `movedCutout`), the store's `updateCutout`; `components/modelling/CutoutDrawingEditor.tsx` in `components/panels/ShopDrawingsPanel.tsx`
- **Guard:** `tests/unit/replace-and-cutout-drawing.test.mjs`, `tests/e2e/124-cutout-on-drawing.spec.ts`

## Context

A cutout was placed by typing its distances into the card's form; the fork had a browser prototype for placing it on the drawing.

## Decision

- **The drawing of the shop drawings.** With one part shown, the editor lays the part as the shop drawing does ([decision 0131](0131-the-part-front-names-its-edges.md)), with the outline, its notches and its holes from the rules the DXF cuts by ([decision 0132](0132-cutouts-that-share-an-edge-are-one-shape.md)), and the room's names of its sides.
- **Drag, then one change.** A cutout is dragged on the sheet; the movement is turned into one on the part's face and stored when it is let go, to tenths of a mm, kept on the part (it may reach an edge: a notch), measured from the same reference edges as before. One undo step per drag.
- **Typed from the edges.** Below the drawing the chosen cutout's distances from its reference edges are typed, and the edge each is measured from switched without moving it — the same placement as the card's cutout editor (`utils/cutoutPlace`).
- In the assembly workspace the drawing only shows.

## Consequences

- Not built: clicking an edge to measure from it, dragging a size, a short help on choosing the reference edge and a round hole's centre.
