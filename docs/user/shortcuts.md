# Keyboard shortcuts

Press `?` in the app for the same list; it is the one place in the app that lists them, and Settings → General opens it ([decision 0280](../decisions-log/0280-settings-apply-at-once-and-the-shortcuts-have-one-place.md)). The overview, the HUD's lines, the command palette and the properties card read their keys from one table, so they always name a key the same way ([decision 0299](../decisions-log/0299-a-number-a-word-and-a-shortcut-each-have-one-place.md)).

On macOS, use ⌘ where this page says Ctrl (Ctrl works there too) and ⌥ for Alt. Alt shortcuts go by the physical key, so ⌥1 and ⌥G work although Option types a special character. Elsewhere the Windows / Super key is no shortcut key (`utils/shortcutKeys.ts`).

Shortcuts do nothing while you type in a text field, except `Ctrl+S`: it hands over what you typed and saves, and the field keeps the focus. At a checkbox, slider or list, `Ctrl` shortcuts such as undo work, and plain keys belong to the control. While a dialog or menu is open, only `Ctrl+S`, `Esc` and `?` (to close the overview) work. During a drag only `Esc` works; everything else waits until the drag ends.

## Always

| Key | Action |
|---|---|
| `F` | Fit view |
| `S` | Snapping on/off |
| `Alt+G` | Grid on/off |
| `B` | Show/hide the parts column (in the assembly workspace the column shows the steps) |
| `?` | Shortcut overview (press again to close) |
| `Ctrl+K` | Command palette |
| `Esc` | Cancel a running drag. Otherwise close the topmost dialog or menu, or end "Place load". With the focus in the AI chat, close the chat (what the conversation leaves that is not in the project yet is then named in the message line). Otherwise deselect, switch back to the Select tool and clear all measurements |
| `+` / `−` | Larger / smaller dimension labels (`=` works as `+`) |
| `Ctrl+Z` | Undo |
| `Ctrl+Shift+Z` or `Ctrl+Y` | Redo |
| `Ctrl+O` | Open project (asks first if there are unsaved changes) |
| `Ctrl+S` | Save project (opens the save dialog; works while a dialog is open) |
| `1` – `4` | Select / Measure / Angle / Area tool |
| `Alt+1` – `Alt+4` | Front / Side / Top / 3D view |
| `Ctrl+1` / `Ctrl+2` / `Ctrl+3` | Design / Assembly / Manufacturing workspace |

## Board selected

| Key | Action |
|---|---|
| `G` | Move mode |
| `R` | Rotate mode |
| `T` | Scale mode (in a 2D view, one cube per face moves that face along the board's own axes) |
| `D` or `Ctrl+D` | Duplicate |
| `Delete` or `Backspace` | Delete the selected board(s) |
| `J` | Create joint (exactly 2 boards selected) |
| `← →` / `↑ ↓` | Move 1 mm: ← → along x, ↑ ↓ along the height (y), in every view |
| `Shift` + arrows | Move 10 mm |
| Arrows in scale mode | Resize 1 mm (`Shift`: 10 mm) along the axes of the view: ← → width (side view: depth), ↑ ↓ height (top view: depth); → and ↑ grow |
| `Ctrl+A` | Select all visible boards of the assembly (works with just the assembly selected too) |
| `Shift+F10` / Menu key | Context menu of the selected board |
| `Alt` while dragging | Drag without snapping to other boards (the grid still applies when snapping is on) |

## Assembly workspace (Montage)

| Key | Action |
|---|---|
| `←` or `↑` | Previous step |
| `→` or `↓` | Next step |
| `Ctrl+1` | Back to Design |
| `Esc` | Back one level of the step panel: from a hand move to its step, from a step with nothing selected to the overview |

In the assembly workspace the arrow keys step instead of moving boards. `D`, `Delete` and `J` do nothing but say "Belongs to the design – change it there (Ctrl+1)". Undo and redo take back changes to the plan only (`store/designLock.ts`).

The step list is one tab stop. While the focus is on one of its rows, the keys are the list's:

| Key | Action |
|---|---|
| `↑` / `↓` | The row above / below (shows no step) |
| `Home` / `End` | The first / last row |
| `→` | Unfold a folded run; on an open run, to its first step |
| `←` | Fold an open run; on a step of a run, to the run's header |
| `Enter` or `Space` | Show the row's step; on a run's header, fold or unfold it |

A click with the pointer on a row leaves the keys with the workspace: the arrow keys go on stepping.

## The list of findings

| Key | Action |
|---|---|
| `↑` / `↓` | Previous / next finding (selects and frames its part) |
| `Enter` | Open the view of its check |
| `Esc` | Close the list |

The keys work while the focus is in the list. In the manufacturing workspace, as in the assembly workspace, the shortcuts that would change the design do nothing but say where it is changed.

## In menus and dialogs

| Key | Action |
|---|---|
| `↑ ↓`, `Home`, `End` | Context menu: move between items |
| `→` / `←` | Context menu: open / close "Move to Assembly" ("Move to step" in Montage) |
| `D`, `Delete`, `J` | Context menu: duplicate, delete, create joint (Design only) |
| `Esc` or `Tab` | Context menu: close |
| `↑ ↓`, `Enter` | Command palette: choose and run a command |
| `Enter` | Static summary: on a row, go to its part's load path (level 2) |
| `Esc` | Static summary: one level back (level 3 → 2 → 1), from level 1 close it |
| `Esc` | Room list: while an element is edited or a room is read, back to the list (what was typed is dropped) |
| `Enter` | Text field: take the value |
| `Esc` | Text field: put the old value back |

## Mouse

One layout for every mouse and trackpad; no gesture needs the middle button ([decision 0256](../decisions-log/0256-one-mouse-layout-without-the-middle-button.md), `utils/canvasInput.ts` `cameraDragFor`).

| Input | 3D view | 2D view |
|---|---|---|
| Left click / drag | Select, drive the gizmo, move a board | Select, move a board; on empty canvas with the Select tool a marquee (with `Ctrl`: add to the selection) |
| `Ctrl`+click | Add a board to the selection, or remove it | same |
| Right drag | Orbit round the part under the pointer (over empty space: round the middle of the parts in view) | Pan |
| `Shift` + right drag | Pan (the target moves with the camera) | Pan |
| Right click without moving | Context menu of the board | same |
| `Alt` + left drag | Orbit, as a right drag (trackpad, one-button mouse) | Pan (on a board: move it without snapping) |
| `Shift+Alt` + left drag | Pan | Pan |
| Wheel | Zoom towards the pointer | Zoom towards the pointer |
| Middle drag | Pan (a fallback; not needed) | Pan |
| `F` | Fit view: frame the model | same |

## Trackpad

These apply when Settings → General → "Input device" is "Automatic" or "Trackpad"; `Alt` + drag and the right button are in the table above.

| Input | Action |
|---|---|
| 2 fingers | Pan the view |
| Pinch | Zoom to the pointer |
| `Ctrl` + 2 fingers | Zoom |
| `Alt` + 2 fingers | Orbit 3D round the point under the pointer (2D view: pan) |
