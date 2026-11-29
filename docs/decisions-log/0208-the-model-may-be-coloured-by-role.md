# 0208. The model may be coloured by role

- **Status:** Accepted, 2026-11-29
- **Code:** `store/useUIStore.ts` (`colorByRole`, `toggleColorByRole`), `utils/boardGroups.ts` (`roleColorOf`), `components/views3d/Board3D.tsx`, `components/manufacturing/ManufacturingWorkspace.tsx`, `components/layout/CommandPalette.tsx`
- **Guard:** `tests/unit/role-colours.test.mjs`, `tests/e2e/165-colour-by-role.spec.ts`

## Context

Every part has a role (carcass, back, substructure, front, worktop, …), and the cut list, the cost list and the parts drawer group by it. In the 3D view a part shows its own colour, which is its material's or one chosen by hand, so the model does not show which parts are of which role, nor which have none yet. The manufacturing workspace was meant to show that ([decision 0182](0182-a-manufacturing-workspace-reads-the-design.md) left it open).

## Decision

- **A view, not data.** "Colour by role" shows every part of the 3D model in the colour of its role. It is a state of the window like the X-ray: nothing in the project changes, the parts keep their own colours, and no output reads it.
- **The drawer's colours.** The colours are the ones the parts drawer shows by role (`ROLE_COLORS`), through one function. A part without a role is red, as in the drawer: it stands out as one still to be sorted.
- **Where it is switched.** In the band of the manufacturing workspace, and in the command palette in every workspace.

## Consequences

- The role view is not a state colour: it says what a part is, not how a check went. With the statics heat map on, the parts are ghosts as before.
- Not built: a legend in the 3D view (the parts drawer grouped by role shows the colours with their names); a grain rule per role in the sheet layout.
