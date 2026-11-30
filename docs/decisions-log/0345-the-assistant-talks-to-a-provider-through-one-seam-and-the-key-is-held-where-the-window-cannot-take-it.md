# 0345. The assistant talks to a provider through one seam, and the key is held where the window cannot take it

- **Status:** Accepted, 2026-11-30.
- **Code:** `src/shared/assistant/seam.ts` (the seam's types), `providers.ts` (the providers as the window knows them), `host.ts` (`createAssistantHost`, `guard`), `transport.ts` (`transportOver`), `anthropic.ts`, `openrouter.ts`, `custom.ts`, `openaiCompatible.ts`, `standIn.ts`; `src/main/assistant.ts` (`fileKeyStore`, `lazyHost`), `src/main/index.ts` (`assistant:call`), `src/preload/index.ts`; `assistant/transport.ts`, `assistant/assistant.worker.ts`, `assistant/keyStates.ts`, `assistant/assistantSettings.ts` (`moveOldKey`), `components/ai/KeyField.tsx`, `components/ai/ExternalLink.tsx`, `src/renderer/index.html` (the window's policy)
- **Guard:** `tests/unit/assistant-seam.test.mjs`, `assistant-host.test.mjs`, `assistant-key-store.test.mjs`, `assistant-anthropic.test.mjs`, `assistant-openrouter.test.mjs`, `assistant-providers.test.mjs`, `assistant-settings.test.mjs`; `tests/e2e/286-assistant-key.spec.ts`, `180-web-page.spec.ts`; `tests/integration/assistant-key.spec.ts`

## Context

The assistant knew one provider and one wire format: the window called `/chat/completions` at OpenRouter, or at an endpoint named when the app was built (`services/openrouter.ts`). The key was typed into the settings and written, in plain text, into the window's local storage; every part of the window's code, and anything that ever ran in the window, could read it there.

[Spec 11](../specs/11-assistant-and-bundle.md) settles: a person's own key, at the provider they choose, and no server of this project's; Anthropic and OpenRouter, then Google and OpenAI through the same seam; and a key that cannot be taken from the app or the page.

## Decision

- **One seam.** The assistant sends a conversation with tools and gets text, tool calls, sources (address, title, passage) and usage back, streamed; it can stop a request. Text, images and PDFs go in. Each provider is one module behind the seam (`ProviderModule`: `listModels`, `runTurn`), and nothing else knows a provider's wire format. A provider's module says what each model can do — call tools, read images, read a PDF, search and read the web, reuse an unchanged start at a lower price, report what a request cost — and where the provider does not say, the answer is "not known", never "can".
- **The providers that are built:** Anthropic, through its official SDK and the Messages API (the conversation loop is the app's own; a hosted agent service would be a server between the person and the provider); OpenRouter, in the chat-completions format the app spoke before; a custom endpoint of that same format, at an address the person enters, in the desktop app only; and a stand-in that answers from a script, for every test. Adding one is its entry in `providers.ts`, its module, and its line in `host.ts`.
- **The host holds the key and asks the provider; the window never holds it.** The host is the desktop app's main process, and on the web page and in a browser a worker of the page. The window sends it a call and gets its answer, and the pieces of an answer as events.
  - A key comes in and never goes out. A caller can learn that a key is set and its last four characters. Every answer, every event and every error text that leaves the host is searched for the keys it holds, and a key found is blotted out, so a provider that echoes a key cannot hand it to the window either.
  - A key goes to its provider's own hosts and to no other address. Every request of a provider's module passes one guard, which refuses any other origin and follows no redirect. A caller names a provider, never an address. The one address a person enters, the custom endpoint's, forgets its key when it changes.
  - Nothing is asked of a provider while no key is set.
  - Nothing that holds a key writes a log.
- **Desktop app:** the key is kept through the operating system's key store (Electron's safeStorage), in the profile folder as what the key store made of it, never as plain text. Where the system offers no key store that encrypts, the key is kept for this run of the app only, and the settings say so. A key found in the place of before, the window's local storage, is handed to the host at the next start and removed there, once. The window's own policy now lets it connect to its own folder only (`connect-src 'self'`): the main process asks the provider.
- **Web page and browser:** the key goes from its field straight to the worker and the field is emptied. Its value is no state of the window: not in a store, not in a component, not in an element. It lives as long as the tab; a reload asks for it again.
- **The model never sees it:** the key is in the request's own header and in no message, tool answer or picture.
- **What a provider returns is text.** An answer, a source's title and passage are shown as text and never become markup. An address becomes a link only when it is http or https; the link opens outside the page, in a context that cannot reach back, and tells its target no referrer.
- **What the app cannot prevent, it says at the key's field,** in two lines: a browser extension that reads pages, or a computer that is not the person's own, can see what is typed; what protects is a key made for this app alone, with a spending limit set at the provider, taken back when it is no longer needed. Each provider's page for that limit is linked.

## Consequences

- The provider's module and Anthropic's SDK load only where the key is held, and only when a provider is first asked: the window's start pays nothing for the assistant.
- A custom endpoint has a field in the settings; before, its address was fixed when the app was built (`VITE_OPENROUTER_BASE_URL`, which still fills the field while it is empty).
- A key that was kept in the window's local storage before may still stand in the files Chromium keeps for that storage until it compacts them; the app removes the entry and cannot rewrite those files. A key made anew at the provider, for this app and with a limit, ends that too.
- A key in a browser can be guarded, not made untakeable: a library built into the page that turned hostile could still spend the key at the provider's own host, by asking the worker for answers. It cannot read the key, and cannot send anything elsewhere. The limit at the provider bounds the damage, which is why the field says so.
- Google and OpenAI are not built yet: each is a module behind this seam, and a line in the lists named above.
