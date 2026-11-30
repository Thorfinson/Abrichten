# 0250. The views draw the key dimensions not within their limits, with short labels that give way; a switch says which

- **Status:** Accepted, 2026-11-29. Supersedes [0102](0102-a-key-dimension-is-an-annotation-checked-against-the-model.md) in where a key dimension shows in 3D and how its label reads; what a key dimension is, how it is checked, and where else it shows are unchanged. Superseded in part by [0284](0284-the-hud-starts-folded-and-each-light-says-what-it-counts.md): the light says those not checked as "N offen", not "?N".
- **Code:** `utils/keyDimView.ts` (`KEY_DIMS_SHOWN`, `keyDimsInView`, `keyDimShortText`, `labelOrder`, `keyDimCounts`), `components/layout/layoutRules.ts` (`labelAnchor`, `placeLabels`), `components/overlays/KeyDimensions3D.tsx`, `components/overlays/KeyDimsHudPill.tsx`, store `keyDimsShown`, `setKeyDimsShown`, the command palette (`key-dims-shown-*`); `utils/keyDims.ts` `namesPart`
- **Guard:** `tests/unit/key-dim-view.test.mjs`, `tests/e2e/190-calm-interface.spec.ts`, `tests/e2e/97-key-dimensions.spec.ts`

## Context

Every key dimension drew its line and its whole label in every view, always, in the design and the manufacturing workspaces: "K3 Clear height of the top compartment: 280 +0,5 / −0,5 · ✗ 284 in the model (+4)", with a name and limits that may run to a sentence each. With a dozen of them, as in the published example, the labels covered each other and the model, ran off the edge of a view, and stood in all four views of the quad layout. There was no way to turn them off, and someone who opened the example could not tell what the labels were.

## Decision

- **What is drawn is a setting with three values:** none, only those not within their limits (out of them, to mark, not checked — the default), all. The key dimensions of a selected part (an end, or the part that takes up a deviation) are drawn whatever the setting. The setting is the window's, remembered per viewer like the other view switches; on the web page it ends with the tab, as everything there does ([decision 0240](0240-the-web-page-keeps-nothing-and-one-workflow-publishes-it.md)).
- **Where it is set:** a "Key dims" light in the HUD, beside the other lights, shown when the project has key dimensions. A click steps from the default to all, to none, and back. It counts, whatever it shows, those out of their limits in red and, as "?N", those not checked; its tooltip names the setting and lists them, with those to mark. The command palette has the three settings.
- **A label is short:** its number, the value in the model and the mark of its state, in its state's colour (decision 0181): "K2 284 ✗" out, "K1 282 ✓" within, "K3 284 ✎" to mark, "K4 584 ?" not checked, "–" for a value that cannot be measured. Each state has its own mark, so the label reads without its colour.
- **The full line** is the one of the key dimension panel and the lists (`keyDimensionLine`: name, limits, the two ends, the state, where it comes from, its source, the part that takes up a deviation). It shows while the pointer rests on the label or near the line, and while a part it names is selected.
- **Each view places its labels itself, once each, inside the view, the same way every time.** A label sits in the middle of the part of its line that lies inside the view, kept whole inside it. In the order out of limits, not checked, to mark, within — those of a selected part first, then by number — each takes its place; one that would cover a label placed before it moves one row up or down, or two; when every place is taken it gives way: its line is drawn, and its label shows when the pointer comes near the line. The label under the pointer opens in full where its short label was, on top; nothing moves away from under the pointer.
- **The assembly workspace keeps its rule:** those checked at the shown step, as "Check:", whatever the setting; short, and in full on hover or for a selected part.
- **Nothing else changes:** what a key dimension is, its check, its tolerance chain, the findings, the key dimension panel, the shop drawings, the binder and every other document.

## Consequences

- A project opens with only what still needs a look drawn; a project whose key dimensions all hold shows none until a part is selected or the setting says all.
- The README picture is made with the labels as they are; the screenshot script no longer hides them.
- A label is a little element over the view: the pointer on it does not reach the model beneath (it would hit another place), so a part under a label is picked beside it. Near a line the pointer opens its label; in the front, side and top views a click there does not count as a click into empty space, so it keeps the selection.
- Not built: a leader line from a label moved a row to its line; giving way between the key dimensions' labels and the other labels of the view (the sizes of a selected part, the statics, the room).
