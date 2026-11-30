import { test, expect, type Page } from '@playwright/test'
import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createServer, type Server } from 'node:http'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { extname, join, normalize } from 'node:path'
import { promisify } from 'node:util'
import './helpers'
import { openFinding, unfoldWorkedOut } from './findings-helpers'
import { anthropicAnswers, findOnPage, noProviders, PROVIDER_HOSTS, type ProviderRequest } from './assistant-fixture'

/**
 * The web page (decisions 0240, 0241, 0347): the built window part as plain files in a browser, under a sub-path of a
 * host, as a project page is served. The folder is the one the scripts make, for real: an invented private project
 * (tests/example-shelf.mjs) goes through scripts/publish-example.mjs, and scripts/build-pages.mjs assembles the folder
 * from this worktree's build. A small server in this file serves it as a static host does: no fallback page, a
 * missing file is 404.
 *  - the page starts under the sub-path, asks nothing outside its own folder, and says once what it is;
 *  - it keeps nothing: no auto-save, nothing in the browser's storage, and a reload starts afresh;
 *  - "Open the example" and the link ?example=… load the published project file with its entries through the opening
 *    the app uses for a file, with the load report; the entries are shown without provenance and are not written;
 *  - that the example's entries cannot be written is said before anything is typed: the entries panel is read only in
 *    words, and a finding cannot be accepted (an acceptance is an entry, decision 0233), with the same sentence; in a
 *    project of one's own they can (decision 0356; with the bundle: 293-web-bundle.spec.ts);
 *  - without a published example there is no such entry;
 *  - "Open" reads a file the person chooses, "Save" is a download;
 *  - the assistant works on the page with a person's own key (spec 11, acceptance criteria 2 and 3): the page's
 *    policy names the providers' hosts and no other; without a key the page asks none of them; a key goes from its
 *    field to a worker of the page and is nowhere the page's own code could find it, nor in the browser's storage,
 *    the cookies or the address; the band says what leaves the page; a reload asks for the key again. The provider's
 *    host is answered for inside the browser: no request leaves the machine.
 * The pieces without a browser: tests/unit/web-page.test.mjs, web-page-entries.test.mjs, published-example.test.mjs,
 * build-pages.test.mjs.
 */
const run = promisify(execFile)
const MIME: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.md': 'text/markdown; charset=utf-8' }

let dir = ''
let server: Server
let origin = ''
/** The page with the example, and the page of a repository that publishes none */
const SITE = '/abrichten'
const BARE = '/ohne'

test.beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'abrichten-web-page-e2e-'))
  const script = (...args: string[]) => run(process.execPath, args, { cwd: process.cwd(), windowsHide: true })
  await script('tests/example-shelf.mjs', join(dir, 'privat', 'Musterregal'))
  await script('scripts/publish-example.mjs', join(dir, 'privat', 'Musterregal'), '--projects', join(dir, 'projects'))
  await script('scripts/build-pages.mjs', '--out', join(dir, 'site'), '--projects', join(dir, 'projects'))
  await script('scripts/build-pages.mjs', '--out', join(dir, 'bare'), '--projects', join(dir, 'keine'))
  const roots: Record<string, string> = { [SITE]: join(dir, 'site'), [BARE]: join(dir, 'bare') }
  server = createServer(async (req, res) => {
    const path = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname)
    // a page of the same origin that is not the app: to look at what the origin's storage holds
    if (path === '/probe.html') { res.writeHead(200, { 'Content-Type': MIME['.html'] }); res.end('<!doctype html><title>probe</title>'); return }
    if (path === '/favicon.ico') { res.writeHead(204); res.end(); return }
    const prefix = Object.keys(roots).find((p) => path === p || path.startsWith(`${p}/`))
    if (!prefix) { res.writeHead(404); res.end('not found'); return }
    // as a host does for a project page: the folder's address without a slash leads to the one with it
    if (path === prefix) { res.writeHead(301, { Location: `${prefix}/` }); res.end(); return }
    const rel = normalize(path.slice(prefix.length + 1) || 'index.html')
    if (rel.startsWith('..')) { res.writeHead(403); res.end(); return }
    try {
      const body = await readFile(join(roots[prefix], rel.endsWith('/') || rel.endsWith('\\') ? join(rel, 'index.html') : rel))
      res.writeHead(200, { 'Content-Type': MIME[extname(rel)] ?? 'application/octet-stream' })
      res.end(body)
    } catch {
      res.writeHead(404)
      res.end('not found')
    }
  })
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})

