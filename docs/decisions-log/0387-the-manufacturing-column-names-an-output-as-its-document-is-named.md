# 0387. The manufacturing workspace's column names an output as its document is named

- **Status:** Accepted, 2026-12-01
- **Code:** `components/manufacturing/workshopOutputs.ts` (`WORKSHOP_OUTPUTS`, `outputNameKey`), `components/manufacturing/ManufacturingWorkspace.tsx` (the column's entries), `components/manufacturing/WorkshopFindings.tsx` (the heads of the findings' groups), `i18n/de.json` and `i18n/en.json` (`manufacturing.out`)
- **Guard:** `tests/unit/workshop-outputs.test.mjs`, `tests/unit/bar-plan-output.test.mjs`, `tests/e2e/275-findings-column-and-card.spec.ts`

## Context

[Decision 0269](0269-one-title-key-per-workshop-document.md) gave every workshop document one title key, read by its dialog, the Panels menu and the workshop binder. The manufacturing workspace's column came with texts of its own (`manufacturing.out.<id>`), and one of them had drifted: the entry "Bohrliste und Bohrbilder" / "Drilling list and diagrams", which also headed the group of findings under it, opened the document "Bohrliste" / "Drilling list". In English two more differed from their documents by a word or a capital: "Cut list" opened "Cutting List", "Order list" opened "Order List".

The repository's owner approved that the entry is called "Bohrliste" (2026-12-01).

## Decision

- **The column's outputs are a list of their own** (`WORKSHOP_OUTPUTS`), in the column's order, each with the text key of its one name.
- **An output with a panel is named by that panel's title key:** `cutting.title`, `cutting.barPlan`, `nesting.title`, `boring.title`, `shopDrawings.title`, `order.title`, `binder.title`, `planSet.title`, `keyDims.title`. The column's entry and the head of the output's group of findings read it.
- **The DXF keeps a name of its own** (`manufacturing.out.dxf`): it has no panel, the column exports it at once.
- **The column's own name texts are removed** from both languages. What is left under `manufacturing.out` is the DXF's name and each output's description.

## Consequences

- The drilling list's entry and the head of its findings read "Bohrliste" / "Drilling list". In German nothing else changes: the other eight names were the same words. In English the entries of the cut list and the order list read "Cutting List" and "Order List", as their panels do.
- Renaming a document is one value in each language, and the column follows.
- No document changes.
- **Not changed:** the two English titles "Cutting List" and "Order List" are written with capitals and the others are not ("Bar plan", "Sheet layout"), and sentences say "cut list". The titles are also the heads of printed documents; changing them is not part of this.
