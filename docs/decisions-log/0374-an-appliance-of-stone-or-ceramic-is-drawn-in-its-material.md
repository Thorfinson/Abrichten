# 0374. An appliance of stone or ceramic is drawn in its material, not as a steel box with a glass front

- **Status:** Accepted, 2026-11-30. Supersedes in part [0371](0371-every-material-has-a-look-in-one-table-and-a-material-may-name-one.md): which appliances are drawn as a box with a front.
- **Code:** `utils/realisticLooks.ts` (`partLooks`)
- **Guard:** `tests/unit/realistic-looks.test.mjs` ("an appliance of stone or ceramic is drawn in its material")

## Context

Decision 0371 draws every part of the role "Appliance" as its box in brushed steel with a dark glass front, a steel front when its material is a metal. That fits an oven, a dishwasher or a hob. It does not fit an appliance that is the material itself: a ceramic sink, modelled from the plates of its basin with the material ceramic, was drawn as steel plates with a black front, in a kitchen whose other parts looked as they will.

## Decision

- **A part of the role "Appliance" whose material is of the category stone** (stone, slate, granite, marble, ceramic) is drawn in that material's look on every place, like any other part of that material: its faces, its edges, the rims of its cut-outs, and the place that is an appliance's front.
- **Every other appliance stays the box of 0371:** one of a metal, of a panel or wood standing in for it, or without a material in the project. The model says nothing more of those, and a box with a front is the honest picture.
- **Nothing else changes:** the role still decides how the part counts in the lists and the statics; this is how it is drawn in the realistic look, and nowhere else.

## Consequences

- A sink or a basin of stone or ceramic looks like one. A stone slab given the role "Appliance" for another reason is drawn as stone too, which is what it is.
- An appliance of glass is still the steel box with the glass front: no case of it was at hand, and a box says less wrong than a block of glass would.
