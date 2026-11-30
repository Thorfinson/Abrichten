import { test, expect, _electron, type ElectronApplication, type Page } from '@playwright/test'
import electronPath from 'electron'
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { findOnPage } from '../e2e/assistant-fixture'

/*
 * The assistant's key in the real app (spec 11, part 1, acceptance criterion 2; decision 0345): the built main
 * process, preload and window together, with the operating system's own key store (Electron's safeStorage). The
 * window stays hidden. No request leaves the machine: the main process's way out to the network is stood in for
 * before anything of the assistant runs, and the provider of the conversation is the stand-in.
 *  - after a key is saved, no file under the profile folder holds it in plain text;
 *  - nothing the window can call returns more than its last four characters, and the page does not hold it;
 *  - a conversation runs through the main process: the window sends a request and gets the answer as it is written;
 *  - the key is there again after a restart, and gone when it is removed;
 *  - a key found in the place of before spec 11, the window's local storage, is moved once and removed there; what
 *    the app then asks of the provider comes from the main process, with the key in the request's own header.
 *
 * Run: npm run build && npm run test:electron (macOS and Windows).
 */

const ROOT = resolve(__dirname, '../..')
const KEY = 'sk-test-KEY-0123456789-invented-WXYZ'
const OLD = 'sk-or-v1-alt-0123456789-invented-LMNO'

let dir: string
let profile: string

test.beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'abrichten-assistant-key-'))
  profile = join(dir, 'profil')
})
// Electron may still hold its profile for a moment after it closed (Windows)
test.afterAll(async () => { await rm(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 }) })

async function launch(): Promise<{ app: ElectronApplication; page: Page }> {
  const app = await _electron.launch({
    executablePath: electronPath as unknown as string,
    args: ['.', `--user-data-dir=${profile}`, '--lang=de'],
    cwd: ROOT,
    // the window stays hidden and takes no focus (src/main/index.ts): nothing appears on the screen
    env: { ...process.env, ABRICHTEN_HIDDEN_WINDOW: '1' }
  })
  // the main process asks no real host in this test: its way out answers as OpenRouter would, and keeps what was asked
  await app.evaluate(() => {
    const g = globalThis as any
    g.__asked = []
    g.fetch = async (input: any, init: any) => {
      const url = typeof input === 'string' ? input : input.url
      const headers: Record<string, string> = {}
      new Headers(init?.headers ?? {}).forEach((value, name) => { headers[name] = value })
      g.__asked.push({ url, headers, body: typeof init?.body === 'string' ? init.body : null })
      const path = new URL(url).pathname
      const body = path.endsWith('/key') ? { data: { label: 'sk-or-…', limit: null, usage: 0 } }
        : { data: [{ id: 'muster/vision-1', name: 'Muster: Vision 1', context_length: 32000, architecture: { input_modalities: ['text', 'image'] }, pricing: { prompt: '0.000001', completion: '0.000002' }, top_provider: { max_completion_tokens: 4000 }, supported_parameters: ['max_tokens', 'tools'] }] }
      return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } })
    }
  })
  const page = await app.firstWindow()
  await page.waitForFunction(() => (window as any).__projectStore && (window as any).__uiStore && typeof (window as any).__assistantStandIn === 'function')
  // no welcome over the window
  await page.evaluate(() => (window as any).__uiStore.getState().setHasSeenWelcome())
  return { app, page }
}
const asked = (app: ElectronApplication) => app.evaluate(() => (globalThis as any).__asked as { url: string; headers: Record<string, string>; body: string | null }[])

/** Every file under the profile folder that holds the text: as it is, in two-byte characters, or as base64 */
async function filesHolding(text: string): Promise<string[]> {
  const out: string[] = []
  const needles = [Buffer.from(text, 'utf8'), Buffer.from(text, 'utf16le'), Buffer.from(Buffer.from(text).toString('base64'))]
  for (const entry of await readdir(profile, { withFileTypes: true, recursive: true })) {
    if (!entry.isFile()) continue
    const path = join((entry as any).parentPath ?? (entry as any).path, entry.name)
    // a file Chromium holds open exclusively cannot be read; the app never wrote the key there (it is not its file)
    const bytes = await readFile(path).catch(() => null)
    if (bytes && needles.some((n) => bytes.includes(n))) out.push(path)
  }
  return out
}
const settingsOf = (page: Page) => page.getByRole('dialog', { name: 'Einstellungen' })
async function assistantSettings(page: Page) {
  await page.evaluate(() => (window as any).__uiStore.getState().setSettingsOpen(true))
  await settingsOf(page).getByRole('button', { name: 'KI / API' }).click()
  return settingsOf(page).getByTestId('assistant-settings')
}
const call = (page: Page, c: unknown) => page.evaluate((c) => (window as any).electronAPI.assistantCall(c), c)

