import type { Page, Route } from '@playwright/test'
import './helpers'

/**
 * The assistant in the browser tests (spec 11): no test asks a real provider.
 *  - `standIn` hands the stand-in provider its answers through the window's own door (assistant/standInDoor.ts): the
 *    assistant then talks to it through the same transport, worker and host as to a real provider;
 *  - `noProviders` answers for the providers' hosts inside the browser, so a request to one of them never leaves the
 *    machine, and keeps what was asked: its address, its headers, its body. Playwright answers a worker's requests
 *    too, which is where the assistant's requests come from.
 */

/** One answer of the stand-in provider (src/shared/assistant/standIn.ts StandInStep) */
export interface Step {
  text?: string
  toolCalls?: { name: string; input: unknown; id?: string; invalid?: string }[]
  sources?: { url: string; title: string; passage: string }[]
  research?: { action: 'search' | 'read'; query?: string; url?: string; failed?: string }[]
  usage?: { inputTokens?: number; outputTokens?: number; cachedInputTokens?: number; cacheWriteTokens?: number; webSearches?: number }
  stop?: 'end' | 'tool-calls' | 'max-tokens' | 'paused' | 'refusal'
  refusal?: { category: string | null; explanation: string | null }
  error?: { kind: string; message: string; status?: number }
  hang?: boolean
  delayMs?: number
  model?: string
}

/** What the stand-in was asked: the requests as they came (src/shared/assistant/seam.ts TurnRequest) */
export interface Asked {
  provider: string
  model: string
  system: { stable: string; changing: string }
  messages: { role: string; parts?: { type: string; text?: string }[]; text?: string; toolCalls?: { name: string; input: unknown }[]; answers?: { name: string; ok: boolean; text: string }[] }[]
  tools: { name: string }[]
  research: boolean
}

/** The stand-in provider is the chosen one, with these answers to come; `model` picks one of its models */
export async function standIn(page: Page, script: Step[], options: { model?: string } = {}): Promise<void> {
  await page.waitForFunction(() => typeof (window as any).__assistantStandIn === 'function')
  await page.evaluate(([s, o]) => (window as any).__assistantStandIn(s, o), [script, options] as const)
}

export const standInLog = (page: Page): Promise<Asked[]> => page.evaluate(() => (window as any).__assistantStandInLog())

/** The whole of what the assistant was told before the conversation, of one request: the rules, then the project */
export const systemOf = (asked: Asked): string => asked.system.stable + asked.system.changing

/**
 * After a reload inside a test: the app again, without the welcome over it (the boot helper's init script brings
 * the welcome back with every load).
 */
export async function reloaded(page: Page): Promise<void> {
  await page.reload()
  await page.waitForFunction(() => !!window.__uiStore && !!window.__projectStore && typeof (window as any).__assistantStandIn === 'function')
  await page.evaluate(() => window.__uiStore.getState().setHasSeenWelcome())
}

/** The assistant's panel, opened through the store as the toolbar's button opens it */
export async function openChat(page: Page) {
  await page.evaluate(() => window.__uiStore.getState().setShowChatPanel(true))
  return page.getByRole('dialog', { name: /KI-Assistent|AI Assistant/ })
}

/** Type a message and send it */
export async function say(page: Page, text: string): Promise<void> {
  const chat = page.getByRole('dialog', { name: /KI-Assistent|AI Assistant/ })
  await chat.getByRole('textbox').fill(text)
  await chat.getByRole('textbox').press('Enter')
}

export const PROVIDER_HOSTS = /^https:\/\/(api\.anthropic\.com|openrouter\.ai|generativelanguage\.googleapis\.com|api\.openai\.com)\//

export interface ProviderRequest { url: string; method: string; headers: Record<string, string>; body: string | null }

/**
 * Every request to a provider's host is answered here, inside the browser, and kept. `answer` says what a request
 * gets (status, body, content type); without one, every request is refused as a key the provider does not take.
 */
