# 0271. Labels in a drawing never overprint each other, and a drawing's choices stand above its preview

- **Status:** Accepted, 2026-11-29
- **Code:** `utils/planSet.ts` (`placeLabel`, `labelWidth`, `LabelBox`, `planSheetSvg`), `components/panels/ShopDrawingsPanel.tsx`
- **Guard:** `tests/unit/plan-set-labels.test.mjs`, `tests/e2e/211-shop-drawings.spec.ts`

## Context

In the plan set of the published example two connections behind the cooker printed their names at the same spot, an unreadable smear, and a room element's name ran over a part's label; that goes on paper. A room element's name was always written just above its outline's corner, a wall's just above its line, whatever stood there; only the part labels left out one that would lie on another. In the shop drawings the part picker stretched across the footer and pushed the checkbox and the buttons into a second row; that checkbox did not use the shared check style.

## Decision

- **A label gives way.** Every label of a plan sheet that is not turned takes a place where it overprints no label placed before it (`placeLabel`): the part labels first (as before, one that does not fit is left out), then the names of the walls, then those of the room's elements. A name tries its places in order — just above the outline's corner, below the outline, above its right end, inside its top — and, where none is free, moves up a line at a time (down where the sheet's top is in the way) with a thin leader line back to the corner it names. A label alone stands where it stood before.
- **The choices of a drawing stand above its preview** in a toolbar: the part, "one part per page" (with the shared check style), and the cutouts of the one part shown. The footer holds the actions only, in one row.

## Consequences

- Text sizes are estimated (the drawing has no text metrics): `labelWidth` takes 0.55 × the font size per character, as the part labels did. Turned labels (a wall's name at the right edge, the vertical part labels) are not moved.
- A crowded corner can stack several names above it; each keeps its leader to its element.
