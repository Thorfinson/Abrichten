# 0001. The smallest dimension of a board is its thickness

- **Status:** Accepted, 2026-11-01. Superseded by [0028](0028-a-part-may-name-its-thickness.md).
- **Code:** `utils/boardFace.ts` (`boardFace`, `faceAreaSqm`, `edgeBandingLengthMm`)
- **Guard:** `tests/unit/calc-face.test.mjs`

## Context

Cost, edge banding, DXF outlines, boring rows and nesting each took a board's face from its named dimensions. That was wrong for side panels and backs, whose thickness sits in a different dimension: a side panel was costed as 18 × 570 mm.

## Decision

The smallest of a board's three dimensions is its thickness, and the other two are its face. Every calculation that needs the face asks `boardFace`. Edge banding E1/E2 runs along the first face axis and E3/E4 along the second.

## Consequences

- It no longer matters how a board is rotated, or which of width, height and depth holds the thickness.
- A new calculation that works on the face must use `boardFace` and must not read width and height directly.
