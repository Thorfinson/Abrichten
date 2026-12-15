# 0462. A screw through a cut end is drawn where it fits

- **Status:** Accepted, 2026-12-15. Refines [0456](0456-a-steps-angles-come-onto-their-parts-and-a-turned-parts-screws-are-drawn-through-its-cut-end.md).
- **Code:** `src/renderer/src/utils/stepFixings.ts` (`turnedFixings`)
- **Guard:** `tests/unit/step-fixings.test.mjs`

## Context

The screws of a brace or a diagonal were drawn across the middle of its cut end, spread along the longer side of it. Along the slope of the cut the turned part is thin at one side and thick at the other, so of two screws one sat too shallow and the other too deep, and a point that came out of the first part behind it was drawn back although a second batten lay there. Heads stood out of the wood where a person would simply have put the screw a little further up the slope.

## Decision

- **Side by side where there is room**: the screws of a row stand along the axis the part is turned about, where all go equally deep, if the end is wide enough for them (five diameters between two screws, three to the edge; EN 1995-1-1, table 8.2, pre-drilled). Else one behind the other along the slope.
- **The row stands in the middle of the end, or as near to it as it must for every screw to fit**: the point in the part it goes into, or in what already stands behind it at that step, with 2 mm of wood under it; the head on the turned part.
- **Where no place on the end fits, it shows**: the screw is drawn in the middle, its point where the wood ends and its head standing out by the rest. That is a screw of the wrong length, and the picture is right to look wrong.

## Consequences

- A head that stands out of a brace now means that the length in the joint does not fit there, not that the drawing chose a bad place.
- A part of a later step takes no point: the panel behind a post is not there yet when the post is screwed.
- Not built: a check that says so in words; a screw driven at a slant is still not drawn.
