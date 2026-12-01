# 0394. In the sheet layout, what is not on sheets is one folded line per reason with its count; on paper, a count per reason with where its parts stand

- **Status:** Accepted, 2026-12-01. Supersedes in part [0134](0134-each-material-says-how-it-is-bought.md) (its sentence "What is left off the sheets is named with why": the reason is still said for every part; the names stand behind a fold on the screen and are not on paper).
- **Code:** `utils/nestingDocument.ts` (`leftOutGroups`, `LEFT_OUT_STANDS_IN`, `leftOutWhere`, `leftOutLine`, `notOnSheetsLines`), `components/panels/NestingPanel.tsx` (the section `nesting-left-out`), `utils/binder.ts` (the section `nesting`, two lines), the texts `nesting.notOnSheets`, `nesting.leftOut.*`, `nesting.leftOutShort.*`, `nesting.leftOutLine`, `nesting.leftOutHint`, `nesting.standsIn.*` in `i18n/de.json` and `i18n/en.json`
- **Guard:** `tests/unit/sheet-layout-not-on-sheets.test.mjs`, `tests/e2e/323-sheet-layout-not-on-sheets.spec.ts`, `tests/e2e/52-workshop-output.spec.ts`, `tests/e2e/113-stock-forms.spec.ts`, `tests/e2e/100-documents-headless.spec.ts`

## Context

The sheet layout lays out the sawn sheet material. Every other part is left out for one of six reasons (`utils/nesting.ts` `LEFT_OUT_REASONS`): it is not sawn, it is cut from bar stock, the supplier cuts it, it is bought by the piece or by the m², or it is made after a survey. So that none is left out silently, the panel listed them below the materials and their sheets: per reason a paragraph with the count, the reason and every part by label and name.

That list is in a column 240 px wide which scrolls. On an invented kitchen with 112 battens the paragraph of the bar stock alone was some forty lines of names, below the last sheet; the panel showed more of what is not on sheets than of what is. The cut list had the same shape and was put right by [decision 0384](0384-the-cut-list-lists-what-is-sawn-and-the-fasteners-stand-in-the-order-list.md).

The print of the sheets — the workshop binder's sheet layout section, which is also "Print all sheets" and the export command's file — named the parts cut from bar stock in a paragraph ("From bar stock, in the bar plan: …") and said nothing of the other five reasons.

The repository's owner approved the point for the screen (2026-12-01); what the paper says was left to this record.

## Decision

- **One line per reason, with its count,** under the heading "Not on sheets": "Not sawn: 4", "Bar stock: 112", "Cut by the supplier: 2", "By the piece: 6", "By the m²: 1", "After a site survey: 1". A reason without parts has no line. The reasons are named with the words the cut list and the order list have for the same parts.
- **Below the list's scroll box, so always in view.** The lines stand in the same column, under the list of materials and sheets and outside the box that scrolls.
- **Folded until the person opens it.** An open reason lists its parts, label and name, a row each, under one sentence that says where they stand ("These parts are in the bar plan."). It stays as the person left it while the app runs. The parts of an open reason scroll in a box of their own, which gives way so that the lines of the other reasons stay in view; of several open reasons the long list gives way first. The whole section takes at most 60 % of the column.
- **Linked to the model where the layout is docked** ([decision 0328](0328-an-output-docks-in-the-manufacturing-workspace-beside-a-linked-model.md)): a row names its part, so a click selects and frames it, and a part chosen in the model that is on no sheet opens the line of its reason and marks its row.
- **Each reason one line, not one line for all of them.** Read at 1440 × 900 and at 1280 × 720 in German with all six reasons present: the heading and six lines are 128 px, 26 % of the column at the larger size with every material in view, 37 % at the smaller one, where a list of three materials with three sheets then scrolls by one material. With the three reasons a kitchen usually has (not sawn, bar stock, a supplier's cut) it is 78 px, and everything is in view at both sizes. One line "Not on sheets: N parts" would save that room at the price of a click before any reason is seen, and the list scrolls anyway as soon as one material has many sheets.
- **Where the parts of each reason stand is one table** (`LEFT_OUT_STANDS_IN`): what is not sawn in the cut list under "Not sawn" (decision 0384), the bar stock in the bar plan ([decision 0383](0383-the-bar-plan-is-a-workshop-output-of-its-own-with-its-bars-edited-in-it.md)), a supplier's cut, the pieces, the m² and the parts after a survey in the order list. The line's tooltip, the sentence above an open reason's parts and the print read it. The cross-checks hold each of these against the layout ([decision 0172](0172-the-outputs-are-checked-against-each-other.md)).
- **Paper cannot unfold: it says each reason with its count and where its parts stand, and names no part.** Under the sheets: "Not on sheets:", then a line per reason — "4 parts not sawn (appliances, bought parts), in the cut list under “Not sawn”", "112 parts from bar stock, in the bar plan", "2 parts cut by the supplier, in the order list". The names are in the outputs the lines name, sorted as those outputs need them; a hundred names under the last sheet say nothing the bar plan does not. The five reasons the paper did not mention are now said.
- **The warning for parts that fit no sheet is no such line** and is as it was: on its material in the list, in the state's colour, with the parts by name, and written on the exported sheet.

## Consequences

- With the sheet layout open, the column shows materials and sheets, and what is not on sheets is said in a few lines that are always there.
- **Documents that changed.** The sheet layout's print ("Print all sheets", the export command's `<project>_nesting.html`) and the workshop binder's sheet layout section: the paragraph that named the bar-stock parts is replaced by the lines above, which hold every reason and no part name. A project whose parts are all on sheets prints as before. The sheets themselves and the SVG file per sheet are unchanged.
- The text `binder.barStockElsewhere` is no longer read and was removed. The sentences `nesting.leftOut.*` hold the count and the reason; where the parts stand is `nesting.standsIn.*`.
- A test that read a part's name in `nesting-left-out-<reason>` opens that reason first (`nesting-left-out-<reason>-toggle`).
- **Not built:** a count of the parts not on sheets in the panel's footer; the parts of a reason sorted or filtered; in a dialog (the design and assembly workspaces) a row is not linked, as no row of any output is there.
