# 0346. A provider is on the web page when its host takes a request from a browser: tried without a key, Anthropic and OpenRouter do

- **Status:** Accepted, 2026-11-30.
- **Code:** `src/shared/assistant/providers.ts` (`web`, `webPageHosts`, `providersOffered`), `scripts/build-pages.mjs` (`PROVIDER_HOSTS`), `src/shared/assistant/host.ts` (`guard`), `src/shared/assistant/anthropic.ts` (the `browser` case)
- **Guard:** `tests/unit/build-pages.test.mjs`, `tests/unit/assistant-providers.test.mjs`, `tests/unit/assistant-host.test.mjs`, `tests/e2e/180-web-page.spec.ts`

## Context

[Spec 11](../specs/11-assistant-and-bundle.md) names it as a risk: a provider may refuse a request that comes from a web page. Whether each provider's host takes one has to be tried before its module is built; a provider that does not is offered in the desktop app only, and the page says so.

## What was tried, and what was found

Tried on 2026-11-30 with headless Chromium 148, from a page served over http by a local server and from a worker of that page, with an obviously invalid key and no project data. A readable answer means the browser is accepted; a network error means it is not.

| Request | From the page | From a worker |
|---|---|---|
| Anthropic, `GET /v1/models` and `POST /v1/messages`, with the headers the SDK sends (the key as the request's credential, the API version, a beta) and `anthropic-dangerous-direct-browser-access: true` | 401, readable: `authentication_error` | the same |
| Anthropic, the same without that header | network error (the browser's same-origin rule) | the same |
| OpenRouter, `GET /api/v1/models`, no key | 200, the list | the same |
| OpenRouter, `POST /api/v1/chat/completions`, invalid key | 401, readable | the same |

- **Anthropic takes a request from a browser** when the request says that it comes from one. The SDK sends that header when it is told so (`dangerouslyAllowBrowser`), which the module does in a page's worker and not in the desktop app's main process. The name warns of a key in a page's hands; here the key is the person's own and is held in a worker (decision [0345](0345-the-assistant-talks-to-a-provider-through-one-seam-and-the-key-is-held-where-the-window-cannot-take-it.md)).
- **OpenRouter takes a request from a browser** as it is.
- **A worker is not held to the page's policy.** A page whose policy was `connect-src 'self'` could not ask OpenRouter; its worker could. A worker takes its policy from the headers its own script is served with, and a static host such as the one the page is published on sends none. So the page's policy binds the page's own code, and the worker that holds the key binds itself: its host asks the providers' own hosts and refuses every other address in code (`guard`), and it takes a provider's name, never an address.

## Decision

- **A provider is offered on the web page when its host takes a request from a browser,** and only then. Anthropic and OpenRouter are; a custom endpoint is not (its address is the person's own, and a worker that took an address could be sent anywhere), so it stays in the desktop app, and the settings on the page say so.
- **The build script holds the list of hosts** the page's policy names (`PROVIDER_HOSTS`: `https://api.anthropic.com`, `https://openrouter.ai`). The providers offered on the web page must name exactly these: with a host the script does not name, or one no provider uses, nothing is published. To offer another provider on the page, its host is added there on purpose.
- **Before a provider's module is built for the page, its host is tried this way,** and what was found is recorded.

## Consequences

- Google and OpenAI are tried when their modules are built; each then gets its host in the script's list, or stays in the desktop app.
- The page's policy is the second line, not the first: it stops the page's own code from asking another host, and in a browser that holds a worker to its page's policy it holds the worker too. What stops the worker everywhere is its own guard.
- A provider can change what it takes from a browser. The page then says that the provider could not be reached; the desktop app, where the main process asks, is not affected.
