# 0207. One part drawn alone is its part sheet

- **Status:** Accepted, 2026-11-29. Superseded in part by [0333](0333-the-sheets-label-is-the-parts-number-the-waste-is-the-one-measure-and-the-shop-drawing-is-read-on-the-screen-one-sheet-at-a-time.md): on a part sheet the drillings are a table, and the panel opens on one part's sheet.
- **Code:** `utils/binderDrawings.ts` (`boardSvg` `sheet`, `partDrawingsSection`, `DrawingContext.sheets`), `components/panels/ShopDrawingsPanel.tsx`
- **Guard:** `tests/unit/part-sheet.test.mjs`, `tests/e2e/100-documents-headless.spec.ts` (the window's print of one part against the command's file)

## Context

The part drawing shows a part's outline, cutouts, drillings, machining and key dimensions, with its lines below. It was a card of 200 px, made to stand beside others, also when one part was drawn alone in the shop drawings panel or written as a file of its own by the export command ([decision 0110](0110-every-workshop-document-has-one-builder-for-window-and-script.md)). At the bench a single part needs a drawing large enough to read a drilling's place.

## Decision

- **One part alone is a sheet.** Drawn alone, a part takes a page of its own: its face up to the page's width, never larger than life, its lines below in a readable size. The panel's choice of one part and the export command's file per part are part sheets; nothing is chosen for it.
- **All parts as sheets on request.** "One part per page" in the shop drawings panel prints every part as its sheet. Without it, all parts are cards side by side, as before; the workshop binder keeps the cards.
- **The same drawing, not a second one.** A sheet is the part drawing at another scale: the one rule for every picture of a part still draws it, with its 100 mm bar, which is the measure to check a print against.

## Consequences

- The export set's `partDrawings` files change: larger drawings, one page each.
- Not built: the story stick. It must print at full size over several pages, and a print that was scaled is a wrong measure; it needs a check scale on every page and a way to join the pages first.