test('the key is kept by the system\'s key store: no file holds it in plain text, the window gets no more than its last four characters', async () => {
  let { app, page } = await launch()
  try {
    // the stand-in provider, so that the conversation asks no one; its key is kept like any provider's
    await page.evaluate(() => (window as any).__assistantStandIn([{ text: 'Verstanden: ein Musterregal.', toolCalls: [{ name: 'count_parts', input: {} }] }, { text: 'Vier Teile.' }]))
    const section = await assistantSettings(page)
    const key = section.getByTestId('assistant-key')
    await expect(key).toHaveAttribute('data-set', 'no')
    await key.getByTestId('assistant-key-field').fill(KEY)
    await key.getByTestId('assistant-key-save').click()
    await expect(key).toHaveAttribute('data-set', 'yes')
    await expect(key.getByTestId('assistant-key-field')).toHaveValue('')
    // kept through the operating system's key store, and said so
    await expect(key.getByTestId('assistant-key-state')).toHaveText(/^Ein Schlüssel ist gesetzt \(er endet auf WXYZ\)\. Er liegt im Schlüsselspeicher dieses Rechners, nie als Klartext, und das Fenster hält ihn nie\./)
    // the desktop app has the endpoint of one's own, which a browser has not
    await expect(section.getByRole('group', { name: 'Anbieter' }).getByRole('button')).toHaveText(['Anthropic', 'OpenRouter', 'Google', 'OpenAI', 'Eigener Endpunkt (OpenAI-kompatibel)', 'Stand-in'])
    await expect(section.getByTestId('assistant-desktop-only')).toHaveCount(0)

    // no file under the profile folder holds the key in plain text; the app's own file holds what the key store made of it
    expect(await filesHolding(KEY)).toEqual([])
    const kept = JSON.parse(await readFile(join(profile, 'assistant.json'), 'utf8'))
    expect(Object.keys(kept.keys)).toEqual(['stand-in'])
    expect(kept.keys['stand-in']).toMatch(/^[A-Za-z0-9+/=]{20,}$/)

    // nothing the window can call returns more than its last four characters
    const replies = [
      await call(page, { op: 'key-state', provider: 'stand-in' }),
      await call(page, { op: 'models', provider: 'stand-in' }),
      await call(page, { op: 'endpoint' }),
      await call(page, { op: 'stand-in-log' }),
      await call(page, { op: 'get-key', provider: 'stand-in' }),
      await call(page, { op: 'key', provider: 'stand-in' }),
      await call(page, { op: 'key-state', provider: 'everyone' }),
      await call(page, null),
      await page.evaluate(() => (window as any).electronAPI.restoreFile()),
      await page.evaluate(() => (window as any).electronAPI.checkFile()),
      await page.evaluate(() => Object.keys((window as any).electronAPI))
    ]
    expect(replies[0]).toEqual({ ok: true, value: { set: true, lastFour: 'WXYZ', kept: 'key-store' } })
    expect(JSON.stringify(replies)).not.toContain(KEY)
    expect(JSON.stringify(replies)).not.toContain(KEY.slice(-8))
    // the bridge's part for the assistant is the call and its events
    expect((replies.at(-1) as string[]).filter((name) => /assistant/i.test(name))).toEqual(['assistantCall', 'onAssistantEvent'])

    // a conversation through the main process: the window sends the request and gets the answer as it is written
    await page.evaluate(() => { (window as any).__uiStore.getState().setSettingsOpen(false); (window as any).__uiStore.getState().setShowChatPanel(true) })
    const chat = page.getByRole('dialog', { name: 'KI-Assistent' })
    await chat.getByRole('textbox').fill('Was ist das?')
    await chat.getByRole('textbox').press('Enter')
    await expect(chat.getByTestId('chat-answer')).toHaveCount(2)
    await expect(chat.getByTestId('chat-answer').nth(1).getByTestId('chat-text')).toHaveText('Vier Teile.')
    await expect(chat.getByTestId('chat-answer').nth(0).getByTestId('chat-usage')).toHaveAttribute('data-in', '1000')
    // the page does not hold the key: its stores, its global names, its elements
    expect(await findOnPage(page, KEY)).toEqual([])
    expect(await filesHolding(KEY)).toEqual([])
    // and the window itself asked no host: there the main process asks, and the stand-in asks no one
    expect(await asked(app)).toEqual([])
    await app.close()

    // after a restart the key is there again, from the key store; removed, it is gone from the file too
    ;({ app, page } = await launch())
    expect(await call(page, { op: 'key-state', provider: 'stand-in' })).toEqual({ ok: true, value: { set: true, lastFour: 'WXYZ', kept: 'key-store' } })
    const again = (await assistantSettings(page)).getByTestId('assistant-key')
    await expect(again).toHaveAttribute('data-set', 'yes')
    await expect(again.getByTestId('assistant-key-field')).toHaveValue('')
    expect(await findOnPage(page, KEY)).toEqual([])
    await again.getByTestId('assistant-key-remove').click()
    await expect(again).toHaveAttribute('data-set', 'no')
    expect(JSON.parse(await readFile(join(profile, 'assistant.json'), 'utf8')).keys).toEqual({})
  } finally {
    await app.close().catch(() => undefined)
  }
})

