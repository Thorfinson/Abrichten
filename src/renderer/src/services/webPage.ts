/*
 * The web page (decision 0240). The built window part also runs as plain files in a browser, and a folder assembled
 * to be published (scripts/build-pages.mjs) marks its index.html: <meta name="abrichten-web-page" content="…">, the
 * names of the examples published beside it as its content. With that mark, and without the desktop app's bridge
 * (the preload's window.electronAPI), the page is the web page. The end-to-end harness serves the same build without
 * the mark, and stays the app.
 *
 * The web page keeps nothing (docs/intent.md), read as strictly as it can be: nothing goes to a server, and nothing
 * goes into the browser's own storage either. This module is the first one the page loads (main.tsx, guarded by
 * tests/unit/web-page.test.mjs). On the web page it puts a store that ends with the tab in the place of localStorage
 * and sessionStorage, before any other module reads them: the language, the "welcome seen" mark, the settings and
 * the chat are as on a first start, every time. The auto-save database is never opened there (services/storage.ts).
 * The language it opens in is the one its address names, else the browser's (pageLanguage, decision 0426).
 * What the page can do about files instead of the desktop app's bridge is services/webFiles.ts.
 *
 * Nothing here imports the app: it runs before everything else, and in Node for the tests and for the script that
 * writes the mark.
 */

/** The name of the mark in index.html */
export const WEB_PAGE_META = 'abrichten-web-page'

/** The name of a published example: its folder and its files are named after it, so it is plain */
export const EXAMPLE_NAME = /^[a-z0-9][a-z0-9-]{0,63}$/

/** The mark as scripts/build-pages.mjs writes it into the head of index.html */
export function webPageMark(examples: readonly string[]): string {
  const bad = examples.filter((name) => !EXAMPLE_NAME.test(name))
  if (bad.length) throw new Error(`not the name of an example: ${bad.join(', ')}`)
  return `<meta name="${WEB_PAGE_META}" content="${examples.join(' ')}" />`
}

/** What the mark says: the examples published beside the page; null when the page carries no mark */
export function readWebPageMark(doc: Pick<Document, 'querySelector'>): { examples: string[] } | null {
  const mark = doc.querySelector(`meta[name="${WEB_PAGE_META}"]`)
  if (!mark) return null
  const names = (mark.getAttribute('content') ?? '').split(/\s+/).filter((name) => EXAMPLE_NAME.test(name))
  return { examples: [...new Set(names)] }
}

/** A store with the interface of localStorage that lives in the page's memory and ends with the tab */
export function memoryStorage(): Storage {
  const items = new Map<string, string>()
  return {
    get length() { return items.size },
    clear: () => items.clear(),
    getItem: (key: string) => items.get(String(key)) ?? null,
    key: (index: number) => [...items.keys()][index] ?? null,
    removeItem: (key: string) => { items.delete(String(key)) },
    setItem: (key: string, value: string) => { items.set(String(key), String(value)) }
  }
}

/**
 * Puts a store that ends with the tab in the place of the window's localStorage and sessionStorage, so nothing the
 * page remembers outlives the visit and nothing an earlier visit left is read. True when both are in place.
 */
export function keepNothing(win: object): boolean {
  let done = true
  for (const name of ['localStorage', 'sessionStorage']) {
    const store = memoryStorage()
    try {
      Object.defineProperty(win, name, { configurable: true, enumerable: true, value: store })
    } catch { /* said below */ }
    let now: unknown
    try { now = (win as Record<string, unknown>)[name] } catch { /* a browser that blocks its storage throws on reading it */ }
    if (now !== store) done = false
  }
  return done
}

/** The languages the window speaks */
export type PageLang = 'de' | 'en'

/** A language as an address or a browser names it ("de", "EN", "de-AT", "en_GB"), as one the window speaks; else null */
export function langOf(tag: string | null | undefined): PageLang | null {
  const primary = (tag ?? '').trim().toLowerCase().split(/[-_]/)[0]
  return primary === 'de' || primary === 'en' ? primary : null
}

/**
 * The language the web page opens in (decision 0426): the one its address names (?lang=de or ?lang=en, beside any other
 * parameter such as ?example=), else the first of the browser's languages that is German or English, else English. A
 * language the window does not speak is passed over, as an absent one is. The settings switch changes it for the tab;
 * nothing keeps it (the page keeps nothing), so a reload opens in this language again. The desktop app keeps its own
 * setting (i18n/index.ts).
 */
export function pageLanguage(search: string, browser: readonly string[]): PageLang {
  return langOf(new URLSearchParams(search).get('lang')) ?? browser.map(langOf).find((l) => l !== null) ?? 'en'
}

const mark = typeof window === 'undefined' || typeof document === 'undefined' || window.electronAPI ? null : readWebPageMark(document)

/**
 * On the web page: the examples published beside it, the example its address asks for (?example=<name>, as written: it
 * may name none of them), and the language it opens in (pageLanguage). Null in the desktop app, the end-to-end harness
 * and Node.
 */
export const webPage: { examples: string[]; startExample: string | null; lang: PageLang } | null =
  mark && {
    ...mark,
    startExample: new URLSearchParams(window.location.search).get('example'),
    lang: pageLanguage(window.location.search, navigator.languages?.length ? navigator.languages : [navigator.language])
  }

/** The page is the web page: it keeps nothing, and reaches files only as a browser can */
export const IS_WEB_PAGE = mark !== null

if (mark && !keepNothing(window)) console.error('The web page could not replace the browser\'s storage: preferences may be kept in this browser.')