test.afterAll(async () => {
  await new Promise((done) => server?.close(done))
  if (dir) await rm(dir, { recursive: true, force: true })
})

/** Open the page and wait for the app; what it asked the network for and what went wrong are collected */
async function open(page: Page, path: string): Promise<{ requests: string[]; errors: string[] }> {
  const requests: string[] = []
  const errors: string[] = []
  page.on('request', (r) => { if (/^https?:/.test(r.url())) requests.push(r.url()) })
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  await page.goto(origin + path)
  await page.waitForFunction(() => !!window.__projectStore && !!window.__uiStore)
  return { requests, errors }
}
const projectName = (page: Page) => page.evaluate(() => window.__projectStore.getState().project.name as string)
const heldFile = (page: Page) => page.evaluate(() => window.__uiStore.getState().projectFile as { path: string; target: string; hash: string } | null)
const welcome = (page: Page) => page.getByRole('dialog', { name: 'Welcome to Abrichten' })
const notice = (page: Page) => page.getByTestId('web-page-notice')
/** The one sentence on the entries of the published example (i18n webPage.entriesNotWritten) */
const NOT_WRITTEN = 'the published example is shown and not changed; in a project of your own you write entries here, and they stay in this tab until you save'
/** The published entries file's hash, and the one the window holds */
const publishedEntries = async () => createHash('sha256').update(await readFile(join(dir, 'site', 'examples', 'example-kitchen', 'example-kitchen.abrichten.entwurf.json'))).digest('hex')
const heldEntries = (page: Page) => page.evaluate(() => (window as any).__designStore.getState().hash as string | null)
/** The list of findings, every severity shown and every check unfolded (it opens as its checks, decision 0334) */
async function openFindings(page: Page) {
  const light = page.getByTestId('hud-findings')
  await expect(light).not.toHaveAttribute('data-state', 'pending', { timeout: 10_000 })
  await light.click()
  const list = page.getByTestId('findings-panel')
  await expect(list).toBeVisible()
  await list.getByTestId('findings-severity-all').click()
  await unfoldWorkedOut(list)
  return list
}

