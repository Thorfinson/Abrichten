# 0390. The parts list of the shop drawings is the cut list: its rows from the cut list's builder, laid out by the function the cut list's own print uses

- **Status:** Accepted, 2026-12-01
- **Code:** `utils/cutListDocument.ts` (`cutListBodyHtml`, `cutListOfPart`, `cutListBodyStyle`, `CutRow.ids`; `cutListPrintHtml` is its title and that body), `utils/binderDrawings.ts` (`partsListSection`, `shopDrawingsHtml`)
- **Guard:** `tests/unit/shop-drawings-parts-list.test.mjs`, `tests/unit/design-outputs.test.mjs`, `tests/e2e/118-design-outputs.spec.ts`, `tests/e2e/100-documents-headless.spec.ts`

## Context

Every workshop document has one builder ([decision 0110](0110-every-workshop-document-has-one-builder-for-window-and-script.md)), and the cut list lists what is sawn ([decision 0384](0384-the-cut-list-lists-what-is-sawn-and-the-fasteners-stand-in-the-order-list.md)). A survey of the outputs found the cut list built three times: by its own builder, by the workshop binder's cut list section ([decision 0391](0391-the-workshop-binder-takes-its-cut-list-and-its-order-list-from-those-lists-own-builders.md)), and at the end of the shop drawings' print, whose parts list was put together in `partsListSection` from the parts themselves.

That third list had drifted from the cut list. For the same part it gave:

| | The shop drawings' list | The cut list |
|---|---|---|
| Layout | a table per assembly under the assembly's name | one table with the assembly as a column |
| Edges | "E1 hinten" | "E1 hinten · 2 mm", with the band's thickness the cut size allows for |
| Cutouts, machining | both columns always, each line with its number on the drawing ("M1 …") | a column only when a part has one; the surface finish and "one piece with …" in the machining column; a cutout a resize cut back, said |
| Part role | not said | a column once a part has a role |
| Below the table | nothing | the edge banding in metres, and the parts banded without a band thickness |
| What is not sawn | the names in one line | a table with assembly, size and role |
| What the list leaves out | not said | unticked assemblies, doubled labels, an entries file that cannot be read |

The sizes agreed: both read `cuttingDims`. Nothing checked that they would keep doing so.

The repository's owner approved the point as this record states it: the list stays in the print as the key to the drawings, its rows come from the cut list's builder, and nothing in it may differ from the cut list's print for the same parts (2026-12-01).

## Decision

- **The list is the cut list.** `partsListSection` calls `cutList` with the view the cut list opens with — every sawn part that counts, by its number, not grouped — and with the notes of the design module the drawings were given. It puts no row together itself.
- **One function lays the list out on paper.** `cutListBodyHtml` is what the cut list's print holds below its title: what the list leaves out, the table of the sawn parts, the edge banding total, the parts banded without a band thickness, and the parts not sawn with their sizes. `cutListPrintHtml` is its title and that body; the shop drawings put the same body under their heading "Cut list". A part therefore reads the same in both, character for character.
- **A part's own sheet holds that part's row.** `cutListOfPart(list, id)` narrows the list to the row of one part: under the whole list's columns, with the edge banding of that row; without the parts not sawn and without the notes on what the whole list leaves out. The row is found by the part's id (`CutRow.ids`, new: a row names its parts), not by its label, since two assemblies with one short word give two parts one label.
- **The view is the cut list's start, not its panel's.** The sort, the filters and the grouping of the cut list's panel are that panel's own; the shop drawings always list every part.
- **The drawings' document keeps its own style.** The list's cell rules (`cutListBodyStyle`) are scoped to the box the list stands in (`data-parts-list`), so no other table of the document — a part sheet's table of holes — is touched.

## Consequences

- **Documents that changed:** the shop drawings of all parts and each part's sheet, in their parts list only, by every row of the table above. Under each drawing the lines are what they were, with the numbers of the drawing ("M1 …", the cutout's number): the list no longer repeats those numbers. The cut list's own print and CSV are byte for byte what they were.
- The list says once more what the head of the shop drawings says already (doubled labels, an entries file that cannot be read), on the page the list stands on; and it says that unticked assemblies are left out, which the shop drawings did not say anywhere.
- A part's sheet builds the whole list to take its row: a few milliseconds for a project of more than a hundred parts. The export command does that once per part.
- A change to the cut list's columns or words shows in the shop drawings at once; `tests/unit/shop-drawings-parts-list.test.mjs` holds the two against each other in German and English, with and without the design module, and reads in the source that `partsListSection` builds no cell.
- **Not changed:** the workshop binder's drawings section has no parts list of its own; the binder holds the cut list as a section ([decision 0391](0391-the-workshop-binder-takes-its-cut-list-and-its-order-list-from-those-lists-own-builders.md)).
