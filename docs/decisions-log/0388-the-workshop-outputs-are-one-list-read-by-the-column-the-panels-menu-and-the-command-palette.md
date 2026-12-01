# 0388. The workshop outputs are one list, which the manufacturing column, the Panels menu and the command palette read

- **Status:** Accepted, 2026-12-01. Supersedes in part [0281](0281-the-panel-hub-names-each-panel-as-its-dialog-does.md) (the menu's groups "Production" and "Export & Reports"; the key dimensions under "Analysis").
- **Code:** `components/manufacturing/workshopOutputs.ts` (`WORKSHOP_OUTPUTS`, `PANEL_OUTPUTS`, `WORKSHOP_OUTPUTS_TITLE_KEY`), `components/manufacturing/ManufacturingWorkspace.tsx` (the column's entries), `components/layout/panelHubItems.ts` (`HUB_GROUPS`: the group `outputs`), `components/layout/PanelHub.tsx`, `components/layout/CommandPalette.tsx` (the category `outputs`), `utils/paletteOrder.ts` (`PaletteCategory`, `CATEGORY_ORDER`), `i18n/de.json` and `i18n/en.json` (`manufacturing.outputs`, `manufacturing.out.*Desc`)
- **Guard:** `tests/unit/workshop-outputs.test.mjs`, `tests/unit/panel-hub.test.mjs`, `tests/e2e/316-workshop-outputs-one-list.spec.ts`, `tests/e2e/221-toolbar-hub-palette.spec.ts`

## Context

Three places list the workshop outputs, and each had a list of its own.

| Place | How it grouped them | Its descriptions |
|---|---|---|
| The manufacturing workspace's column | one list, "Workshop outputs": cut list, bar plan, sheet layout, drilling list, shop drawings, DXF, order list, workshop binder, plan set, key dimensions | its own (`manufacturing.out.*Desc`) |
| The Panels menu | "Production": cut list, bar plan, sheet layout, drilling list. "Export & Reports": order list, shop drawings, plan set, binder. "Analysis": key dimensions | its own (`hub.desc.*`), three from the panels' blocks |
| The command palette | "Export": cut list, bar plan, sheet layout, shop drawings, key dimensions, plan set, binder. "Analyse": order list, drilling list | a third set for three of them (`palette.desc.*`), else the menu's |

Someone who searched the palette for "Stangen" found the order list under "Analyse" and the bar plan under "Exportieren". The menu described the drilling list as "hardware and 32 mm rows per part", though it lists every hole; the column said so correctly. Each place also had its own order and, for five outputs, its own icon.

The repository's owner approved that the outputs stand in one group in the Panels menu, as in the manufacturing workspace (2026-12-01).

## Decision

- **One list.** `WORKSHOP_OUTPUTS` holds the outputs in the column's order, each with its id, its one name ([decision 0387](0387-the-manufacturing-column-names-an-output-as-its-document-is-named.md)), its one description (the column's, `manufacturing.out.<id>Desc`), its icon, its panel (show-flag, the store's switch, the file whose dialog shows the name) and the words the palette also finds it by. The column, the menu and the palette build their entries from it and keep none of their own.
- **One group, one heading.** In the menu and in the palette the outputs are one group, named as the column's index is: "Werkstattunterlagen" / "Workshop outputs" (`manufacturing.outputs`). The menu's groups are "Design tools", the workshop outputs, "Analysis".
- **One id per output** in the three places: `manufacturing-out-<id>`, `hub-<id>`, `command-<id>`.
- **The DXF stays the column's.** It has no panel: the column exports it at once. The menu and the palette open panels and do not list it; the cut list and the shop drawings export it from their panels as before.
- **What is in the group and is no output of the list:**
  - the release gate, first and with its state. It is the state every output carries, and the column has it above its outputs. The group comes right after the design tools, so the gate is still on screen without scrolling at 1280 × 720 ([decision 0281](0281-the-panel-hub-names-each-panel-as-its-dialog-does.md)).
  - the assembly workspace ("Montage-Modus"), last: the way to the one workshop document that is made in a workspace and not in a panel, the assembly instruction.
  - in the palette only, after these: "Renumber parts", which has no item in the menu. It stays with the outputs, which name every part by its number.
- **What left the outputs' groups:** the hardware catalogue stood under "Production" and the cost estimate under "Export & Reports". They are read, not handed to the workshop, and stand under "Analysis", where the palette has had them.
- **The key dimensions are an output.** The column lists them, so the menu has them with the outputs and no longer under "Analysis".

## Consequences

- An output added to the list is in the three places at once, at the same position, with the same words. A unit test holds that each place reads the list, that the panels of the list are exactly the outputs the store can dock (`OUTPUT_FLAGS`), and that no other group of the menu and no command of the palette's own opens an output's panel.
- **Texts that changed in the window:** the menu and the palette describe each output with the column's sentence; the drilling list's description is true now. The column shows the menu's icons (five differed). The menu's group headings "Produktion" and "Export & Berichte" and the palette's "Exportieren" are gone.
- **Removed, because nothing reads them:** `hub.group.production`, `hub.group.export`, `palette.category.export`, the menu's and the palette's own descriptions of the outputs (`hub.desc.cutting`, `.barPlan`, `.nesting`, `.boring`, `.order`, `.shopDrawings`, `palette.desc.cutting`, `.boring`, `.drawings`), `planSet.desc` and `keyDims.desc`. `binder.desc` is no longer read either; it is left in the two files, because another branch changes the binder's texts at the same time, and can be removed.
- The menu's items for the cut list, the drilling list and the shop drawings have the list's ids (`hub-cutList`, `hub-drilling`, `hub-drawings`; before `hub-cutting`, `hub-boring`, `hub-shopDrawings`), and five commands of the palette likewise. A test that found them by the old id finds them by the new one.
- No document changes.
- **Not built:** the DXF is not offered in the menu or the palette as an export of its own. The store's `OUTPUT_FLAGS` keeps its own order, the order in which Esc closes the outputs as dialogs; the test holds it against the list as a set.