test('under a sub-path the page starts, asks for nothing outside its folder, and says once what it is', async ({ page }) => {
  const { requests, errors } = await open(page, SITE)   // without the slash: the host leads to the folder
  expect(page.url()).toBe(`${origin}${SITE}/`)
  await expect(welcome(page)).toBeVisible()
  await page.getByRole('button', { name: 'Empty project' }).click()

  // once, quietly: one line under the toolbar (decision 0279); the whole sentence in its tooltip
  await expect(page.getByTestId('web-page-line')).toHaveText('Web page – nothing is kept. “Save” downloads the project.')
  await expect(page.getByTestId('web-page-line')).toHaveAttribute('title', 'Abrichten runs here in your browser only. Nothing is uploaded, and nothing is kept, on a server or in this browser: your work ends with the tab, and “Save” hands you the project as a file.')
  // while the notice is shown the status bar does not say it again
  await expect(page.getByTestId('web-page-status')).toHaveCount(0)
  await expect(page.getByTestId('web-page-desktop-list')).toHaveCount(0)
  await page.getByTestId('web-page-desktop-only').click()
  await expect(page.getByTestId('web-page-desktop-list').locator('li')).toHaveText([
    /^It works on a project file on your disk: it saves into the file, keeps an auto-save and notices changes made outside the app\./,
    /^It reads and writes the entries beside a project file/,
    /^It keeps the assistant’s key in the computer’s key store and the conversation between starts, and it can talk to an endpoint of your own\. Here the key is held for the open tab only, and the conversation ends with it\.$/,
    /^It comes with the scripts/
  ])
  // closed, it stays closed; the status bar keeps one line, where the app says "auto-saved", and brings it back
  await page.getByTestId('web-page-notice-close').click()
  await expect(notice(page)).toHaveCount(0)
  await expect(page.getByTestId('web-page-status')).toHaveText('Web page: nothing is kept')
  await page.getByTestId('web-page-status').click()
  await expect(notice(page)).toBeVisible()

  // the assistant is here too (spec 11, decision 0347): its button, and its settings with the key's field. Without a
  // key it says so; opening it and its settings asks no one
  await expect(page.getByRole('button', { name: 'AI Assistant' })).toHaveCount(1)
  await page.getByRole('button', { name: 'AI Assistant' }).click()
  const chat = page.getByRole('dialog', { name: 'AI Assistant' })
  await expect(chat.getByTestId('chat-no-key')).toContainText('No key is set.')
  await expect(chat.getByTestId('chat-no-key')).toContainText('Enter a key of your own for Anthropic in the settings. The app talks to the provider directly with it; no server of this project is in between.')
  await chat.getByRole('button', { name: 'Open Settings' }).click()
  await expect(page.getByRole('navigation', { name: 'Settings' }).getByRole('button')).toHaveText(['General', 'Export', 'AI / API'])
  await page.getByRole('navigation', { name: 'Settings' }).getByRole('button', { name: 'AI / API' }).click()
  const section = page.getByTestId('assistant-settings')
  // the providers whose hosts take a request from a browser; an endpoint of one's own is the desktop app's, in words
  // (Google's and OpenAI's hosts take one too, tried without a key: decision 0367)
  await expect(section.getByRole('group', { name: 'Provider' }).getByRole('button')).toHaveText(['Anthropic', 'OpenRouter', 'Google', 'OpenAI'])
  await expect(section.getByTestId('assistant-desktop-only')).toHaveText('An own OpenAI-compatible endpoint is offered in the desktop app only.')
  await expect(section.getByTestId('assistant-key')).toHaveAttribute('data-set', 'no')
  await expect(section.getByTestId('assistant-model-start')).toContainText('Claude Opus 5.5')
  // a provider whose start model is found in its list is named with it before the list is read (decision 0368; before,
  // the line said only that the models are listed once a key is set)
  await section.getByTestId('assistant-provider-openrouter').click()
  await expect(section.getByTestId('assistant-model-start')).toHaveText('Starts with Claude Opus 5.5: the model is looked up in the provider’s list once a key is set.')
  await section.getByTestId('assistant-provider-google').click()
  await expect(section.getByTestId('assistant-model-start')).toHaveText('Starts with Gemini Neon: the model is looked up in the provider’s list once a key is set.')
  await section.getByTestId('assistant-provider-openai').click()
  await expect(section.getByTestId('assistant-model-start')).toHaveText('Starts with Sol 6.2: the model is looked up in the provider’s list once a key is set.')
  await section.getByTestId('assistant-provider-anthropic').click()
  await page.getByRole('button', { name: 'Close' }).last().click()
  // the band reads as before while no key is entered
  await expect(page.getByTestId('web-page-line')).toHaveText('Web page – nothing is kept. “Save” downloads the project.')

  // the page's policy names the providers' hosts and no other (acceptance criterion 3)
  const policy = await page.evaluate(() => document.querySelector('meta[http-equiv="Content-Security-Policy"]')!.getAttribute('content')!)
  expect(policy).toBe("default-src 'self'; script-src 'self'; worker-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self' https://api.anthropic.com https://openrouter.ai https://generativelanguage.googleapis.com https://api.openai.com; object-src 'none'; base-uri 'none'")
  // without a key the page asked none of them: every request went to the page's own folder
  expect(requests.length).toBeGreaterThanOrEqual(3)
  expect(requests.filter((u) => !u.startsWith(`${origin}${SITE}`))).toEqual([])
  expect(requests.filter((u) => PROVIDER_HOSTS.test(u))).toEqual([])
  // and the policy lets the page's own code connect nowhere else
  expect(await page.evaluate(() => fetch('https://example.com/', { mode: 'no-cors' }).then(() => 'sent', () => 'refused'))).toBe('refused')
  expect(errors.filter((e) => !/Content Security Policy|example\.com/.test(e))).toEqual([])
})

