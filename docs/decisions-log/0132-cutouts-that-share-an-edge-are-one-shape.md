# 0132. Cutouts that share an edge are one shape

- **Status:** Accepted, 2026-11-29
- **Code:** `utils/geometry.ts` (`cutoutProblems`, `cutoutLayout`, `unionOutline`), `utils/boardGeometry.ts`, `utils/dxf.ts`, `utils/cutoutPlace.ts` (`cutoutKind`)
- **Guard:** `tests/unit/cutout-touch.test.mjs`, `tests/unit/boardGeometry.test.mjs`

## Context

Two notches that share a stretch of edge were already built as one stepped notch. A hole inside the face had to stand free of every other cutout: a pocket drawn as two rectangles that meet (a sink with a step for the tap, a notch with a deeper pocket behind it) was refused as "overlaps or touches", and the part was built without it — a wrong part from the model as drawn.

## Decision

- **Touching rectangles join.** Any two rectangles that share a stretch of edge without overlapping are one shape: holes side by side are one stepped pocket, a hole beside a notch is part of that notch (and listed as a notch). Joining is transitive.
- **Still refused, and said:** rectangles that overlap (lists, statics and DXF would count the shared area twice), that lie closer than 1 mm without touching (a sliver), that meet at a corner point only, and a round hole that overlaps or touches anything. A ring of joined holes that cuts an island loose splits the part, as notches that cut across it do.
- **One layout.** `cutoutLayout` says which rectangles belong to the outline and which inner contours there are, with each contour's outline; the mesh and the DXF draw from it: the outline steps round a joined pocket, and joined holes are one closed contour on the CUTOUT layer, not rectangles on a shared edge.

## Consequences

- A file whose touching cutouts were refused before now builds them: the cut list, the shop drawing, the DXF and the statics get the cut as drawn, and the warning "not built" is gone. Nothing in the file changes.
- The shop drawing still draws each rectangle of a joined shape with its own outline (its numbers stay readable); the DXF is the cut.
