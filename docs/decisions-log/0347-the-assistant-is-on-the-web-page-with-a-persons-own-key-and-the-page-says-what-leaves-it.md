# 0347. The assistant is on the web page with a person's own key, and the page says what leaves it

- **Status:** Accepted, 2026-11-30. Supersedes in part [0240](0240-the-web-page-keeps-nothing-and-one-workflow-publishes-it.md): the reading "nothing goes to a server", the policy `connect-src 'self'` of the published page, and "the assistant is not on the web page". Supersedes in part [0279](0279-the-web-page-says-itself-in-one-line-and-offers-no-assistant.md): "no assistant on the web page".
- **Code:** `scripts/build-pages.mjs` (`PROVIDER_HOSTS`, `webPageHtml`), `components/web/WebPageNotice.tsx`, `components/layout/Toolbar.tsx`, `components/layout/PanelHub.tsx`, `components/layout/RightColumn.tsx`, `components/layout/SettingsDialog.tsx`, `components/onboarding/WelcomeDialog.tsx`, `components/ai/AssistantSettings.tsx`, `components/ai/KeyField.tsx`; i18n `webPage.noticeWithKey`, `webPage.keepsNothingWithKey`, `webPage.desktopAssistant`
- **Guard:** `tests/e2e/180-web-page.spec.ts`, `tests/e2e/219-first-visit.spec.ts`, `tests/unit/build-pages.test.mjs`, `tests/unit/web-page.test.mjs`

## Context

Decision 0240 read "the web page keeps nothing" as strictly as it can be read: nothing goes to a server, and nothing into the browser's storage. It therefore left the assistant out: it needs a key, which the page would not keep, and it sends the design to a service. Decision 0279 then took the assistant's button, its hub item and its line in the welcome off the page.

The repository's owner settled in [spec 11](../specs/11-assistant-and-bundle.md): an assistant in the app and on the web page too, with a person's own key from the provider they choose; no server of this project's; the web page never remembers a key; and the intent page's sentence "The web page shows it with the example project and keeps nothing" stays. What changes is 0240's reading.

## Decision

- **The assistant is offered on the web page as in the desktop app:** its button in the toolbar, its item in the panel hub, its line in the welcome, its section in the settings. It works with a key of the person's own, for the providers whose hosts take a request from a browser (decision [0346](0346-a-provider-is-on-the-web-page-when-its-host-takes-a-request-from-a-browser.md)).
- **The page still keeps nothing.** The key is held for the open tab, in a worker of the page, and kept nowhere: not in the browser's storage, not in a cookie, not in the address. A reload asks for it again. The conversation ends with the tab, as everything on the page does (decision [0345](0345-the-assistant-talks-to-a-provider-through-one-seam-and-the-key-is-held-where-the-window-cannot-take-it.md)).
- **"Nothing goes to a server" now reads: nothing goes anywhere until a person enters a key of their own, and then to the provider they chose.** The project's own repository runs no server. The published page's policy names the providers' hosts beside the page's own folder, and no other; the build script holds that list and refuses any other. Before a key is entered the page asks none of them.
- **The page says what leaves it.** While no key is entered the band reads as before: "Web page – nothing is kept. 'Save' downloads the project." With one, it says that what is typed, the parts of the project the assistant asks for and the pictures it is shown go to the named provider, and its tooltip that this happens under the person's key, directly from the page, and that the page itself still keeps nothing.
- **What only the desktop app does** now says of the assistant: it keeps the key in the computer's key store and the conversation between starts, and can talk to an endpoint of one's own.

## Consequences

- A visitor without a key sees and can do what they could before; the page asks no one.
- The band is longer while a key is entered: it is one sentence that is not cut short, because it says where a person's project goes.
- 0240 stands in everything else: the same build, marked; the browser's storage replaced by one that ends with the tab; no auto-save; files as a browser can; one workflow. 0279 stands in the band's one line, the example's line and the status bar.
- Entries on the web page are still read only (decision [0237](0237-on-the-web-page-the-entries-are-read-only-and-that-is-said-before-anything-is-typed.md)); spec 11 changes that with the bundle, which is not built here.