export async function noProviders(page: Page, answer?: (request: ProviderRequest) => { status: number; body: string; contentType?: string } | null): Promise<ProviderRequest[]> {
  const requests: ProviderRequest[] = []
  await page.context().route(PROVIDER_HOSTS, async (route: Route) => {
    const r = route.request()
    // the browser's own question before a request to another origin (whether the host takes it): answered yes, as
    // the providers' hosts do for a browser (decision 0346), and not counted as a request of the page
    if (r.method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET, POST, OPTIONS', 'access-control-allow-headers': r.headers()['access-control-request-headers'] ?? '*', 'access-control-max-age': '600' } })
      return
    }
    const request = { url: r.url(), method: r.method(), headers: r.headers(), body: r.postData() }
    requests.push(request)
    const given = answer?.(request) ?? { status: 401, body: JSON.stringify({ type: 'error', error: { type: 'authentication_error', message: 'invalid key (answered by the test)' } }) }
    await route.fulfill({
      status: given.status, body: given.body, contentType: given.contentType ?? 'application/json',
      headers: { 'access-control-allow-origin': '*', 'access-control-expose-headers': '*' }
    })
  })
  return requests
}

/**
 * What Anthropic's host answers, for `noProviders`: its list of models, and for each request for an answer the next
 * step of a script as the Messages API streams it — the recorded answers of the unit tests
 * (tests/unit/assistant-wire.mjs), so the real module and its SDK run in the page's worker as against the real host.
 */
export async function anthropicAnswers(script: Step[]): Promise<(request: ProviderRequest) => { status: number; body: string; contentType?: string } | null> {
  // @ts-expect-error a plain module of the unit tests, without types
  const wire = await import('../unit/assistant-wire.mjs')
  const steps = [...script]
  let n = 0
  const models = { has_more: false, first_id: 'claude-opus-5-5', last_id: 'claude-opus-5-5', data: [{
    type: 'model', id: 'claude-opus-5-5', display_name: 'Claude Opus 5.5', created_at: '2026-09-21T00:00:00Z', deprecated_at: null, retires_at: null, lifecycle: 'active', line: 'opus', max_input_tokens: 1000000, max_tokens: 128000,
    capabilities: { image_input: { supported: true }, pdf_input: { supported: true }, server_tools: { supported: true, web_search: { supported: true }, code_execution: { supported: true } } }
  }] }
  return (request) => {
    const url = new URL(request.url)
    if (url.hostname !== 'api.anthropic.com') return null
    if (url.pathname === '/v1/models') return { status: 200, body: JSON.stringify(models) }
    if (url.pathname !== '/v1/messages') return { status: 404, body: JSON.stringify({ type: 'error', error: { type: 'not_found_error', message: 'no such address' } }) }
    const step = steps.shift()
    if (!step) return { status: 400, body: JSON.stringify({ type: 'error', error: { type: 'invalid_request_error', message: 'the recorded answers are used up' } }) }
    const model = JSON.parse(request.body ?? '{}').model
    return { status: 200, contentType: 'text/event-stream', body: wire.anthropicEvents(step, model, ++n).join('') }
  }
}

/**
 * What a host of the chat-completions format answers, for `noProviders` (OpenAI's, or Google's OpenAI-compatible
 * interface): its list of models, and for each request for an answer the next step of a script as that format
 * streams it — the answers of the unit tests (tests/unit/assistant-wire.mjs, written from the providers'
 * documentation), so the real module runs in the page's worker as against the real host. `refuses`: while it returns
 * an answer, the host does not take the key and gives that answer to every request.
 */
export async function chatAnswers(
  host: 'api.openai.com' | 'generativelanguage.googleapis.com', models: unknown, script: Step[],
  refuses?: (request: ProviderRequest) => { status: number; body: unknown } | null
): Promise<(request: ProviderRequest) => { status: number; body: string; contentType?: string } | null> {
  // @ts-expect-error a plain module of the unit tests, without types
  const wire = await import('../unit/assistant-wire.mjs')
  const steps = [...script]
  let n = 0
  return (request) => {
    const url = new URL(request.url)
    if (url.hostname !== host) return null
    const no = refuses?.(request)
    if (no) return { status: no.status, body: JSON.stringify(no.body) }
    if (url.pathname.endsWith('/models')) return { status: 200, body: JSON.stringify(models) }
    if (!url.pathname.endsWith('/chat/completions')) return { status: 404, body: JSON.stringify({ error: { message: 'no such address' } }) }
    const step = steps.shift()
    if (!step) return { status: 400, body: JSON.stringify({ error: { message: 'the recorded answers are used up' } }) }
    const model = JSON.parse(request.body ?? '{}').model
    return { status: 200, contentType: 'text/event-stream', body: wire.chatEvents(step, model, ++n, { cost: false, signatures: host !== 'api.openai.com' }).join('') }
  }
}

