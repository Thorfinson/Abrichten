# 0200. A bracket's screws may state how they are split, and a bracket reaches over a gap

- **Status:** Accepted, 2026-11-29
- **Code:** `utils/drillings.ts` (`jointDrillings`, `bridgedGap`, `fixedIntoEach`, `EACH_MIN_ON_PART_MM`), `Fastener.intoA`, `utils/drillingBodies.ts`, `components/panels/JointDialog.tsx`
- **Guard:** `tests/unit/bracket-split-gap.test.mjs`, `tests/e2e/150-bracket-split-gap.spec.ts`

## Context

A bracket's own screws are fixed into each part from outside the joint ([decision 0130](0130-a-bracket-screw-goes-into-one-part.md)). Two things from use on a real project that record left open:

- **The split.** Half of the pieces went into each part, whatever the bracket. A bracket with two holes in one leg and four in the other, or one screwed into wood on one side and fixed otherwise on the other, could not be entered; the drilling list then drilled holes that are not there and left out some that are.
- **A gap.** Every drilling of a joint is placed from where its parts touch ([decision 0030](0030-every-drilling-from-one-list.md)). A bracket that holds two parts with air between them — a shadow gap, a panel set off from a frame — has no such place: the list said "the parts do not touch" and drilled nothing.

## Decision

- **A stated split.** A fastener fixed into each part may state how many of its pieces go into part A (`Fastener.intoA`, 0 up to its quantity); the rest go into part B. Of stated positions the first `intoA` are part A's. Each part's pieces are spread along the contact on their own. Not stated: half and half, the one more of an odd count into part A and said, stated positions alternately — as before.
- **Two sizes, two rows.** Screws of different size for the two legs are two rows, each with all its pieces in one part (`intoA` 0, or the quantity).
- **Over a gap.** Two parts that are apart along one room axis and overlap across it, on a joint with fasteners fixed into each part, are drilled when the bracket reaches over: its corner stays on the part that meets with its face, its other leg starts there and runs over the gap onto the part that meets with its edge. A screw sits in the middle of the piece of leg that lies on its part. A plate across a seam lies half on each part. The list says that the gap is bridged, and how wide it is.
- **A leg that does not reach.** The leg must lie on the part at least 15 mm (`EACH_MIN_ON_PART_MM`, a guide value: a bracket's holes are not known). Less: nothing is drilled, and the list says so and asks for a longer bracket. It never drills a hole into air or at the very edge without a word.
- **Only for screws fixed into each part.** A through-screw, a dowel or a cam on parts that are apart has no contact to be drilled along, as before, and is said per row. With a part between the two (a filler, [decision 0123](0123-a-fastener-may-go-through-a-third-part.md)) and a leg that reaches over it, the through-screws go through it and the bracket's own screws go into the two parts; with a leg that does not reach, the list says as before that such a screw cannot go through the part between.
- **One rule.** The bracket's body in 3D and the reach of its screws read the same gap (`bridgedGap`).

## Consequences

- Files without the field, and parts that touch, drill exactly as before. An older build keeps `intoA` unread and splits half and half.
- The order list counts the screws as entered (the row's quantity), as before.
- Not checked: whether the bracket itself carries across the gap. The structural check judges a gap by its own rule ([decision 0006](0006-air-counts-only-when-explained.md)) and does not read this one.
- Not modelled: the bracket's real hole pattern, two brackets with different legs on one joint (the first one's leg is taken), a bracket between parts that meet face to face.
