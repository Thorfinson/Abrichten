# 0338. A plan says once whether its order is a suggestion, and only a person confirms it

- **Status:** Accepted, 2026-11-30. The window part followed with the step panel's rework (`components/panels/AssemblyLevels.tsx` `OrderStateLine`, `AssemblyWorkspace.tsx` `AssemblyBand`, `utils/assemblyInstructions.ts` `orderStateHtml`; guard `tests/e2e/278-order-state.spec.ts`): the line reads "Reihenfolge vorgeschlagen, nicht bestätigt" / "Order suggested, not confirmed" and "Reihenfolge bestätigt" / "Order confirmed", carries no state colour, stands in the band only while the order is suggested, and is also at the head of the binder's assembly pages.
- **Code:** `types/furniture.ts` (`Project.assemblyOrderState`, `AssemblyOrderState`), `utils/assemblyOrderState.ts` (`cleanAssemblyOrderState`, `assemblyOrderStateOf`, `assemblyOrderLine`, `sameAssemblyOrder`, `suggestionLine`, `suggestionCounts`), `store/useProjectStore.ts` (`applySuggestedSteps`, `setAssemblyOrderState`, `withSteps`), `store/designLock.ts` (the assembly workspace's fields), `utils/validateProject.ts` (`KNOWN_FIELDS`), `utils/loadChanges.ts` (its words), `scripts/edit-project.mjs` (`ACTIONS`) with its rules in `store/projectActions.ts` (`personOnly`, `orderAfterRun`: the order of a confirmed plan changed by a script or by a proposal of the assistant, decision [0340](0340-the-window-and-the-scripts-share-one-list-of-actions-and-one-reading-interface.md)), `components/panels/AssemblyModePanel.tsx` (`suggest`), the words `montage.order.*`, `montage.suggestion.*`
- **Guard:** `tests/unit/assembly-order-state.test.mjs`, `tests/unit/montage-read-only.test.mjs`, `tests/unit/file-format-new-fields.test.mjs`, `tests/e2e/277-suggestion-result.spec.ts`

## Context

An assembly order that the app suggested, or that a script wrote into the file, read like one a person had planned. The only way to say that it is a suggestion was a note on a step. On a kitchen-sized plan one sentence — the order is proposed, not decided — stood on every one of 76 steps, in the step panel and on every page of the printed instruction. A fact had 76 places, and removing it meant editing 76 steps.

Who may say that an order is checked is the same question as for an entry of the design module: a person decides ([AGENTS](../../AGENTS.md), [decision 0245](0245-who-decided-an-entry-is-never-who-put-it-into-the-model.md)). A script prepares.

## Decision

- **One optional field of the project, `assemblyOrderState`,** with two values: `suggested` — the app or a script proposed the order, and nobody has confirmed it — and `confirmed` — a person confirmed it in the window. A file without the field says nothing about its order, as before: steps made by hand, a file of an earlier version.
- **"Suggest an order" and "Suggest from here" mark the order as a suggestion,** in the same undo step as the new steps (`applySuggestedSteps`).
- **A person confirms it in the window** ("Reihenfolge bestätigen" / "Confirm the order", `setAssemblyOrderState('confirmed')`). A person who goes on working on confirmed steps keeps the confirmation: they are the one who checks.
- **A script can suggest and cannot confirm.** `scripts/edit-project.mjs` has `applySuggestedSteps` and `setAssemblyOrderState` on its list; `'confirmed'` is refused with the reason, as an acceptance of a finding is. A script that changes the order of a confirmed plan — the steps, their sequence, the parts of a step — makes it a suggestion again, and its result says so (`assemblyOrder`). A step's title, note or picture view is no part of the order.
- **It is said of an order, so only while there are steps.** Without steps the state is not set, and it goes with the last step.
- **It belongs to the assembly plan.** The assembly workspace may change it ([decision 0005](0005-assembly-workspace-reads-the-design.md)), and a release for cutting does not hold it, like the rest of the plan.
- **It shows once:** one line in the overview of the assembly workspace, with the button to confirm, one in its band, and one on the cover of the printed instruction (`assemblyOrderLine`, the same words for window and print).
- **After a suggestion the window says in one line what it did** (`suggestionLine`): the steps and the steps that need a temporary support of the new plan and of the plan it replaced, and the parts that cannot be put in as soon as either has any — "Vorschlag: 24 Schritte · 2 mit Stütze · vorher 31 Schritte · 5 mit Stütze". A number that is not known yet is left out, never said as 0. It never blocks, and one undo takes the suggestion back.

## Consequences

- An old file loads as before and gets no state. A value the app does not know is dropped, and the load report says so. A copy for format 1 leaves the field out and names it.
- A plan that carried the sentence on every step keeps those notes until someone takes them out; the app does not rewrite a person's notes.
- The line in the overview with its button, the line in the band and the line on the instruction's cover are built on the files of the step panel's rework and follow it; until then the state is set, kept, checked and saved, and shown nowhere.
- Not built: who confirmed and when (a project file names no person); a state per step.
