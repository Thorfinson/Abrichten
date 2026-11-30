# 0320. The workshop settings change in the manufacturing workspace; a release still holds them

- **Status:** Accepted, 2026-11-30. Supersedes in part [0265](0265-one-set-of-workshop-settings-kept-in-the-project.md): the line "They are design, so the design lock applies" and the open decision in its Consequences (whether the settings should be editable outside the design workspace).
- **Code:** `store/designLock.ts` (`MAY_CHANGE`, `refusesChange`, `lockedIn`, `readOnlyHintText`, `setDesignLockSource` now takes the workspace), `store/useProjectStore.ts` (`set`), `services/history.ts`, `store/useUIStore.ts` (`designLockedIn`), `hooks/useDesignLocked.ts` (`useDesignLocked(field)`, `useDesignHint`), `components/panels/WorkshopSettingsFields.tsx`, `design/designSync.ts` (`notWritable`)
- **Guard:** `tests/unit/montage-read-only.test.mjs`, `tests/e2e/260-workshop-settings-in-manufacturing.spec.ts`, `tests/e2e/205-workshop-settings.spec.ts`

## Context

Decision 0265 kept one set of workshop settings in the project — sheet size, kerf, rotation and grain; bar length, kerf and trim — and called them design, so the design lock applied: in the manufacturing workspace, where the sheet layout, the bar plan, the order list and the binder are looked at, the sheet layout's fields were greyed, and tuning the sheet to the board the workshop actually has meant going back to the design workspace. 0265 left it open whether that is right.

After trying it, the person who builds with the app decided (2026-11-30): "keep the new colours, workshop settings editable in manufacturing."

A review of the window at the same time found that the read-only hint of every control the lock greys said "In der Montage nur zum Lesen" / "Read only in assembly" also in the manufacturing workspace (the release dialog, and the sheet layout before this change), and the entries panel said "in der Montage werden Einträge nicht geändert" there too.

## Decision

- **One allowed set per workspace, in the one rule.** `store/designLock.ts` keeps what each workspace but the design workspace may change: the assembly workspace the assembly plan and what is about the file (as before, decision 0005); the manufacturing workspace the same and `Project.workshopSettings`. The lock reads the workspace shown from one source (the UI store's workspace, or the workspace a script names); `refusesChange(before, after)` is the store's `set`, undo and redo's answer, and `lockedIn(workspace, field)` the screen's (`useDesignLocked('workshopSettings')` greys the sheet layout's fields). One set answers all three.
- **In the manufacturing workspace** the sheet layout's fields are live; `setWorkshopSettings` is taken there, one undo step, and ⌘Z / ⇧⌘Z take it back and forth. Every other design change stays refused there with the usual notice, and so does its undo or redo. The bar plan, the order list and the binder keep their one read-only line, whose "ändern" opens the sheet layout, now with working fields.
- **The assembly workspace stays locked for them,** as before: nothing is cut there, and its work is the order of the steps, not the sheets. The fields are greyed with the assembly workspace's hint, and the store refuses the change.
- **A release still holds them** (0265 unchanged): a change after a release makes every output a draft again and is named ("Werkstatt-Einstellungen (Platte, Stab)"). The manufacturing band says the draft at once, and the column's release card names the change. What is printed must be what was released, so releasing again stays a change of the design, in the design workspace (decision 0081).
- **The read-only hint names the workspace shown:** "In der Fertigung nur zum Lesen – ändern im Entwurf (⌘1)" / "Read only in manufacturing – change it in the design (⌘1)" in the manufacturing workspace, the assembly workspace's own words in the assembly workspace (`readOnlyHintText`, the one place every greyed control's hint comes from, through `useDesignHint`); the entries panel says "in der Fertigung werden Einträge nicht geändert" in the manufacturing workspace.

## Consequences

- The workshop tunes the sheet and the bars where it reads the outputs. A release made before such a change no longer holds; the outputs say so and name it, and the designer releases again in the design workspace.
- A script (`scripts/edit-project.mjs`) names "design" or "assembly" as before and passes that workspace to the lock; it has no manufacturing workspace, and gets none here.
- The open decision of 0265 is settled: the settings change in the design and the manufacturing workspace, not in the assembly workspace, and the release holds them.