test('with a key entered: it is in the page\'s worker and nowhere the page could find it, the band says what leaves, a reload asks again', async ({ page, context }) => {
  const KEY = 'sk-ant-test-KEY-0123456789-invented-UVWX'
  // Anthropic's host, answered for inside the browser with recorded answers: the real module and its SDK run in the
  // page's worker, under the page's policy
  const answers = await anthropicAnswers([
    { text: 'Ein Hängeschrank mit sechs Teilen.', usage: { inputTokens: 2100, outputTokens: 40 } }
  ])
  const asked: ProviderRequest[] = await noProviders(page, answers)
  const { requests, errors } = await open(page, `${SITE}/`)
  await welcome(page).getByRole('button', { name: /^Small sample/ }).click()
  await expect(welcome(page)).toHaveCount(0)

  // the key is entered in its field, in the settings
  await page.getByRole('button', { name: 'Settings' }).click()
  await page.getByRole('navigation', { name: 'Settings' }).getByRole('button', { name: 'AI / API' }).click()
  const section = page.getByTestId('assistant-settings')
  expect(asked).toEqual([])
  await section.getByTestId('assistant-key-field').fill(KEY)
  await section.getByTestId('assistant-key-save').click()
  await expect(section.getByTestId('assistant-key')).toHaveAttribute('data-set', 'yes')
  await expect(section.getByTestId('assistant-key-field')).toHaveValue('')
  await expect(section.getByTestId('assistant-key-state')).toHaveText(/^A key is set \(it ends with UVWX\)\. It is held for this tab only and kept nowhere: a reload asks for it again\./)
  // with the key the provider's models are listed, and the start model is the chosen one, with its published price
  await expect(section.getByTestId('assistant-model')).toHaveValue('claude-opus-5-5')
  await expect(section.getByTestId('assistant-model-price')).toHaveText('Price: $4.00 per million tokens in, $20.00 out. Published prices, read on 2026-11-30: source')
  await page.getByRole('button', { name: 'Close' }).last().click()

  // the band says what leaves the page, to whom, and its tooltip that the page itself still keeps nothing
  const line = page.getByTestId('web-page-line')
  await expect(line).toHaveText('Web page – nothing is kept here. With your key, what you type, the parts of the project the assistant asks for and the pictures it is shown go to Anthropic.')
  await expect(line).toHaveAttribute('title', /^Abrichten runs here in your browser only\. A key for Anthropic is entered: .* The page itself still keeps nothing, on a server or in this browser, and this project runs no server: your work ends with the tab, and so does the key\.$/)

  // a conversation: the answer comes through the worker, and says what it used at Opus 5.5's published price
  await page.getByRole('button', { name: 'AI Assistant' }).click()
  const chat = page.getByRole('dialog', { name: 'AI Assistant' })
  await chat.getByRole('textbox').fill('Was ist das für ein Schrank?')
  await chat.getByRole('textbox').press('Enter')
  const answer = chat.getByTestId('chat-answer')
  await expect(answer.getByTestId('chat-text')).toHaveText('Ein Hängeschrank mit sechs Teilen.')
  await expect(answer.getByTestId('chat-usage')).toHaveText('2,100 tokens in · 40 out · $0.0092')

  // what went to the provider's host: from the worker, with the key in the request's own header and nowhere else
  expect(asked.map((r) => `${r.method} ${new URL(r.url).pathname}`)).toEqual(['GET /v1/models', 'POST /v1/messages'])
  for (const request of asked) {
    expect(request.headers.authorization).toBe(`Bearer ${KEY}`)
    expect(request.headers['anthropic-dangerous-direct-browser-access']).toBe('true')
    const { authorization: _key, ...others } = request.headers
    expect(JSON.stringify([others, request.url, request.body])).not.toContain(KEY)
  }
  const sent = JSON.parse(asked[1].body!)
  expect(sent.model).toBe('claude-opus-5-5')
  expect(sent.stream).toBe(true)
  expect(sent.messages.at(-1).content).toEqual([{ type: 'text', text: 'Was ist das für ein Schrank?' }])
  // every other request of the page went to its own folder
  expect(requests.filter((u) => !u.startsWith(`${origin}${SITE}`) && !PROVIDER_HOSTS.test(u))).toEqual([])

  // the key is nowhere the page's own code could find it: its stores, its global names, its elements
  expect(await findOnPage(page, KEY)).toEqual([])
  expect(await findOnPage(page, KEY.slice(-8))).toEqual([])
  // not in the address, not in a cookie, not in the browser's storage — seen from a page that is not the app, too
  expect(page.url()).not.toContain(KEY)
  expect(await context.cookies()).toEqual([])
  const probe = await context.newPage()
  await probe.goto(`${origin}/probe.html`)
  expect(await probe.evaluate(async () => ({ local: Object.keys(localStorage), session: Object.keys(sessionStorage), databases: (await indexedDB.databases()).map((d) => d.name), caches: await caches.keys() }))).toEqual({ local: [], session: [], databases: [], caches: [] })
  await probe.close()
  expect(errors).toEqual([])

  // a reload asks for the key again, and the band reads as before
  page.on('dialog', (d) => { void d.accept() })
  await page.reload()
  await page.waitForFunction(() => !!window.__projectStore && !!window.__uiStore)
  await welcome(page).getByRole('button', { name: 'Empty project' }).click()
  await expect(page.getByTestId('web-page-line')).toHaveText('Web page – nothing is kept. “Save” downloads the project.')
  await page.getByRole('button', { name: 'AI Assistant' }).click()
  await expect(page.getByRole('dialog', { name: 'AI Assistant' }).getByTestId('chat-no-key')).toContainText('No key is set.')
  // the conversation ended with the tab's page, as everything on the web page does
  await expect(page.getByRole('dialog', { name: 'AI Assistant' }).getByTestId('chat-answer')).toHaveCount(0)
  expect(asked).toHaveLength(2)
})

