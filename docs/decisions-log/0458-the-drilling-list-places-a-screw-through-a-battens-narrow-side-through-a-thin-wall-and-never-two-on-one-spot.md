# 0458. The drilling list places a screw through a batten's narrow side, through a thin wall into the part behind, and never two on one spot

- **Status:** Accepted, 2026-12-15. Builds on [0130](0130-a-bracket-screw-goes-into-one-part.md), [0376](0376-an-angle-sits-in-an-inner-corner-read-from-the-parts-boxes-and-its-joint-may-state-the-side.md) and [0454](0454-a-steps-screws-and-nails-are-drawn-where-the-drilling-list-places-them-and-driven-in-after-its-parts.md).
- **Code:** `src/renderer/src/utils/drillings.ts` (`jointDrillings`, `partBehind`, `spreadAlong`, `MIN_SPREAD_MM`)
- **Guard:** `tests/unit/drillings.test.mjs`

## Context

The step view draws the screws the drilling list places. Three kinds of real screws had no place, or a wrong one, so the view showed a joint without its screws:

- A block screwed onto a post through its narrow side. The list refused every screw that goes in through the part that touches with its edge. That is right for a panel, where the screw would have to be as long as the panel is wide, and wrong for a batten.
- An angle screwed through a thin wall into the post behind it. The list saw only the wall, and said the screw would come out of it.
- Two screws on a contact just as long as both end distances together. Both came to lie on the same spot.

## Decision

- **Through the part that touches with its edge**, where the joint or the fastener names that part and the fastener is longer than the part is wide there. The clearance hole goes through from the far edge. A shorter one is refused as before ("the joint screws through the part that touches with its edge").
- **A screw fixed from outside that is longer than its part is thick** goes on into the part right behind it, where one touches there, covers the place and holds the end of the screw. Each of the two gets its hole. With nothing behind, it would come out, as before.
- **Pieces spread along a joint keep at least 20 mm between them** (four times the diameter of a 5 mm screw). Where the end distances leave less, the pieces are spread over the length, and the list says that the end distance is not kept.

## Consequences

- The holes, the reach of the tool, the 3D bodies and the step view follow, because they read the same places.
- A joint of two pieces between 100 and 120 mm long gets its holes at a quarter of its length from each end; before, they were closer together than a screw allows.
- The statics already counted such a screw as reaching ([0406](0406-a-joint-the-drilling-list-cannot-make-holds-nothing-in-the-statics.md)); nothing changes there.
