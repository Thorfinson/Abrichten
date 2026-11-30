# 0287. The canvas keeps 560 px; one right column holds the findings, the assistant and, in a narrow window, the properties card

- **Status:** Accepted, 2026-11-30. Superseded in part by [0328](0328-an-output-docks-in-the-manufacturing-workspace-beside-a-linked-model.md): beside an output docked in the manufacturing workspace the model keeps 360 px, a case of its own beside the 560 px.
- **Code:** `components/layout/layoutRules.ts` (`MIN_CANVAS_PX`, `RIGHT_COLUMN_PX`, `CARD_DOCK_BELOW_PX`, `cardDocks`, `rightColumnMode`, `nextRightPane`), `components/layout/RightColumn.tsx` (`useCanvasLayout`, `RightColumn`), `components/layout/rightPanes.ts`, `App.tsx`, `components/findings/FindingsPanel.tsx`, `components/findings/FindingsHudPill.tsx`, `components/ai/ChatPanel.tsx`, `components/overlays/FloatingPropertiesCard.tsx` (`useCardShown`, `docked`), `components/overlays/SelectionToolbar3D.tsx`
- **Guard:** `tests/unit/canvas-chrome.test.mjs`, `tests/e2e/227-docking.spec.ts`

## Context

The columns beside the canvas were fixed and never gave way: with the parts column (288 px) and the findings (384 px) open, the canvas kept 608 px at 1280 and 352 px at 1024, the desktop app's narrowest window; in the assembly workspace with the findings it kept 64 px. The properties card floated over the canvas beside the findings, so at 1280 the model had about 640 px and at 1024 about 380. The assistant was fixed at the right and covered 320 of the findings' 384 px, or the card. The selected part was named twice: by the card and by the selection tag in 3D (UI review 2026-11-29, 2.4, 7.8).

## Decision

- **The canvas keeps at least 560 px.** The right column is 320 px (the findings were 384). It docks beside the canvas while the canvas keeps 560 px; else it lies over the canvas' right edge, in the drawer layer (decision 0286), and the canvas keeps its width. Chosen over folding the parts column to an icon rail: the column the person opened last gives way, the tree they work in stays as it is.
- **One right column, one pane at a time.** The findings, the assistant and — in a window narrower than 1400 px — the properties card are panes of the one column, with a tab each when more than one is open; none lies over another. A pane the person opens comes forward; the findings light brings the findings forward when another pane is in front. A part chosen on the model brings its card forward; a part chosen in the list of findings (a finding clicked, which selects its part) leaves the findings in front. The assistant is docked, no longer over the findings.
- **The card docks only into an open column.** With no column open the card floats over the canvas' bottom-right corner in every window, so a selection never makes the canvas narrower under the pointer; in a window of 1400 px or more it floats beside the docked findings; it joins the column also when the column lies over the canvas. Chosen over docking the findings into the card: the list of findings is the longer pane and keeps its column.
- **The 3D selection tag no longer names the part** where the card names it (the design); in the assembly and manufacturing workspaces, which show no card, it still does.

## Consequences

- At 1280 px with the parts column and the findings open the canvas keeps 672 px, and selecting a part no longer lays a card over it; at 1024 px the findings lie over the canvas' edge, which keeps 736 px.
- The findings' filters stay as they were when another tab comes forward; they start afresh when the column moves between docked and laid over the canvas.
- Not changed: the statics view's docked panel (the statics overview's) and the panel hub still lie over the right edge.