/**
 * Where on the page a text is found: in its stores (the window's local and session storage, the cookies, the
 * address, the app's own stores), in its global names (everything reachable from `window` by a name), and in its
 * elements (the document's markup, every field's value, and what React keeps on each element: its props and state).
 * Empty: the text is nowhere the page's own code can reach by looking.
 */
export async function findOnPage(page: Page, text: string): Promise<string[]> {
  return page.evaluate((needle) => {
    const found: string[] = []
    const hit = (where: string): void => { if (found.length < 40) found.push(where) }
    const has = (value: unknown): boolean => { try { return typeof value === 'string' ? value.includes(needle) : JSON.stringify(value)?.includes(needle) === true } catch { return false } }

    // stores
    for (const [name, store] of [['localStorage', localStorage], ['sessionStorage', sessionStorage]] as const) {
      for (let i = 0; i < store.length; i++) { const key = store.key(i)!; if (has(key) || has(store.getItem(key))) hit(`${name}:${key}`) }
    }
    if (has(document.cookie)) hit('cookie')
    if (has(location.href)) hit('address')
    if (has(history.state)) hit('history.state')
    const w = window as unknown as Record<string, any>
    for (const name of ['__projectStore', '__uiStore', '__assistantSettings', '__designStore', '__staticStore']) {
      const state = w[name]?.getState?.()
      if (state && has(state)) hit(`store:${name}`)
    }

    // everything reachable by a name, from a root: own properties, also those that are not listed; what React keeps
    // on an element (its fibre, with every component's props and state) is reached through the element
    const seen = new Set<object>()
    let budget = 600_000
    const walk = (value: unknown, path: string, depth: number): void => {
      if (typeof value === 'string') { if (value.includes(needle)) hit(path); return }
      if (value === null || (typeof value !== 'object' && typeof value !== 'function')) return
      if (depth > 80 || budget <= 0 || seen.has(value as object)) return
      seen.add(value as object)
      budget--
      if (ArrayBuffer.isView(value) || value instanceof ArrayBuffer || value instanceof Window) return
      // a promise is not looked into; one that fails must not become an error of the page through this search
      if (value instanceof Promise) { value.catch(() => undefined); return }
      if (value instanceof Map) { let i = 0; for (const [k, v] of value) { walk(k, `${path}<key ${i}>`, depth + 1); walk(v, `${path}<value ${i++}>`, depth + 1) } }
      if (value instanceof Set) { let i = 0; for (const v of value) walk(v, `${path}<item ${i++}>`, depth + 1) }
      let names: (string | symbol)[] = []
      try { names = Reflect.ownKeys(value as object) } catch { return }
      // a class's own pattern object (X.prototype) holds no values: its getters belong to the objects made from it,
      // and asked of the pattern itself they fail. Only what it holds as a plain value is read there
      const pattern = typeof (value as any).constructor === 'function' && (value as any).constructor.prototype === value
      for (const name of names) {
        let child: unknown
        try {
          const own = Object.getOwnPropertyDescriptor(value as object, name)
          if (pattern && own && !('value' in own)) continue
          child = (value as any)[name]
        } catch { continue }
        walk(child, `${path}.${String(name)}`, depth + 1)
      }
    }
    for (const name of Reflect.ownKeys(window)) {
      if (name === 'window' || name === 'self' || name === 'top' || name === 'parent' || name === 'frames' || name === 'document') continue
      let value: unknown
      try { value = (window as any)[name] } catch { continue }
      walk(value, `window.${String(name)}`, 0)
    }

    // elements: the markup, every field's value, and what hangs on each element
    if (has(document.documentElement.outerHTML)) hit('markup')
    for (const el of Array.from(document.querySelectorAll('*'))) {
      const field = el as HTMLInputElement
      if (typeof field.value === 'string' && field.value.includes(needle)) hit(`value of <${el.tagName.toLowerCase()}>`)
      for (const name of Reflect.ownKeys(el)) walk((el as any)[name], `<${el.tagName.toLowerCase()}>.${String(name)}`, 0)
    }
    return found
  }, text)
}
