import { test, expect, type Page } from '@playwright/test'
import { bootWithSample } from './helpers'
import { findOnPage, noProviders, openChat, reloaded, say, standIn, standInLog, PROVIDER_HOSTS } from './assistant-fixture'

/**
 * The key cannot be taken from where it is held (spec 11, part 1, acceptance criteria 2 and 15; decision 0345). In a
 * browser the key goes from its field straight to a worker of the page, which asks the provider; the page's own code
 * keeps no copy. These tests run the built window in a browser, as the web page runs it (the page itself:
 * 180-web-page.spec.ts; the desktop app's main process: tests/integration/assistant-key.spec.ts).
 *  - the key is entered and the field is emptied; all the page shows is that a key is set and its last four characters;
 *  - after it is entered, a search of the page's stores, its global names and its elements does not find it, also
 *    after a conversation with tools, a source and a failure;
 *  - a reload asks for it again;
 *  - a key found in the place of before spec 11, the window's local storage, is moved once and removed there, and
 *    the settings that were with it stay: the model, the delimiter;
 *  - before a key is entered nothing is asked of a provider.
 * No request leaves the machine: the providers' hosts are answered for inside the browser.
 */

const KEY = 'sk-test-KEY-0123456789-invented-QRST'
const settingsOf = (page: Page) => page.getByRole('dialog', { name: /Einstellungen|Settings/ })
async function assistantSettings(page: Page) {
  await page.evaluate(() => window.__uiStore.getState().setSettingsOpen(true))
  await settingsOf(page).getByRole('button', { name: /KI \/ API|AI \/ API/ }).click()
  return settingsOf(page).getByTestId('assistant-settings')
}