test.describe('in German', () => {
  test.use({ locale: 'de-DE' })
  test('no language is stored, so the page starts in the browser\'s', async ({ page }) => {
    await open(page, `${SITE}/`)
    await page.getByRole('dialog', { name: 'Willkommen bei Abrichten' }).getByRole('button', { name: 'Leeres Projekt' }).click()
    await expect(page.getByTestId('web-page-line')).toHaveText('Webseite – nichts wird aufbewahrt. „Speichern“ lädt das Projekt herunter.')
    await page.getByTestId('web-page-notice-close').click()
    await expect(page.getByTestId('web-page-status')).toHaveText('Webseite: nichts wird aufbewahrt')
  })
})

test('the page keeps nothing: no auto-save, nothing in the browser\'s storage, and a reload starts afresh', async ({ page, context }) => {
  await open(page, `${SITE}/`)
  await welcome(page).getByRole('button', { name: /^Small sample/ }).click()
  await expect(welcome(page)).toHaveCount(0)
  // work: a change of the project, a preference, a setting
  await page.evaluate(() => window.__projectStore.getState().setProjectName('Mein Regal'))
  await page.evaluate(() => window.__uiStore.getState().setHudCollapsed(true))
  await page.getByRole('button', { name: 'Settings' }).click()
  await page.getByRole('button', { name: 'Deutsch' }).click()
  // the language applies at once; the settings close with one "Schließen" (decision 0280)
  await page.getByRole('button', { name: 'Schließen' }).last().click()
  await expect(page.getByTestId('web-page-line')).toHaveText('Webseite – nichts wird aufbewahrt. „Speichern“ lädt das Projekt herunter.')
  // longer than the auto-save waits (3 s): nothing says "auto-saved", because nothing was
  await page.waitForTimeout(3600)
  await expect(page.getByText(/Automatisch gesichert|Auto-saved/)).toHaveCount(0)
  await expect(page.getByText('Ungespeicherte Änderungen')).toBeVisible()
  // the page itself sees what it set, for as long as it lives
  expect(await page.evaluate(() => [localStorage.getItem('abrichten-welcomed'), localStorage.getItem('abrichten-language')])).toEqual(['1', 'de'])

  // the origin's own storage, seen from a page that is not the app: nothing
  const probe = await context.newPage()
  await probe.goto(`${origin}/probe.html`)
  expect(await probe.evaluate(async () => ({ local: Object.keys(localStorage), databases: (await indexedDB.databases()).map((d) => d.name), caches: await caches.keys() }))).toEqual({ local: [], databases: [], caches: [] })
  expect(await context.cookies()).toEqual([])
  await probe.close()

  // leaving with unsaved work asks, as nothing would bring it back; after the reload the page is as on a first visit
  const asked: string[] = []
  page.on('dialog', (d) => { asked.push(d.type()); void d.accept() })
  await page.reload()
  await page.waitForFunction(() => !!window.__projectStore)
  expect(asked).toEqual(['beforeunload'])
  await expect(welcome(page)).toBeVisible()
  expect(await projectName(page)).not.toBe('Mein Regal')
  expect(await page.evaluate(() => window.__projectStore.getState().project.assemblies.length)).toBe(0)
})

