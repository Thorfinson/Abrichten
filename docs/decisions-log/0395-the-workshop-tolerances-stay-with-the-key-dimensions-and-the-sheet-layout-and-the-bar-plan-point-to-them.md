# 0395. The workshop tolerances stay with the key dimensions; the sheet layout and the bar plan state them in one line and point there

- **Status:** Accepted, 2026-12-01
- **Code:** `components/panels/WorkshopTolerancesLine.tsx`, `components/panels/WorkshopSettingsFields.tsx` (the line in both editors), `components/panels/KeyDimensionsPanel.tsx` (`WorkshopTolerances`, `openWorkshopTolerances`), `utils/toleranceChains.ts` (`tolerancesLine`, `TOLERANCE_KINDS`), the texts `keyDims.tolerances.line.*` in `i18n/de.json` and `i18n/en.json`
- **Guard:** `tests/unit/workshop-tolerances-line.test.mjs`, `tests/e2e/322-workshop-tolerances-line.spec.ts`, `tests/unit/montage-read-only.test.mjs`

## Context

How exactly the workshop holds a size — a cut size, a thickness, a position, each ± mm — is stated once per project (`Project.tolerances`, [decision 0226](0226-a-key-dimension-has-a-chain-and-a-measured-size-is-a-record.md)) and edited at the foot of the key dimensions panel, below the list of key dimensions, because the tolerance chains of the key dimensions are what they are taken with.

Someone who looks for them looks beside the other things the workshop sets: the sheet, in the sheet layout, and the bars, in the bar plan ([decisions 0265](0265-one-set-of-workshop-settings-kept-in-the-project.md), [0383](0383-the-bar-plan-is-a-workshop-output-of-its-own-with-its-bars-edited-in-it.md)). Nothing there said that they exist, or where.

A second editor beside the sheet would have been a second place for one fact. It would also have been a way around a rule: the workshop settings change in the manufacturing workspace ([decision 0320](0320-the-workshop-settings-change-in-the-manufacturing-workspace.md)), the tolerances are design and do not.

The repository's owner approved the point this record states (2026-12-01).

## Decision

- **One place edits them, as before:** the block "Workshop tolerances (± mm)" at the foot of the key dimensions panel.
- **The sheet layout and the bar plan state them in one line,** under their own fields: "Workshop tolerances: cut size ± 0.5 mm · thickness not stated · position ± 1 mm — change". A kind that is not stated is named as not stated, never as 0; with none stated the line says "none stated". The numbers read as the block's own fields show them. One function writes the text (`tolerancesLine`).
- **The line holds no field.** Its "change" closes the panel it stands in and opens the key dimensions at the block: the block is brought into view, however long the list of key dimensions above it is, and its first field takes the focus where it can be typed in. It is the pattern of the one settings line of the order list and the binder (decisions 0320, 0383), with the test id `workshop-change-tolerances`.
- **What may be edited where is unchanged** (decision 0320). The tolerances change in the design workspace only. In the manufacturing and the assembly workspace the line states them all the same; its "change" says in its tooltip that they are read only there, and leads to the block, which is greyed with the hint that names the design workspace. The lock's one rule (`store/designLock.ts`) is not touched: the manufacturing workspace changes `workshopSettings` and nothing else of the design.

## Consequences

- With the sheet layout or the bar plan open, the tolerances that hold are in view, and their place is one click away.
- No document changes: the line is on the screen only. The tolerances are in no print or CSV, as before; the chains they are taken with stand in the key dimensions panel and the list of findings.
- `KeyDimensionsPanel.tsx` keeps a small store of its own for "opened at the tolerances", as the joint dialog keeps its target: the panel still shows through its flag in the UI store, as a dialog or docked.
- **Not built:** the line in the order list and the binder, which lay out sheets and bars too but have their one line for the settings already; the tolerances editable in the manufacturing workspace, which would be a change of decision 0320 and is not asked for.
