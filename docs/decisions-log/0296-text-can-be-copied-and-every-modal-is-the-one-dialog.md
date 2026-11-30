# 0296. Text can be copied where it is read, and every modal is the one dialog in one of four widths

- **Status:** Accepted, 2026-11-30. Superseded in part by [0328](0328-an-output-docks-in-the-manufacturing-workspace-beside-a-linked-model.md): a workshop output is the one dialog in the design and assembly workspaces, and a docked pane, no modal, in the manufacturing workspace.
- **Code:** `App.tsx` (the root), `components/ui/Dialog.tsx` (`Dialog` `size`, `tall`, `placement`, `DIALOG_SIZE_CLASS`, `CloseButton` `label`, `size`), `components/ui/ContextMenu.tsx` (`PopupMenu`, `MENU_ITEM_CLASS`), `components/panels/DrawerCalcPanel.tsx`, `components/panels/HingeCalcPanel.tsx`, `components/panels/JointDialog.tsx`, `components/layout/AssemblyDrawer.tsx`, `components/layout/PanelHub.tsx`
- **Guard:** `tests/unit/copyable-text.test.mjs`, `tests/unit/dialogs.test.mjs`, `tests/e2e/236-design-system.spec.ts`

## Context

The app root switched text selection off, so none of the twenty tables — cut list, order list, cost, drillings, key dimensions, statics — nor a finding's reason nor the crash message could be selected and copied. Its text colour was a light theme's dark grey, invisible on the dark chrome wherever an element set none of its own. Thirty-three dialogs used the shared dialog, in eighteen widths and five height rules; the drawer and hinge calculators, the joint dialog, the parts column's "create joint" and the panel hub built their own, two of them said they were modal but let Tab walk into the window behind, and closes came in six forms from about 18 to 28 px. The parts column had a menu of its own with no menu role, no keys and no clamping to the window (UI review 2026-11-29, 7.1 and 7.6).

## Decision

- **Selection is off only where a press is a click or a drag:** the toolbar, the view tabs, the workspace bands, the status bar, the tool strip, the bottom bar with the HUD, the canvas, the parts tree and the step list. Everything else can be selected; a dialog is selectable wherever it is rendered. The root's text colour is the chrome's.
- **Every modal is `components/ui/Dialog.tsx`.** It traps focus, takes the window's Esc, and has one header, one close and one footer. Nothing else lays an overlay over the window or says it is modal, except the command palette (a search field above every dialog) and the crash screen (nothing lies behind it). The panel hub is the same dialog placed at the window's right edge.
- **Four widths:** sm 480, md 640 (the default), lg 900, xl 1180 px, never wider than the window, and `tall` (85 % of the window's height) for a document or a long list. A dialog has no width of its own. Each was given the next size up from the width it had, so none got narrower and no table or form wraps more than before.
- **A click beside a dialog closes it only when the press began there as well:** a selection dragged out of the dialog ends beside it and keeps it open.
- **One close button** (`CloseButton`, 28 px, or 24 px in a compact header), also in the panels that close without being modal: the list of findings, the properties card (where it deselects), the step panel (where it leaves the workspace), the statics legend, the assistant.
- **One menu at a point:** the parts column's assembly menu is the shared menu (`PopupMenu`): a menu role, arrow keys, Home and End, focus in and back, Esc, Tab or a click beside it close it, kept inside the window, in the look of the part's menu.

## Consequences

- A table, a reason, a dialog's text and the crash message can be copied with the mouse and Ctrl+C.
- The calculators and the joint dialog look, close and take the keyboard as every other dialog; the joint dialog closes on a click beside it, no longer on a press there, and says "Abbrechen" from the shared words.
- Several dialogs are a little wider than before (a 680 px one is 900 px now); none is narrower.
- Not changed: the command palette's and the crash screen's own overlays; the web page's notice keeps its small close.
