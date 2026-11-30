# Settings

Open them with the gear button ("Settings") at the right end of the toolbar, or with "Settings" in the command palette. The dialog has three sections, two on the web page (`components/layout/SettingsDialog.tsx`). Every setting applies at once; the dialog closes with "Close" ([decision 0280](../decisions-log/0280-settings-apply-at-once-and-the-shortcuts-have-one-place.md)).

## General

- **Language**: "Deutsch" or "English". Applies at once and is remembered on this computer.
- **Input device**: how a wheel event is read. Applies at once and is remembered on this computer. The buttons are the same for every device: a right drag orbits in 3D (2D: pans), Shift + right drag pans, Alt + left drag does the same ([shortcuts](shortcuts.md#mouse)).
  - "Automatic" (the default) tells for every gesture whether a mouse wheel or a trackpad sent it.
  - "Mouse": every wheel event is a wheel notch and zooms to the pointer; nothing is taken for a trackpad.
  - "Trackpad": two fingers pan, a pinch zooms to the pointer, Alt + two fingers orbits in 3D.
- **Keyboard shortcuts**: the settings keep no list of their own; "Show the shortcuts" opens the overview that `?` opens, the one place where every key and gesture is listed ([shortcuts](shortcuts.md)).

## Export

- **CSV Delimiter**: "Semicolon ;" (the default, recommended for European Excel), "Comma ," or "Tab ⇥". It applies to the CSV exports of the cutting list, the cost calculator and the boring list. The measurements CSV always uses a semicolon.

## AI / API

- **OpenRouter API Key**: required for the AI assistant. The dialog links to openrouter.ai/keys.
- **Test connection & load models**: checks the key and loads up to 50 models.
- **VLM Model**: the model used for image and chat analysis. The list appears once the models are loaded. The AI assistant needs both a key and a model.

## Applied at once

Each setting is kept the moment it is chosen or typed: the language, the input device, the CSV delimiter, the API key and the model. There is no "Apply" and no "Cancel"; "Close" closes the dialog. All of these are kept on this computer, not in the project file; the web page keeps none of them beyond the tab (decision 0240).

## Set elsewhere

- **Display unit**: "Unit" in the status bar, mm, cm or m. It is saved in the project file and sets how lengths are shown, e.g. in the cutting list and the measurements. It can also be changed in the assembly workspace.
- **Snapping and grid**: "Snap" with the grid size (1, 5, 10, 25, 50 or 100 mm) and "Grid" in the status bar, or `S` and `Alt+G`. Not saved; snapping is off at each start.
- **Remembered layout**: the open sections of the properties card, the shortcut card (ContextHUD) and the load-simulation legend, folded or unfolded, are remembered on this computer; both start folded until you choose. The sheet size and the bar length are no longer remembered here: they are the project's workshop settings, saved with the project ([decision 0265](../decisions-log/0265-one-set-of-workshop-settings-kept-in-the-project.md)).

## AI assistant from a `.env` file

Vite reads a `.env` file in the project root when it starts, for `npm run dev` and for `npm run build` (see [.env.example](../../.env.example)):

| Variable | Meaning |
|---|---|
| `VITE_OPENROUTER_API_KEY` | API key; used by `npm run dev` only |
| `VITE_OPENROUTER_MODEL` | Model id; also goes into a build |
| `VITE_OPENROUTER_BASE_URL` | Optional: any OpenAI-compatible endpoint (default `https://openrouter.ai/api/v1`); also goes into a build |

The key and the model from the Settings dialog take precedence; the `.env` values fill in when the dialog has none. The base URL has no field in the dialog. The key from `.env` is never put into a build (`src/renderer/src/config/env.ts`), so a built app always takes the key from the Settings dialog. The Content Security Policy allows `https` endpoints and local servers on `localhost` or `127.0.0.1` (`src/renderer/index.html`).