test('the key goes from its field to the worker: the page keeps no copy, and a reload asks for it again', async ({ page }) => {
  const logged: string[] = []
  page.on('console', (m) => logged.push(m.text()))
  await page.addInitScript(() => { localStorage.removeItem('abrichten-chat-history'); localStorage.removeItem('abrichten-settings') })
  const asked = await noProviders(page)
  await bootWithSample(page)
  // the stand-in provider, with a conversation that has a tool call, a source and a failure in it
  await standIn(page, [
    { text: 'Ich sehe nach.', toolCalls: [{ name: 'count_parts', input: { assembly: 'Wandschrank' } }], sources: [{ url: 'https://example.org/regal', title: 'Regale bauen', passage: 'Ein Regal hat Seiten.' }] },
    { text: 'Sechs Teile.' },
    { error: { kind: 'key-refused', message: 'the provider does not take this key', status: 401 } }
  ])
  const section = await assistantSettings(page)
  const key = section.getByTestId('assistant-key')
  await expect(key).toHaveAttribute('data-set', 'no')
  const field = key.getByTestId('assistant-key-field')
  await expect(field).toHaveAttribute('type', 'password')
  await expect(field).toHaveAttribute('autocomplete', 'current-password')

  // what the app cannot prevent, and what protects against it: two lines, and where each provider sets a limit
  const advice = key.getByTestId('assistant-key-advice')
  await expect(advice.locator('p')).toHaveCount(2)
  await expect(advice.locator('p').nth(0)).toHaveText(/Browser-Erweiterung, die Seiten liest, oder ein Rechner, der nicht deiner ist|browser extension that reads pages, or a computer that is not your own/)
  await expect(advice.locator('p').nth(1)).toContainText(/ein Schlüssel nur für diese App, mit einem Ausgabenlimit beim Anbieter|a key made for this app alone, with a spending limit set at the provider/)
  expect(await advice.locator('a').evaluateAll((all) => all.map((a) => [a.textContent, a.getAttribute('href'), a.getAttribute('rel'), a.getAttribute('referrerpolicy')]))).toEqual([
    [expect.stringMatching(/Anthropic/), 'https://platform.claude.com/settings/limits', 'noopener noreferrer', 'no-referrer'],
    [expect.stringMatching(/OpenRouter/), 'https://openrouter.ai/settings/keys', 'noopener noreferrer', 'no-referrer'],
    [expect.stringMatching(/Google/), 'https://aistudio.google.com/spend', 'noopener noreferrer', 'no-referrer'],
    [expect.stringMatching(/OpenAI/), 'https://platform.openai.com/settings/organization/limits', 'noopener noreferrer', 'no-referrer']
  ])

  // the search sees what it claims to: a text typed into a field of the page is found, in the field and behind it
  await page.evaluate(() => window.__uiStore.getState().setSettingsOpen(false))
  const chat = await openChat(page)
  await chat.getByRole('textbox').fill('Suchprobe-7f3a')
  expect((await findOnPage(page, 'Suchprobe-7f3a')).length).toBeGreaterThan(1)
  await chat.getByRole('textbox').fill('')
  await page.evaluate(() => window.__uiStore.getState().setShowChatPanel(false))

  // the key is entered: the field is emptied, and the page shows that a key is set and its last four characters
  await assistantSettings(page)
  await field.fill(KEY)
  await key.getByTestId('assistant-key-save').click()
  await expect(key).toHaveAttribute('data-set', 'yes')
  await expect(field).toHaveValue('')
  await expect(key.getByTestId('assistant-key-state')).toHaveText(/endet auf QRST\)\. Er gilt nur für diesen Tab und wird nirgends aufbewahrt|ends with QRST\)\. It is held for this tab only and kept nowhere/)
  expect(await findOnPage(page, KEY)).toEqual([])

  // a conversation with a tool call, a source and a failure: still nowhere on the page
  await page.evaluate(() => window.__uiStore.getState().setSettingsOpen(false))
  await openChat(page)
  await say(page, 'Wie viele Teile?')
  await expect(chat.getByTestId('chat-answer')).toHaveCount(2)
  await say(page, 'Und jetzt?')
  await expect(chat.getByTestId('chat-alert')).toContainText('the provider does not take this key')
  expect(await findOnPage(page, KEY)).toEqual([])
  expect(JSON.stringify(await standInLog(page))).not.toContain(KEY)
  expect(await page.evaluate(() => [document.cookie, location.href, JSON.stringify(localStorage), JSON.stringify(sessionStorage)].join(' '))).not.toContain(KEY)
  expect(logged.join('\n')).not.toContain(KEY)
  // no part of it beyond its last four characters either
  expect(await findOnPage(page, KEY.slice(0, 12))).toEqual([])
  expect(await findOnPage(page, KEY.slice(-8))).toEqual([])

  // a text that is no key is refused in words, and nothing is kept of it
  await assistantSettings(page)
  await field.fill('zu kurz')
  await key.getByTestId('assistant-key-save').click()
  await expect(key.getByTestId('assistant-key-error')).toHaveText(/mindestens 8 Zeichen und keine Leerzeichen|at least 8 characters and no spaces/)
  await expect(field).toHaveValue('')
  await expect(key).toHaveAttribute('data-set', 'yes')

  // a reload asks for it again: the key lived in the tab's worker and nowhere else
  await reloaded(page)
  await standIn(page, [])
  const again = (await assistantSettings(page)).getByTestId('assistant-key')
  await expect(again).toHaveAttribute('data-set', 'no')
  await expect(again.getByTestId('assistant-key-state')).not.toContainText('QRST')
  // taken back by hand works too
  await again.getByTestId('assistant-key-field').fill(KEY)
  await again.getByTestId('assistant-key-save').click()
  await expect(again).toHaveAttribute('data-set', 'yes')
  await again.getByTestId('assistant-key-remove').click()
  await expect(again).toHaveAttribute('data-set', 'no')
  // through all of it no provider's host was asked: the stand-in asks no one
  expect(asked).toEqual([])
})

