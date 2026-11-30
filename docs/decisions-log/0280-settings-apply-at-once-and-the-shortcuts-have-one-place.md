# 0280. Every setting applies at once, and the shortcuts have one place: the overview

- **Status:** Accepted, 2026-11-29. Superseded in part by [0299](0299-a-number-a-word-and-a-shortcut-each-have-one-place.md): a shortcut is written in one table (utils/shortcuts.ts) that the overview, the HUD and the command palette read.
- **Code:** `components/layout/SettingsDialog.tsx`, `components/overlays/ShortcutsOverlay.tsx`
- **Guard:** `tests/e2e/222-settings-shortcuts.spec.ts`, `tests/e2e/32-dialogs.spec.ts`

## Context

The settings had "Abbrechen" and "Übernehmen". The language and the input device applied the moment they were clicked, so "Abbrechen" did not undo them, while it did discard a changed CSV delimiter or key: a form that pretended to be one. The dialog also kept a list of shortcuts of its own, which contradicted the overview opened by `?`: it said Ctrl+A selects all, where the app selects the whole assembly; "Arrow keys" and "Delete / Backspace" were English in the German window; other labels differed. The overview itself was a window of its own make, without a close button.

## Decision

- **Every setting applies at once,** as the language and the input device always did: the CSV delimiter, the key and the model are written the moment they are chosen. There is nothing to cancel, so the dialog closes with one "Schließen" and says that every setting applies at once. It has no fixed height.
- **The shortcuts have one place, the overview** (`?`). The settings keep no list; their "General" section says where the shortcuts are and opens the overview. A shortcut is changed in `hooks/useKeyboard.ts` and written in the overview, nowhere else.
- **The overview is a dialog like every other** (`components/ui/Dialog.tsx`): a title, a close button, Esc and `?` close it. Its keys stand in a column of one width, so the labels line up; its three columns are of about the same length.

## Consequences

- Settings → "Keyboard Shortcuts" is gone; [settings](../user/settings.md) and [shortcuts](../user/shortcuts.md) say so.
- A key or model typed in the settings is kept as typed, without a confirmation; on the web page there are none to type (decision 0240).
