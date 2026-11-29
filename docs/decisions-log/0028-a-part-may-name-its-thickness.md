# 0028. A part may name its thickness; otherwise the smallest dimension is the thickness

- **Status:** Accepted, 2026-11-28. Supersedes [0001](0001-smallest-dimension-is-thickness.md).
- **Code:** `utils/boardFace.ts` (`boardFace`), field `Board.thicknessAxis` (`types/furniture.ts`), turned with the part in `utils/projection.ts` (`worldAligned`)
- **Guard:** `tests/unit/calc-face.test.mjs`, `tests/unit/sim-shape.test.mjs` (the statics)

## Context

[Decision 0001](0001-smallest-dimension-is-thickness.md) made the smallest of a board's three dimensions its thickness. That fixed side panels and backs, but it is wrong for a part cut from a sheet thicker than its own height or width. An apron 600 mm wide and 15 mm high, cut from 18 mm sheet, was listed as 15 mm thick, nested with the 15 mm sheets, costed and labelled 15 mm in the DXF. Nothing let the part say which dimension is the sheet.

## Decision

- A board may name the dimension that is its sheet thickness: `thicknessAxis` is `width`, `height` or `depth`.
- Without it, the smallest dimension is the thickness, exactly as in 0001 (equal smallest: height, then depth, then width).
- The face is the other two dimensions, in the fixed order width, height, depth. Edge banding E1/E2 runs along the first face axis and E3/E4 along the second.
- Every calculation that needs thickness or face asks `boardFace`: cut list, nesting, cost, edge banding, DXF, shop drawings and boring list. The statics take where a part's cutouts are and what it weighs from it too, but compute how the part carries from its shape (see Consequences).
- The named axis turns with the part (`worldAligned`), like the grain direction.
- The properties card sets it ("Sheet thickness"); the loader keeps a valid value and drops anything else, with a load report.

## Consequences

- Old files name no axis and behave exactly as before.
- A part that names an axis changes its face, so its cutouts, edge banding and grain are read on the new face. That is the point of naming it, but cutouts entered before may then sit elsewhere.
- An older build ignores the field and treats the part by its smallest dimension again.
- The statics (`services/static-sim.ts` `buildMember`) bend a part about its smallest dimension, named axis or not. The sheet a part is cut from does not change how it carries, and with the named face a shelf naming its depth as thickness lost its payload and was rated "ok" with almost no stress, and a 15 mm high apron went from critical to ok, by the label alone. Where the two rules met (this record and the statics' rule that nothing reads "ok" where the model does not know, [0024](0024-unknown-is-not-checked.md)), the conservative choice was taken when the branches were merged: the mechanics follow the shape; cutouts (`cutoutBoxes`) and weight (`boardVolumeM3`) follow the named face, where the holes are. Guard: `tests/unit/sim-shape.test.mjs`.