test('a key in the place of before spec 11 is moved once and removed there; the model and the delimiter stay', async ({ page }) => {
  const OLD = 'sk-or-v1-alt-0123456789-invented-LMNO'
  await page.addInitScript((old) => {
    // settings as a build before spec 11 kept them, once: a reload must find what the app made of them
    if (sessionStorage.getItem('abrichten-test-started')) return
    sessionStorage.setItem('abrichten-test-started', '1')
    localStorage.removeItem('abrichten-chat-history')
    localStorage.setItem('abrichten-settings', JSON.stringify({ theme: 'dark', apiKey: old, modelId: 'muster/vision-1', csvDelimiter: ',' }))
  }, OLD)
  // OpenRouter's host, answered for in the browser: the key is fine, the list has the old model
  const asked = await noProviders(page, (request) => {
    const path = new URL(request.url).pathname
    if (path.endsWith('/key')) return { status: 200, body: JSON.stringify({ data: { label: 'sk-or-…', limit: null, usage: 0 } }) }
    if (path.endsWith('/models')) return { status: 200, body: JSON.stringify({ data: [
      { id: 'muster/vision-1', name: 'Muster: Vision 1', context_length: 32000, architecture: { input_modalities: ['text', 'image'] }, pricing: { prompt: '0.000001', completion: '0.000002' }, top_provider: { max_completion_tokens: 4000 }, supported_parameters: ['max_tokens', 'tools'] },
      { id: 'anthropic/claude-opus-5.5', name: 'Anthropic: Claude Opus 5.5', context_length: 1000000, architecture: { input_modalities: ['text', 'image', 'file'] }, pricing: { prompt: '0.000004', completion: '0.00002', web_search: '0.01', input_cache_read: '0.0000002' }, top_provider: { max_completion_tokens: 128000 }, supported_parameters: ['max_tokens', 'tools'] }
    ] }) }
    return null
  })
  await bootWithSample(page)
  // moved at the window's start: the place of before no longer holds it, and nothing else of the page does
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('abrichten-settings') ?? '{}').apiKey)).toBeUndefined()
  const kept = await page.evaluate(() => JSON.parse(localStorage.getItem('abrichten-settings') ?? '{}'))
  expect(kept).toEqual({ csvDelimiter: ',', assistant: { provider: 'openrouter', models: { openrouter: 'muster/vision-1' }, spendLimitUsd: 5, tokenLimits: {} } })
  expect(await findOnPage(page, OLD)).toEqual([])

  // the settings: the provider it belonged to, the key set, the model as it was chosen, with its price from the list
  const section = await assistantSettings(page)
  await expect(section.getByTestId('assistant-provider-openrouter')).toHaveAttribute('aria-pressed', 'true')
  await expect(section.getByTestId('assistant-key')).toHaveAttribute('data-set', 'yes')
  await expect(section.getByTestId('assistant-key-state')).toContainText('LMNO')
  await expect(section.getByTestId('assistant-key-field')).toHaveValue('')
  await expect(section.getByTestId('assistant-model')).toHaveValue('muster/vision-1')
  await expect(section.getByTestId('assistant-model-price')).toHaveText(/1,00\s\$ je Million Token hinein, 2,00\s\$ heraus|\$1\.00 per million tokens in, \$2\.00 out/)
  // the start model through OpenRouter is found in its list by name
  await expect(section.getByTestId('assistant-model').locator('option')).toHaveText(['Anthropic: Claude Opus 5.5', 'Muster: Vision 1'])
  // what the page asked of OpenRouter came from the worker, with the key in the request's own header and nowhere else
  expect(asked.map((r) => new URL(r.url).pathname)).toEqual(['/api/v1/key', '/api/v1/models'])
  for (const request of asked) {
    expect(request.headers.authorization).toBe(`Bearer ${OLD}`)
    expect(request.url).not.toContain(OLD)
    expect(request.body ?? '').not.toContain(OLD)
  }
  // the delimiter is where it was
  await settingsOf(page).getByRole('button', { name: /^Export$/ }).click()
  await expect(settingsOf(page).getByRole('button', { name: /Komma ,|Comma ,/ })).toHaveAttribute('aria-pressed', 'true')

  // once: after a reload there is no key to move, and in a browser the key is asked for again
  await reloaded(page)
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('abrichten-settings') ?? '{}'))).toEqual(kept)
  const again = await assistantSettings(page)
  await expect(again.getByTestId('assistant-key')).toHaveAttribute('data-set', 'no')
  await expect(again.getByTestId('assistant-provider-openrouter')).toHaveAttribute('aria-pressed', 'true')
  expect(asked).toHaveLength(2)
})