test('"Open the example" loads the published project and its entries as a file is opened, with the load report', async ({ page }) => {
  const { requests, errors } = await open(page, `${SITE}/`)
  await welcome(page).getByTestId('welcome-example').click()
  await expect.poll(() => projectName(page)).toBe('Musterregal')
  // held as the file it is: the published bytes, under the example's name
  const published = await readFile(join(dir, 'site', 'examples', 'example-kitchen', 'example-kitchen.abrichten.json'))
  expect(await heldFile(page)).toEqual({ path: 'example-kitchen/example-kitchen.abrichten.json', target: 'web:example:example-kitchen', hash: createHash('sha256').update(published).digest('hex') })
  await expect(page).toHaveTitle(/^example-kitchen\.abrichten\.json .*— example-kitchen — Abrichten$/)
  expect(await page.evaluate(() => window.__projectStore.getState().project.assemblies[0].boards.length)).toBe(4)
  // the load report, as for any file: what loading says about it (a field the app does not know, kept)
  const report = page.getByTestId('load-changes')
  await expect(report).toContainText('werkstattNotiz – unknown field, kept as it is')
  await expect(page.getByTestId('load-changes-format')).toBeVisible()
  await report.getByRole('button', { name: 'Close' }).first().click()
  await expect(report).toHaveCount(0)

  // the entries beside it: shown, without who, when, source and wording
  await page.getByTestId('hud-design').click()
  const panel = page.getByRole('dialog', { name: 'Design entries' })
  await expect(panel.getByTestId('design-file')).toContainText('example-kitchen.abrichten.entwurf.json')
  await expect(panel.getByTestId('design-entry')).toHaveCount(5)
  const e1 = panel.getByTestId('design-entry').and(page.locator('[data-id="E1"]'))
  await expect(e1).toContainText('Seiten aus 18 mm Multiplex')
  await expect(e1.getByTestId('design-reason-why')).toContainText('Die Kanten bleiben sichtbar.')
  await expect(e1.getByTestId('design-wording')).toHaveCount(0)
  await expect(panel).not.toContainText('K. Meier')
  await expect(panel).not.toContainText('Chat vom')
  await expect(panel).not.toContainText('2026-03')
  // an entry a script entered still says so: the door is no provenance
  await expect(panel.getByTestId('design-entry').and(page.locator('[data-id="E2"]')).getByTestId('design-door')).toHaveAttribute('data-door', 'script')
  // an entry that accepts a finding of the checks came through whole (decision 0233): it points at the finding, and
  // read against the findings of this page's own checks it has nothing to check
  const e5 = panel.getByTestId('design-entry').and(page.locator('[data-id="E5"]'))
  await expect(e5).toContainText('Boden und Fachboden bleiben verschieden dick')
  await expect(e5.getByTestId('design-link')).toHaveAttribute('data-kind', 'finding')
  await expect(e5).toHaveAttribute('data-to-check', 'false')
  await expect(e5).toHaveAttribute('data-not-ok', '')

  // the page writes no entries file, and says so in the panel (its own case below): the entries are as published
  await expect(panel.getByTestId('design-read-only')).toHaveText(`Read only: ${NOT_WRITTEN}`)
  expect(await heldEntries(page)).toBe(await publishedEntries())

  // the two files came from the page's own folder, by paths relative to it
  expect(requests.filter((u) => u.includes('/examples/'))).toEqual([
    `${origin}${SITE}/examples/example-kitchen/example-kitchen.abrichten.json`,
    `${origin}${SITE}/examples/example-kitchen/example-kitchen.abrichten.entwurf.json`
  ])
  expect(requests.filter((u) => !u.startsWith(`${origin}${SITE}/`))).toEqual([])
  // no write was tried, so none was refused: nothing went wrong
  expect(errors).toEqual([])
})

