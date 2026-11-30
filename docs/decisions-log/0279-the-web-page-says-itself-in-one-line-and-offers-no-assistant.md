# 0279. The web page says itself in one line, says that its example is a project being planned, and offers no assistant

- **Status:** Accepted, 2026-11-29. Supersedes in part [0240](0240-the-web-page-keeps-nothing-and-one-workflow-publishes-it.md): the words and the length of the band, when the status bar shows its line, and that the assistant has no button on the web page. Superseded in part by [0347](0347-the-assistant-is-on-the-web-page-with-a-persons-own-key-and-the-page-says-what-leaves-it.md): no assistant on the web page.
- **Code:** `components/web/WebPageNotice.tsx` (`WebPageNotice`, `WebPageStatus`), `components/layout/Toolbar.tsx`, `components/layout/PanelHub.tsx`, `components/onboarding/WelcomeDialog.tsx`; i18n `webPage.notice`, `webPage.exampleNote`
- **Guard:** `tests/e2e/219-first-visit.spec.ts`, `tests/e2e/180-web-page.spec.ts`, `tests/unit/web-page.test.mjs`

## Context

Decision 0240 put a band under the toolbar that said what the web page is. It was one sentence of about 150 characters, two lines at 1280 px, and the status bar said "Web page: nothing is kept" at the same time. A visitor who opened the example saw red counts of findings and statics and "Draft – not released" with nothing that said this is a kitchen half-way through planning, whose open points are part of what is shown. The assistant, which the page does not have, was offered three times: a disabled button in the toolbar, a disabled item in the panel hub and a card in the welcome.

## Decision

- **One line:** "Web page – nothing is kept. 'Save' downloads the project." and the link "What only the desktop app does", which opens the list as before. The full sentence of 0240 (nothing is uploaded, nothing is kept on a server or in the browser) is the line's tooltip.
- **The example says what it is.** While the file held is the published example (`web:example:<name>`), a second short line says that the example is a kitchen being planned, so its open points and findings are part of it. A file of one's own, the sample or a new project has no such line.
- **The status bar does not repeat the band.** Its line shows only while the band is closed, and brings it back, as 0240 said; while the band is shown there is none.
- **No assistant on the web page.** The toolbar has no assistant button there, the panel hub no assistant item, the welcome no line about it. 0240's reasons stand: it needs a key the page would not keep and sends the design to a service. The desktop app keeps all three.

## Consequences

- The page's first lines under the toolbar are one, or two with the example.
- What 0240 decided about keeping nothing, the files, the entries and the workflow is unchanged.
