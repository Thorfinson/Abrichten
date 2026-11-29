# Keyboard shortcuts

Press `?` in the app for the same list; Settings → "Keyboard Shortcuts" has a shorter one.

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
| `Esc` | Cancel a running drag. Otherwise close the topmost dialog or menu, or end "Place load". With the focus in the AI chat, close the chat. Otherwise deselect, switch back to the Select tool and clear all measurements |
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

| Input | Action |
|---|---|
| Wheel | Zoom (in a 2D view towards the pointer) |
| Right drag | Pan |
| Middle drag | Orbit the 3D view (2D view: pan) |
| `Ctrl`+click | Add a board to the selection, or remove it |
| Drag on empty canvas | 2D view with the Select tool: marquee (with `Ctrl`: add to the selection) |
| Right-click a board | Context menu |

## Trackpad

These apply when Settings → General → "Input device" is "Automatic" or "Trackpad".

| Input | Action |
|---|---|
| 2 fingers | Pan the view |
| Pinch | Zoom to the pointer |
| `Ctrl` + 2 fingers | Zoom |
| `Alt` + 2 fingers | Orbit 3D (2D view: pan) |
| `Alt` + drag | Orbit 3D (2D view: pan) |
| `Shift+Alt` + drag | Pan the view |

With "Mouse", `Alt` + drag on empty canvas draws a marquee as before (`utils/canvasInput.ts`).