test('the example\'s entries are shown and cannot be written, and the page says so before anything is typed', async ({ page, context }) => {
  const { errors } = await open(page, `${SITE}/?example=example-kitchen`)
  await expect.poll(() => projectName(page)).toBe('Musterregal')
  await page.getByTestId('load-changes').getByRole('button', { name: 'Close' }).first().click()

  // the entries panel: read only, in words, with nothing to write with — no new entry, no action on an entry
  await page.getByTestId('hud-design').click()
  const panel = page.getByRole('dialog', { name: 'Design entries' })
  await expect(panel.getByTestId('design-read-only')).toHaveText(`Read only: ${NOT_WRITTEN}`)
  await expect(panel.getByTestId('design-entry')).toHaveCount(5)
  for (const action of ['design-new', 'design-edit', 'design-confirm', 'design-confirm-in-window', 'design-set-status', 'design-relate-open', 'design-link-selection', 'design-link-step', 'design-form']) {
    await expect(panel.getByTestId(action), action).toHaveCount(0)
  }
  // reading stays whole: the entries can still be handed over as the decisions log
  await expect(panel.getByTestId('design-log-export')).toBeEnabled()
  await panel.getByRole('button', { name: 'Close' }).first().click()
  await expect(panel).toHaveCount(0)

  // the list of findings: accepting one would write an entry, so it is not offered, and the button says why before a
  // reason could be typed; "seen", the window's own mark, is no entry and still works
  const list = await openFindings(page)
  // what the example's own entries accept is read: the finding the published entry points at is accepted, and names
  // the entry and its reason
  const accepted = list.locator('[data-testid="finding"][data-finding-key="sameMaterial:size:carcass:bo,fb"]')
  await expect(accepted).toHaveAttribute('data-state', 'accepted')
  // the opened row names the entry and its reason
  await openFinding(accepted)
  await expect(accepted.getByTestId('finding-reason')).toHaveText('E5 · Reason: Der Fachboden ist aus einem Reststück in 19 mm.')
  await expect(accepted.getByTestId('finding-reason')).toHaveAttribute('data-entry', 'E5')
  const row = list.locator('[data-testid="finding"][data-finding-key="statics:fb"]')
  await openFinding(row)
  await expect(row.getByTestId('finding-accept')).toBeDisabled()
  await expect(row.getByTestId('finding-accept')).toHaveAttribute('title', NOT_WRITTEN)
  await expect(list.getByTestId('finding-reason-input')).toHaveCount(0)
  await row.getByTestId('finding-seen').click()
  await expect(row).toHaveAttribute('data-state', 'seen')
  expect(await heldEntries(page)).toBe(await publishedEntries())
  // that mark is kept where the window keeps its own things, and on this page those end with the tab: the page sees
  // its mark, and the origin's storage, seen from a page that is not the app, holds nothing
  expect(await page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('abrichten-findings-seen') ?? '{}').musterregal ?? {}))).toEqual(['statics:fb'])
  const probe = await context.newPage()
  await probe.goto(`${origin}/probe.html`)
  expect(await probe.evaluate(() => Object.keys(localStorage))).toEqual([])
  await probe.close()

  // a file of one's own comes without entries, and is no example: there the page may write, and the first acceptance
  // of a finding makes the entries, in the tab (decision 0356). The button is offered, as in the desktop app
  const file = await readFile(join(dir, 'privat', 'Musterregal', 'Musterregal.abrichten.json'))
  const acceptButton = async () => {
    const shown = page.getByTestId('findings-panel')
    if (!(await shown.isVisible())) await openFindings(page)
    await shown.getByTestId('findings-severity-all').click()
    await unfoldWorkedOut(shown)
    const again = shown.locator('[data-testid="finding"][data-finding-key="statics:fb"]')
    await openFinding(again)
    return again.getByTestId('finding-accept')
  }
  const chooser = page.waitForEvent('filechooser')
  await page.getByTitle(/^Open \(/).click()   // the toolbar's "Open"; every finding has an "Open" of its own
  await (await chooser).setFiles({ name: 'Mein Regal.abrichten.json', mimeType: 'application/json', buffer: file })
  await expect.poll(async () => (await heldFile(page))?.target).toBe('web:file:Mein Regal.abrichten.json')
  // (no load report this time: the field the app does not know was named for this project earlier in the visit)
  await expect(page.getByTestId('hud-design')).toHaveCount(0)
  await expect(await acceptButton()).toBeEnabled()
  // and for a project no file is held for (a new one, the sample): the same project, come in another way. There the
  // page says what the app says, which helps here too: once saved, the project is held
  await page.evaluate((project) => { window.__projectStore.getState().loadProject(project) }, JSON.parse(file.toString('utf8')))
  await expect.poll(() => heldFile(page)).toBeNull()
  const noFile = await acceptButton()
  await expect(noFile).toBeDisabled()
  await expect(noFile).toHaveAttribute('title', 'Save or open the project as a file first: an acceptance is an entry in the entries file, and that lies beside the project file')

  // nothing was tried, so nothing was refused or logged
  expect(errors).toEqual([])
})

