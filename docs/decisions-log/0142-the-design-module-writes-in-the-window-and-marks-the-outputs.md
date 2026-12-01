# 0142. The design module writes entries in the window, marks the outputs that list a part, and checks an entry at the step it names

- **Status:** Accepted, 2026-11-29. Superseded in part by [0391](0391-the-workshop-binder-takes-its-cut-list-and-its-order-list-from-those-lists-own-builders.md): the workshop binder's panel is a mount point too, and the binder's cut list and order list sections read the module's notes.
- **Code:** `design/DesignEntryForm.tsx`, `design/DesignPanel.tsx` (writing), `design/designOutputs.ts` (`partNotes`, `stepNoteLines`), `design/DesignMarks.tsx` (`usePartNotes`, `useDesignStepLines`, `DesignStepSection`), `utils/partNotes.ts` (the outputs' own type), `design/designChecks.ts` (`evaluateCheck` with `CheckAt`, `byStep`), `design/designRefs.ts` (the step link), `design/designModel.ts` (`LINK_KINDS` `step`, `CHECK_KINDS` `stands`); read by `components/panels/CuttingList.tsx`, `utils/binderDrawings.ts` (`DrawingContext.notes`) through `components/panels/ShopDrawingsPanel.tsx`, and `components/panels/AssemblyModePanel.tsx`
- **Guard:** `tests/unit/design-outputs.test.mjs`, `tests/unit/design-module-guard.test.mjs`, `tests/e2e/117-design-window-edit.spec.ts`, `tests/e2e/118-design-outputs.spec.ts`

## Context

The design module ([decisions 0070](0070-design-entries-live-beside-the-project-file.md)–[0073](0073-the-ai-gets-an-id-and-its-neighbours.md)) could only be written through the script: the window marked an entry as checked and set its status. A requirement with a criterion showed its result in the card and the panel, but not in the cut list, where spec 06 wanted it as a check list per part; no output said that an entry about a part was not OK yet. And a criterion was evaluated on the finished piece only, though spec 09 asks for checks per build state.

## Decision

- **Writing in the window** uses the script's actions and nothing else (`applyDesignAction` through `applyInWindow`): a new entry with its kind, statement, wording, date, how it is known, the variants considered and rejected, the parts selected in the model, a step, a relation and a criterion (`addEntry`); its fields (`updateEntry`, a field emptied is removed); parts and a step linked and unlinked; relations added and removed; checked; its status. Superseding, marking to check and bundles stay with the script. Read only as before: in the assembly workspace, for a file with problems, for one of a newer build.
- **The outputs read their own type.** What the module says per part — its check list (every requirement with a criterion that names it, with the result in the model: met, not met, unknown) and what is not OK yet about the entries that name it, per kind with the entries — is handed to the outputs as `utils/partNotes` `PartNotes`, an input of their builders. The cut list shows it in a column of its own, on the screen, in print (one line each, a box to tick) and in the CSV; the shop drawings under each part's drawing and in their parts list. The builders import nothing of the module.
- **Only with an entries file.** Without one the outputs are as before (the drawings byte for byte). A file with problems or one that cannot be read is said where the check list would be, and no check list is shown.
- **An entry may name a step** (a link of kind `step`). Its criterion is then checked as built after that step on every part it points at: a part not installed then does not meet it, a joint counts once both its parts are in, and the criterion `stands` (carried without a temporary support) reads that step's build state ([decision 0093](0093-each-step-is-checked-as-built.md)); without a step, `stands` reads the finished piece. A step that is gone is reported and its results are unknown; a change to what is built after the step makes the entry "to check". The step panel shows the entries that name the shown step, and its printed instruction carries them on the step's page.
- **Mount points.** Besides the app, the card, the HUD and the AI chat, the panels of the cut list, the shop drawings and the assembly step import the module; the guard test names each with its reason.

## Consequences

- A person can keep the entries without the script; the AI and a script see the same file and the same rules.
- The drilling list, the order list, the sheet layout and the workshop binder do not carry the marks yet; the binder's part drawings would take them through the same `DrawingContext.notes`.
- An older build reads a file with a step link or the criterion `stands` as a file with problems and writes nothing.
