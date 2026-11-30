# 0182. A manufacturing workspace gathers the outputs and reads the design

- **Status:** Accepted, 2026-11-29. Superseded in part by [0328](0328-an-output-docks-in-the-manufacturing-workspace-beside-a-linked-model.md): an output opened in the manufacturing workspace docks beside the model, it is no longer opened "as the Panels menu does".
- **Code:** `store/useUIStore.ts` (`WORKSPACES`, `designLockedIn`, `setWorkspace`), `components/manufacturing/ManufacturingWorkspace.tsx` (`ManufacturingBand`, `ManufacturingColumn`), `components/layout/WorkspaceSwitcher.tsx`
- **Guard:** `tests/unit/montage-read-only.test.mjs` (every design action refused in the manufacturing workspace), `tests/unit/ui-workspace.test.mjs`, `tests/e2e/136-manufacturing.spec.ts`, `tests/e2e/35-workspaces.spec.ts`

## Context

The workshop outputs (cut list and bar plan, sheet layout, drilling list and diagrams, shop drawings, DXF, order list, binder, plan set) were spread over the Panels menu, the release gate was one more entry there, and nothing showed what was still wrong with them before cutting. The fork had mocked up a manufacturing workspace and removed it again; its code is not here.

## Decision

- **A third workspace,** "Manufacturing" (Fertigung, ⌘3), on the same model, next to design and assembly. A cyan band under the toolbar names the release state every output carries and says that the design is read only; a column on the left opens every output as the Panels menu does (the DXF is exported at once, with the cut list's builder and settings, so the bytes are the same), shows the release gate with what changed since a release, the cross-checks of the outputs (how many agree, differ or are not known, with a button that lists them all in the file checks, [decision 0172](0172-the-outputs-are-checked-against-each-other.md)) and the findings the workshop acts on (collisions, drillings, machining, cut-outs, glue, key dimensions, installation, the release, the cross-checks; [decision 0180](0180-one-list-of-findings.md)).
- **It reads the design** as the assembly workspace does ([decision 0005](0005-assembly-workspace-reads-the-design.md)): `designLockedIn` is true in every workspace but design, so the store refuses every design change there, says where it belongs, undo and redo wait, and the UI greys what it would refuse. Entering it closes the design tools, as entering assembly does; the selection stays (there is no step view).
- **Releasing waits for the design workspace** ([decision 0081](0081-releasing-is-a-design-change.md)): the release gate opens from the column and reads, its buttons are greyed with the hint. Printing a plan set records its revision, as in the assembly workspace.

## Consequences

- The workshop has one place to check the outputs, the release and what still needs attention, without being able to change the design by accident.
- Open decision, taken conservatively: whether releasing should be allowed here, where the outputs are looked at. It stays a design change until someone decides otherwise.
- Not built: the model coloured by part role, nesting with a grain rule per role, the parts column grouped by role on entering.