test('before a key is entered nothing is asked of a provider, whatever is opened', async ({ page }) => {
  await page.addInitScript(() => { localStorage.removeItem('abrichten-chat-history'); localStorage.removeItem('abrichten-settings') })
  const asked = await noProviders(page)
  const seen: string[] = []
  page.on('request', (r) => { if (PROVIDER_HOSTS.test(r.url())) seen.push(r.url()) })
  await bootWithSample(page)
  // the assistant's panel, without a key: it says so and leads to the settings
  const chat = await openChat(page)
  await expect(chat.getByTestId('chat-no-key')).toContainText(/Kein Schlüssel gesetzt\.|No key is set\./)
  await expect(chat.getByTestId('chat-no-key')).toContainText(/eigenen Schlüssel für Anthropic|key of your own for Anthropic/)
  await expect(chat.getByRole('textbox')).toHaveCount(0)
  await chat.getByRole('button', { name: /Einstellungen öffnen|Open Settings/ }).click()
  // the settings: each provider, its start model as far as the app knows it itself, no list yet
  await settingsOf(page).getByRole('button', { name: /KI \/ API|AI \/ API/ }).click()
  const section = settingsOf(page).getByTestId('assistant-settings')
  // (a browser holds the key in a worker that asks the providers' own hosts only: an endpoint of one's own is the
  // desktop app's, and the settings say so)
  await expect(section.getByRole('group', { name: /Anbieter|Provider/ }).getByRole('button')).toHaveText(['Anthropic', 'OpenRouter', 'Google', 'OpenAI'])
  await expect(section.getByTestId('assistant-desktop-only')).toHaveText(/Einen eigenen OpenAI-kompatiblen Endpunkt gibt es nur in der Desktop-App\.|An own OpenAI-compatible endpoint is offered in the desktop app only\./)
  await expect(section.getByTestId('assistant-provider-anthropic')).toHaveAttribute('aria-pressed', 'true')
  await expect(section.getByTestId('assistant-model-start')).toContainText('Claude Opus 5.5')
  await expect(section.getByTestId('assistant-model-price')).toHaveText(/4,00\s\$ je Million Token hinein, 20,00\s\$ heraus.*gelesen am 2026-11-30|\$4\.00 per million tokens in, \$20\.00 out.*read on 2026-11-30/)
  await expect(section.getByTestId('assistant-models-load')).toBeDisabled()
  await section.getByTestId('assistant-provider-openrouter').click()
  await expect(section.getByTestId('assistant-model-start')).toHaveText(/sobald ein Schlüssel gesetzt ist|once a key is set/)
  // Google and OpenAI: chosen, looked at, and still no one is asked
  for (const provider of ['google', 'openai']) {
    await section.getByTestId(`assistant-provider-${provider}`).click()
    await expect(section.getByTestId('assistant-key')).toHaveAttribute('data-provider', provider)
    await expect(section.getByTestId('assistant-model-start')).toHaveText(/sobald ein Schlüssel gesetzt ist|once a key is set/)
    await expect(section.getByTestId('assistant-models-load')).toBeDisabled()
  }
  await section.getByTestId('assistant-provider-anthropic').click()
  await page.waitForTimeout(300)
  expect(asked).toEqual([])
  expect(seen).toEqual([])
})
