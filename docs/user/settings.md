# Settings

Open them with the gear button ("Settings") at the right end of the toolbar, or with "Settings" in the command palette. The dialog has three sections, on the web page too (`components/layout/SettingsDialog.tsx`). Every setting applies at once; the dialog closes with "Close" ([decision 0280](../decisions-log/0280-settings-apply-at-once-and-the-shortcuts-have-one-place.md)).

## General

- **Language**: "Deutsch" or "English". Applies at once and is remembered on this computer. It is the app's language, not the project's: switching it changes nothing in the project, which stays saved. The assistant answers in it and is told the materials and the entries in it, and the key dimensions an appliance's niche gives ("Nische Breite", "Niche width") are named in it ([decision 0421](../decisions-log/0421-the-windows-language-is-the-apps-switching-it-changes-no-project-and-the-assistant-answers-in-it.md)). On the web page the window starts in the browser's language, German or else English.
- **Input device**: how a wheel event is read. Applies at once and is remembered on this computer. The buttons are the same for every device: a right drag orbits in 3D (2D: pans), Shift + right drag pans, Alt + left drag does the same ([shortcuts](shortcuts.md#mouse)).
  - "Automatic" (the default) tells for every gesture whether a mouse wheel or a trackpad sent it.
  - "Mouse": every wheel event is a wheel notch and zooms to the pointer; nothing is taken for a trackpad.
  - "Trackpad": two fingers pan, a pinch zooms to the pointer, Alt + two fingers orbits in 3D.
- **Keyboard shortcuts**: the settings keep no list of their own; "Show the shortcuts" opens the overview that `?` opens, the one place where every key and gesture is listed ([shortcuts](shortcuts.md)).

## Export

- **CSV Delimiter**: "Semicolon ;" (the default, recommended for European Excel), "Comma ," or "Tab ⇥". It applies to the CSV exports of the cutting list, the cost calculator and the boring list. The measurements CSV always uses a semicolon.

## AI / API

The assistant talks to an AI provider with a key of your own; no server of this project is in between (`components/ai/AssistantSettings.tsx`; decisions [0345](../decisions-log/0345-the-assistant-talks-to-a-provider-through-one-seam-and-the-key-is-held-where-the-window-cannot-take-it.md), [0348](../decisions-log/0348-every-answer-says-what-it-used-and-a-conversation-has-a-limit.md)).

- **Provider**: Anthropic, OpenRouter, Google (the Gemini API), OpenAI, or in the desktop app "Own endpoint (OpenAI-compatible)". On the web page the endpoint of your own is not offered, and the section says so. Google and OpenAI are built from their public documentation and have not been tried with a real key ([decision 0367](../decisions-log/0367-google-and-openai-are-behind-the-seam-in-the-chat-completions-format-and-on-the-web-page.md)).
- **Address of the endpoint** (own endpoint only): `https://…`, or `http://` on this computer (`localhost`, `127.0.0.1`). A key belongs to the address it was entered for: a new address forgets it.
- **Key**: typed into its field and saved with "Save key". The field is emptied at once, and from then on the section shows only that a key is set and its last four characters; "Remove the key" takes it back.
  - In the desktop app the key is kept in the computer's key store (Windows: DPAPI, macOS: the keychain, Linux: the secret service), never as plain text, and the main process asks the provider with it; the window never holds it. Where the system offers no key store the app can use, the key is kept until the app closes, and the section says so.
  - On the web page the key is held for the open tab only, in a worker of the page, and kept nowhere: a reload asks for it again. A password manager can fill the field.
  - Under the field, in two lines: what the app cannot prevent (a browser extension that reads pages, or a computer that is not your own, can see what is typed) and what protects against it (a key made for this app alone, with a spending limit set at the provider, taken back when it is no longer needed), with a link to where each provider sets that limit: at Anthropic and OpenRouter where the key is managed, at Google the project's spend cap in Google AI Studio, at OpenAI the spend limit of the organization or the project.
  - A key an earlier version kept in plain text in the window's settings is moved to the key store at the next start and removed from the settings.
- **Model**: from the provider's list, which is read once a key is set (nothing is asked of a provider before). Under the list the section says in words what the chosen model cannot do — "This model cannot search the web. Research is not available with it." — and its price per million tokens with where the price is from. A model that cannot call tools is marked in the list and refused for the assistant, in words. "Read the list again" asks the provider again.
  - **The model a provider starts with**: Claude Opus 5.5 at Anthropic, by its id, and through OpenRouter, found in its list by name; "Gemini Neon" at Google and "Sol 6.2" at OpenAI, each looked up in the provider's list by the words of its name, whatever case and separators the list uses. Before a key is set the section names it: "Starts with Sol 6.2: the model is looked up in the provider's list once a key is set." Where the list does not name it, the section says so. At Google and OpenAI the first listed model that can call tools then stands in, and the section names it; where the list does not say which of its models can call tools, none stands in and you choose one ([decision 0368](../decisions-log/0368-a-providers-start-model-is-found-in-its-list-by-the-words-of-its-name.md)).
  - **What a list does not say is not known.** Google's and OpenAI's lists name a model and nothing of what it can do or costs. The section then says that it is not known whether the model calls tools, reads images or reads a PDF (the assistant is used with it, and the provider's answer shows it), that research is not available with it, and that its price is not known, so a limit in tokens is asked for.
- **Spending limit per conversation (US dollars)**: 5 unless you set another; an empty field is no limit. A run that reaches it stops and says so.
- **Limit in tokens** (only for a model whose price the app does not know): the limit in money cannot be held for such a model, so the app asks for this one before the first request.

## Applied at once

Each setting is kept the moment it is chosen or typed: the language, the input device, the CSV delimiter, the provider, the model and the limits. There is no "Apply" and no "Cancel"; "Close" closes the dialog. All of these are kept on this computer, not in the project file; the web page keeps none of them beyond the tab (decision 0240). The key is not among them: it is kept where keys are kept (above).

## Set elsewhere

- **Display unit**: "Unit" in the status bar, mm, cm or m. It is saved in the project file and sets how lengths are shown, e.g. in the cutting list and the measurements. It can also be changed in the assembly workspace.
- **Snapping and grid**: "Snap" with the grid size (1, 5, 10, 25, 50 or 100 mm) and "Grid" in the status bar, or `S` and `Alt+G`. Not saved; snapping is off at each start.
- **Remembered layout**: the open sections of the properties card, the shortcut card (ContextHUD) and the load-simulation legend, folded or unfolded, are remembered on this computer; both start folded until you choose. The sheet size and the bar length are no longer remembered here: they are the project's workshop settings, saved with the project ([decision 0265](../decisions-log/0265-one-set-of-workshop-settings-kept-in-the-project.md)).

## AI assistant from a `.env` file

Vite reads a `.env` file in the project root when it starts, for `npm run dev` and for `npm run build` (see [.env.example](../../.env.example)):

| Variable | Meaning |
|---|---|
| `VITE_OPENROUTER_API_KEY` | A key for OpenRouter, or for the endpoint named below; used by `npm run dev` only |
| `VITE_OPENROUTER_MODEL` | Model id; also goes into a build |
| `VITE_OPENROUTER_BASE_URL` | Optional: an OpenAI-compatible endpoint of your own (default `https://openrouter.ai/api/v1`); also goes into a build |

The provider, the key and the model from the Settings dialog take precedence; the `.env` values fill in when the dialog has none: the model where none is chosen, the address of the own endpoint while its field is empty (desktop app). With one of them set, a first start begins with OpenRouter, or with the own endpoint, in place of Anthropic. The key from `.env` is never put into a build (`src/renderer/src/config/env.ts`), so a built app always takes the key from the Settings dialog; the dev server hands it to where keys are held, like one typed into the field. The window's Content Security Policy lets it connect to its own folder only (`src/renderer/index.html`): in the desktop app the main process asks the provider.