test('a key found in the window\'s local storage is moved to the key store once and removed there', async () => {
  // a build before spec 11 kept the key in plain text in the window's local storage, with the model beside it
  let { app, page } = await launch()
  try {
    await page.evaluate((old) => localStorage.setItem('abrichten-settings', JSON.stringify({ apiKey: old, modelId: 'muster/vision-1', csvDelimiter: ',' })), OLD)
    await app.close()

    // the next start moves it: the place of before no longer holds it, the settings that were with it stay
    ;({ app, page } = await launch())
    await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('abrichten-settings') ?? '{}').apiKey ?? null)).toBeNull()
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('abrichten-settings') ?? '{}'))).toEqual({ csvDelimiter: ',', assistant: { provider: 'openrouter', models: { openrouter: 'muster/vision-1' }, spendLimitUsd: 5, tokenLimits: {} } })
    await expect.poll(() => call(page, { op: 'key-state', provider: 'openrouter' })).toEqual({ ok: true, value: { set: true, lastFour: 'LMNO', kept: 'key-store' } })
    expect(await findOnPage(page, OLD)).toEqual([])
    // the key store has it; what the profile folder holds of it in plain text is what Chromium kept of the storage
    // of before in its own files, which the app does not write (a database keeps removed values until it compacts)
    const kept = JSON.parse(await readFile(join(profile, 'assistant.json'), 'utf8'))
    expect(Object.keys(kept.keys)).toContain('openrouter')
    expect(JSON.stringify(kept)).not.toContain(OLD)
    expect((await filesHolding(OLD)).filter((f) => !/Local Storage/.test(f))).toEqual([])

    // the settings show the provider it belonged to, the key set, and the model as it was chosen; the list of models
    // is asked by the main process, with the key in the request's own header and nowhere else
    const section = await assistantSettings(page)
    await expect(section.getByTestId('assistant-provider-openrouter')).toHaveAttribute('aria-pressed', 'true')
    await expect(section.getByTestId('assistant-key-state')).toContainText('LMNO')
    await expect(section.getByTestId('assistant-model')).toHaveValue('muster/vision-1')
    const requests = await asked(app)
    expect(requests.map((r) => new URL(r.url).pathname)).toEqual(['/api/v1/key', '/api/v1/models'])
    for (const r of requests) {
      expect(new URL(r.url).origin).toBe('https://openrouter.ai')
      expect(r.headers.authorization).toBe(`Bearer ${OLD}`)
      expect(r.url + (r.body ?? '')).not.toContain(OLD)
    }
    expect(await findOnPage(page, OLD)).toEqual([])
    await app.close()

    // once: at the next start there is nothing to move, and the key is still set
    ;({ app, page } = await launch())
    expect(await call(page, { op: 'key-state', provider: 'openrouter' })).toEqual({ ok: true, value: { set: true, lastFour: 'LMNO', kept: 'key-store' } })
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('abrichten-settings') ?? '{}').apiKey ?? null)).toBeNull()
  } finally {
    await app.close().catch(() => undefined)
  }
})
