# 0469. A drilling paper says every measure it needs, and draws no hole at a place nobody knows

- **Status:** Accepted, 2026-12-22. Replaces the guessed runner heights of the boring list (W1 of the [known defects](../known-defects.md)) and the "never larger than life" of [decision 0207](0207-one-part-drawn-alone-is-its-part-sheet.md), which counted a px as a millimetre.
- **Code:** `utils/drillings.ts` (`Drilling.across`), `utils/drillingText.ts` `drillingIntoText`, `utils/drillingTree.ts`, `services/boring-calc.ts` `hardwareBoring` (`runnerHeightUnknown`, `fromFrontMm`), `utils/binderDrawings.ts` (`paperScaleText`, `shopDrawingsHtml`), `utils/drillingNotes.ts` (`partPaperNotes`, `noteGroups`), `utils/drillingDiagram.ts` `drillingMarks`
- **Guard:** `tests/unit/fastener-across.test.mjs`, `tests/unit/calc-face.test.mjs`, `tests/unit/part-front.test.mjs`, `tests/unit/part-sheet.test.mjs`, `tests/unit/sheet-preview.test.mjs`, `tests/unit/fastener-crossing.test.mjs`, `tests/e2e/211-shop-drawings.spec.ts`

## Context

Someone who drills from the papers has the paper and the piece, nothing else. Three things on it were missing or wrong:

- A hole into an edge had X and Y on the part's face and the name of the edge: the place along the edge, but not across the thickness. The list assumed the middle and did not say so.
- A drawer runner got two rows of holes at heights the app had made up ("spread evenly"), drawn and numbered like every other hole, with a note beside them that they were guessed.
- The drawing of a part said "1:1" where a px stood for a millimetre. A printed px is 1/96 of an inch, so the sheet came out at about 1:4. The 100 mm bar under it was right and contradicted the number beside it.

## Decision

- **A hole into an edge says its measure across the thickness**, from a face named in the room: "edge E3 left, in the middle (9 from the top)", "edge E1 bottom, 12 from the left". The words come from one place, so the list, its CSV, the part sheet, the binder, the shop drawings and the DXF say the same. Holes that differ in this measure are different lines of the list.
- **A hole at a height nobody stated is not drawn.** A runner gives no holes. Its note says that the height is not known, how far from the front edge the screws sit on the 32 mm grid, that this is a guide value and the maker's sheet comes first, and that the height is marked from the drawer. A runner entered on a part of the drawer's box says the same of the cabinet's wall, measured to the runner's own length, not the drawer's.
- **A hole is measured where it is drilled from.** A clearance hole through a part's width goes in at the far edge: X, Y and the stroke on the drawing start there, not at the seam where the screw comes out.
- **A part's own paper carries its notes.** What is not drilled and which screws meet stands under the holes on the part sheet, on the card and in the DXF. A nail, which needs no hole, is not said there. In the lists the screws that meet stand first, under a heading of their own: their holes are drilled, so "not drilled" was wrong.
- **Holes at one place of a drawing carry their numbers together** ("9, 10"), instead of two numbers printed over each other.
- **The scale on a drawing is the scale on paper**, at 96 px to the inch: "1:3.4", "1:15". The bar stays what a print is checked against, because a print fitted to the page has another scale. One box wider than its page is enough for the browser to print the whole document smaller, so the drawings stay within a portrait page and the parts list has landscape pages. "Never larger than life" now means life on paper: a small part's sheet draws it at 1:1.

## Consequences

- The runner's holes are gone from the list, the drawings, the DXF and the 3D view of every project that has a runner on a side, and a note stands in their place. Where they go in the cabinet's wall still cannot be entered: a fitting has no place in the model.
- Lines on narrow cards get longer by the measure across the thickness.
