# 0385. In German the bar plan is the "Stangenplan" and a bar a "Stange", everywhere

- **Status:** Accepted, 2026-11-30. Supersedes in part [0265](0265-one-set-of-workshop-settings-kept-in-the-project.md) (the words: "Stabplan", "Stab", "Stablänge") and [0269](0269-one-title-key-per-workshop-document.md) (the bar plan's title, "Stabplan").
- **Code:** `i18n/de.json` (`cutting.barPlan`, `cutting.barStock`, `cutting.barNr`, `cutting.barBars`, `cutting.barTooLong`, `cutting.barOneOff`, `workshop.bars`, `workshop.barStock`, `workshop.summary.bar`, `order.group.bar`, `order.unit.bar`, `order.unitOnly.bar`, `order.settingsLine`, `order.note.*`, `binder.*`, `nesting.leftOut.barStock`, `stock.*`, the release's words), `utils/loadChanges.ts` (the load report's words for the bar settings)
- **Guard:** `tests/unit/bar-plan-name.test.mjs`

## Context

One thing had two names. [Decision 0265](0265-one-set-of-workshop-settings-kept-in-the-project.md) had chosen "Stabplan" for the plan, "Stab" for a bar and "Stablänge" for its length, and the cut list's section, the workshop settings, the binder and the order list said so. The manufacturing workspace, the cross-checks and the impact report, which came later, said "Stangenplan" and "Stangen". Someone told to open the "Stangenplan" found a "Stabplan".

The person who builds with the app chose the one name: "Stangenplan" everywhere (2026-11-30).

## Decision

- **German:** the plan is the "Stangenplan", a bar a "Stange" ("Stangen"), its length the "Stangenlänge", the stock "Stangenware". No text of the window, of a document or of the load report says "Stab" for a bar.
- **English is unchanged:** "bar plan", "bar", "bar length", "bar stock" were the only names.
- **The keys and the file names stay.** The texts' keys are what they were (`cutting.barPlan`, `workshop.barStock`, …), and the bar plan's file is still `<project>_bar_plan`.

## Consequences

- **German documents that changed, by their words only:** the bar plan's title, its line "Stangenlänge … mm", its column "Stange" and "… Stangen à … m" in the workshop binder and the bar plan's own print; "Länger als eine Stange"; the binder's note under the sheet layout ("Aus Stangenware, im Stangenplan"); in the order list the heading "Stangenware", the unit "Stange … mm", the line of the sizes it was made for ("…; Stangen … mm") and three foot notes; and "Werkstatt-Einstellungen (Platte, Stange)" where a document says what changed since a release. English documents are byte for byte what they were.
- A test that found a text by "Stab" finds it by "Stange".
- **Not changed:** the sheet layout is "Plattenbelegung" in its panel and "Plattenzuschnitt" in the cross-checks, the impact report and some notes; in English the cut list is "Cutting List" in its panel and "cut list" elsewhere. Both are one thing under two names and are not settled here.