test('the link ?example=example-kitchen opens the example at once; the command palette offers it too', async ({ page }) => {
  await open(page, `${SITE}/?example=example-kitchen`)
  await expect.poll(() => projectName(page)).toBe('Musterregal')
  // the example is what was asked for: no welcome over it; the page still says what it is
  await page.getByTestId('load-changes').getByRole('button', { name: 'Close' }).first().click()
  await expect(welcome(page)).toHaveCount(0)
  expect(await page.evaluate(() => window.__uiStore.getState().hasSeenWelcome)).toBe(true)
  await expect(notice(page)).toBeVisible()
  expect((await heldFile(page))?.target).toBe('web:example:example-kitchen')
  await expect(page.getByTestId('hud-design')).toBeVisible()

  // from the palette, over another project: asked first when there is unsaved work, then opened the same way
  await page.evaluate(() => { window.__projectStore.getState().resetProject(); window.__projectStore.getState().setProjectName('Anderes') })
  expect(await heldFile(page)).toBeNull()
  const asked: string[] = []
  page.on('dialog', (d) => { asked.push(d.message()); void d.accept() })
  await page.keyboard.press('Control+k')
  await page.getByPlaceholder(/^Tools, calculators/).fill('example')
  await page.getByText('Open the example', { exact: true }).click()
  await expect.poll(() => projectName(page)).toBe('Musterregal')
  expect(asked).toHaveLength(1)
})

test('a page published without an example offers none, and says so for a link that names one', async ({ page }) => {
  await open(page, `${BARE}/?example=example-kitchen`)
  // the welcome as in the app: the sample is the main action, no example entry
  await expect(welcome(page)).toBeVisible()
  await expect(page.getByTestId('welcome-example')).toHaveCount(0)
  await expect(page.getByTestId('app-toast')).toHaveText('Invalid project file: the example “example-kitchen” is not published on this page')
  expect(await heldFile(page)).toBeNull()
  await welcome(page).getByRole('button', { name: 'Empty project' }).click()
  await expect(notice(page)).toBeVisible()
  await page.keyboard.press('Control+k')
  await page.getByPlaceholder(/^Tools, calculators/).fill('example')
  await expect(page.getByText('Open the example', { exact: true })).toHaveCount(0)
})

test('"Open" reads a file the person chooses inside the browser, and "Save" hands the project over as a download', async ({ page }) => {
  const { requests } = await open(page, `${SITE}/`)
  await welcome(page).getByRole('button', { name: 'Empty project' }).click()
  const file = await readFile(join(dir, 'privat', 'Musterregal', 'Musterregal.abrichten.json'))
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Open', exact: true }).click()
  await (await chooser).setFiles({ name: 'Mein Regal.abrichten.json', mimeType: 'application/json', buffer: file })
  await expect.poll(() => projectName(page)).toBe('Musterregal')
  expect(await heldFile(page)).toEqual({ path: 'Mein Regal.abrichten.json', target: 'web:file:Mein Regal.abrichten.json', hash: createHash('sha256').update(file).digest('hex') })
  await page.getByTestId('load-changes').getByRole('button', { name: 'Close' }).first().click()
  // a project file comes without the entries beside it (a bundle brings them): the design module stays off until
  // the first entry is written
  await expect(page.getByTestId('hud-design')).toHaveCount(0)
  // the file went nowhere: the page asked the network for nothing more
  const before = requests.length
  await page.evaluate(() => window.__projectStore.getState().setProjectName('Mein Regal'))
  await expect(page.getByText('Unsaved changes')).toBeVisible()
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  const saved = await download
  expect(saved.suggestedFilename()).toBe('Mein Regal.abrichten.json')
  expect(JSON.parse(await readFile((await saved.path())!, 'utf8')).name).toBe('Mein Regal')
  await expect(page.getByText('Unsaved changes')).toHaveCount(0)
  expect(requests.length).toBe(before)
})
