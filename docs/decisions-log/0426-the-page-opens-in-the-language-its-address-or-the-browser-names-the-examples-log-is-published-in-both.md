# 0426. The page opens in the language its address or the browser names; the example's log is published in both

- **Status:** Accepted, 2026-12-02. Supersedes in part [0240](0240-the-web-page-keeps-nothing-and-one-workflow-publishes-it.md) (the page starts in the browser's language, German or else English) and [0241](0241-the-example-project-is-produced-by-a-script-and-published-without-provenance.md) (one folder of four files, the decisions log in the one language `--lang` names).
- **Code:** `services/webPage.ts` (`pageLanguage`, `langOf`, `webPage.lang`), `i18n/index.ts`, `scripts/publish-example.mjs` (`langsOf`, `logLanguages`, `--lang`), `scripts/lib/example.mjs` (`LOG_LANGS`, `logFileIn`, `exampleFiles`), `scripts/build-pages.mjs` (`exampleToPublish`), `.gitignore`
- **Guard:** `tests/unit/web-page.test.mjs`, `tests/unit/published-example.test.mjs`, `tests/unit/build-pages.test.mjs`, `tests/e2e/339-web-page-language.spec.ts`

## Context

The repository's owner wants every text a person reads in German and in English, the decisions log "in the window, on the page and in the repository", and the web page's language to be named in its address ([spec 13](../specs/13-two-languages.md)). Two things stood against it:

- The web page started in the browser's language, German or else English ([decision 0240](0240-the-web-page-keeps-nothing-and-one-workflow-publishes-it.md)). A link could not say in which language to show the example: a German page could not be linked from an English text, nor the other way round.
- `scripts/publish-example.mjs` wrote one decisions log, `decisions-log.md`, in the language `--lang` named ([decision 0241](0241-the-example-project-is-produced-by-a-script-and-published-without-provenance.md)). The project file and the entries file carry both languages themselves once their texts are translated ([decision 0418](0418-a-text-keeps-its-own-language-in-its-field-and-its-translation-stands-beside-it-in-the-object-that-holds-it.md)), but a reader of the other language found no page of the decisions in the repository.

## Decision

- **The page opens in the language its address names:** `?lang=de` or `?lang=en`, beside any other parameter (`?example=example-kitchen&lang=de`, in either order), in any case and with or without a region (`DE`, `de-AT`). Else in the first of the browser's languages that is German or English; else in English. A language the window does not speak is passed over as an absent one is, without a word: the page then speaks as it would without the parameter, and nothing is lost. One function, `services/webPage.ts` `pageLanguage`, is the only reader of the address and of the browser's languages for this; `i18n/index.ts` starts the window in `webPage.lang`.
- **The settings switch changes it for the tab.** The address is not rewritten; the page keeps nothing, so a reload opens in the language the address or the browser names again. The desktop app keeps its own setting, and `?lang=` means nothing there.
- **The page offers the decisions log in its language.** The entries panel builds the log from the example's entries in the window's language ([decision 0423](0423-an-entrys-translation-is-not-part-of-what-it-says-it-moves-no-door-and-the-persons-wording-stays-as-said.md)); handed over without provenance it is, byte for byte, the page the repository publishes in that language.
- **The example's decisions log is published in both languages.** `node scripts/publish-example.mjs PROJECT_FOLDER --lang en,de` writes one page per language, each through the export's document kind `decisionsLog` without provenance, from the published pair: `decisions-log.md` in the language the project's texts are written in (`textLanguage`), where the project states none in the first language named, and `decisions-log.<other>.md` in the other. The project file and the entries file stay one each. The README states the hash of every page and links both.
- **Both languages are the default** (`de,en`), so a run without `--lang` does not drop the second page. One language named (`--lang de`, `--lang en`) writes the four files as before, with the README as before. The first language named is also the language of what the script says: a refusal, what loading says.
- **The page takes what the example holds.** `scripts/build-pages.mjs` copies the pages there are and refuses a file the README states that is not there, as it refuses one with another hash. `.gitignore` lets in `decisions-log.de.md` and `decisions-log.en.md` beside the four files, and nothing else.

## Consequences

- The example can be linked in either language: `?example=example-kitchen&lang=de`.
- The repository holds a second page of the example's log, about as large as the first.
- Without a stated text language both pages carry the same texts, each in the app's words of its own language.
- The log the page hands over is named `decisions-log.md` in either language: the window's export writes one page per folder. In the repository the page in the other language is `decisions-log.<lang>.md`.
- When the project's text language turns, `decisions-log.md` turns with it, and the page of the language before is removed by the next run.
- Not built: the page does not link the published pages of the log; a `?lang=` it cannot speak is not said.
