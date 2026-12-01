# 0281. The panel hub names each panel as its dialog does, shows the release gate first with its state, and gives each item its own icon

- **Status:** Accepted, 2026-11-29. Superseded in part by [0388](0388-the-workshop-outputs-are-one-list-read-by-the-column-the-panels-menu-and-the-command-palette.md): the workshop outputs are one group of the menu, with the key dimensions among them; the groups "Production" and "Export & Reports" are gone.
- **Code:** `components/layout/panelHubItems.ts` (`HUB_GROUPS`, `HUB_AI`), `components/layout/PanelHub.tsx`, `components/layout/Icon.tsx`
- **Guard:** `tests/unit/panel-hub.test.mjs`, `tests/e2e/221-toolbar-hub-palette.spec.ts`

## Context

The hub kept its own German and English names for the panels, a second place for the same fact, and they drifted from the dialogs they open: "Bohrbild (32mm)" opened "32mm-Raster", "Kostenkalkulation" opened "Kalkulation", "Schubladen-Rechner" opened "Schubladenrechner". One table icon stood for six different things, `{}` for two. About 40 % of the hub was below the fold, the release gate included, the item that matters most for "never a false OK". Descriptions were cut with no way to read them. The key dimensions, an editable list of checks, stood under the exports.

## Decision

- **One name per panel:** an item that opens a panel shows the text key the panel's dialog shows as its title. The items are data (`panelHubItems.ts`), each naming the file whose dialog it takes its title from; the unit test reads that file and fails when the two differ. Renaming a document is one change of its title key.
- **The release gate first under "Production",** with the state of the outputs in the colour of the release mark: draft or void loud, released calm. "Production" follows the design tools, before "Analysis" and "Export & Reports", so the release gate is on screen without scrolling at 1280 × 720.
- **One icon per item,** guarded by the test.
- **Descriptions on one line, never cut without the whole in reach:** the row's tooltip holds the name and the whole description.
- **The key dimensions stand with the checks** under "Analysis".
- **The heading as every dialog has it**, the group labels in the one section-label style.

## Consequences

- The hub and the dialogs read the same; a branch that renames a document renames it in the hub too.
- The materials dialog still writes its title in place; its hub item reads `materials.title`, the same words. Taking that key into the dialog closes the gap.
- At 1280 × 720 the release gate is on screen without scrolling.
