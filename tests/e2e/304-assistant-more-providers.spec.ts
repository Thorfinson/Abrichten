import { test, expect, type Page } from '@playwright/test'
import { bootWithSample } from './helpers'
import { chatAnswers, findOnPage, noProviders, openChat, say, type ProviderRequest } from './assistant-fixture'

/**
 * Google and OpenAI behind the seam, in the window (spec 11, part 1; decisions 0367 and 0368). These tests run the
 * built window in a browser, as the web page runs it: the key goes to a worker of the page, and the real module of
 * each provider asks that provider's host from there.
 *  - before a key is entered the settings name the start model by the name the owner gave, and where a key and a
 *    spending limit are set at that provider; no one is asked;
 *  - with a key the list is read, and the start model is the listed one the name finds;
 *  - what the list does not say of a model is said as not known, never as "can"; research is not offered; the price
 *    is not known, so the first request waits for a limit in tokens;
 *  - a list that does not name the start model says so in words, and the person chooses;
 *  - a key the host does not take is said as a refused key;
 *  - the key is in the request's own header and nowhere else, and nowhere the page could find it.
 * No request leaves the machine: the providers' hosts are answered for inside the browser, with answers written from
 * the providers' documentation (tests/unit/assistant-wire.mjs). Neither module has been tried with a real key.
 */

const settingsOf = (page: Page) => page.getByRole('dialog', { name: /Einstellungen|Settings/ })
async function assistantSettings(page: Page) {
  await page.evaluate(() => window.__uiStore.getState().setSettingsOpen(true))
  await settingsOf(page).getByRole('button', { name: /KI \/ API|AI \/ API/ }).click()
  return settingsOf(page).getByTestId('assistant-settings')
}
const closeSettings = (page: Page) => page.evaluate(() => window.__uiStore.getState().setSettingsOpen(false))
const posted = (asked: ProviderRequest[]) => asked.filter((r) => r.method === 'POST')

/** The five sentences under a model of which the provider's list says nothing */
const NOT_SAID = [
  /Ob dieses Modell Werkzeuge aufrufen kann, weiß die App nicht: Die Liste der Modelle sagt es nicht\.|Whether this model can call tools is not known to the app: the list of models does not say\./,
  /^Dieses Modell kann nicht im Web suchen\. Recherche ist mit ihm nicht verfügbar\.$|^This model cannot search the web\. Research is not available with it\.$/,
  /Ob dieses Modell Bilder liest, ist nicht bekannt|Whether this model reads images is not known/,
  /Ob dieses Modell ein PDF liest, ist nicht bekannt|Whether this model reads a PDF is not known/,
  /Den Preis dieses Modells kennt die App nicht|The price of this model is not known to the app/
]

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => { localStorage.removeItem('abrichten-chat-history'); localStorage.removeItem('abrichten-settings') })
})

test('OpenAI: the start model is found in its list by name, what the list does not say is not known, and a conversation waits for a limit in tokens', async ({ page }) => {
  const KEY = 'sk-test-openai-0123456789-invented-EFGH'
  // the list as OpenAI documents it: an id, when it was made, who owns it; the dated id and the "muster" one are invented
  const list = { object: 'list', data: [
    { id: 'muster-embedding-1', object: 'model', created: 1760000000, owned_by: 'system', shutdown_date: null },
    { id: 'gpt-6.2-sol-2026-10-06', object: 'model', created: 1791244800, owned_by: 'system', shutdown_date: null },
    { id: 'gpt-6.2-sol', object: 'model', created: 1791244800, owned_by: 'system', shutdown_date: null },
    { id: 'gpt-5.6-sol', object: 'model', created: 1780000000, owned_by: 'system', shutdown_date: '2027-06-30' }
  ] }
  const asked = await noProviders(page, await chatAnswers('api.openai.com', list, [{ text: 'Ein Hängeschrank mit sechs Teilen.', usage: { inputTokens: 2100, outputTokens: 40 } }]))
  await bootWithSample(page)
  const section = await assistantSettings(page)
  await section.getByTestId('assistant-provider-openai').click()
  const key = section.getByTestId('assistant-key')
  await expect(key).toHaveAttribute('data-provider', 'openai')

  // before a key: the start model by the name the owner gave, and where a key and a limit are set at OpenAI
  await expect(section.getByTestId('assistant-model-start')).toHaveText(/^Beginnt mit Sol 6\.2: Das Modell wird in der Liste des Anbieters gesucht, sobald ein Schlüssel gesetzt ist\.$|^Starts with Sol 6\.2: the model is looked up in the provider’s list once a key is set\.$/)
  await expect(section.getByRole('link', { name: /Schlüssel bei OpenAI anlegen|Make a key at OpenAI/ })).toHaveAttribute('href', 'https://platform.openai.com/account/api-keys')
  await expect(key.getByRole('link', { name: /Limit bei OpenAI setzen|Set a limit at OpenAI/ })).toHaveAttribute('href', 'https://platform.openai.com/settings/organization/limits')
  await expect(section.getByTestId('assistant-models-load')).toBeDisabled()
  expect(asked).toEqual([])

  // the key is entered: the list is read with it, and the start model is the one the name finds, not its dated variant
  await key.getByTestId('assistant-key-field').fill(KEY)
  await key.getByTestId('assistant-key-save').click()
  await expect(key).toHaveAttribute('data-set', 'yes')
  await expect(key.getByTestId('assistant-key-field')).toHaveValue('')
  await expect(section.getByTestId('assistant-model')).toHaveValue('gpt-6.2-sol')
  await expect(section.getByTestId('assistant-model').locator('option')).toHaveText(['gpt-5.6-sol', 'gpt-6.2-sol', 'gpt-6.2-sol-2026-10-06', 'muster-embedding-1'])
  await expect(section.getByTestId('assistant-model-start-missing')).toHaveCount(0)
  // what the list does not say is said as not known, never as "can"; research is not offered; the price is not known
  await expect(section.getByTestId('assistant-model-note')).toHaveText(NOT_SAID)
  await expect(section.getByTestId('assistant-model-refused')).toHaveCount(0)
  await expect(section.getByTestId('assistant-model-price')).toHaveText(/^Preis nicht bekannt\.$|^Price not known\.$/)
  await expect(section.getByTestId('assistant-token-limit')).toBeVisible()
  expect(asked.map((r) => `${r.method} ${r.url}`)).toEqual(['GET https://api.openai.com/v1/models'])

  // a conversation: nothing is sent until a limit in tokens is set, because a limit in money cannot be held
  await closeSettings(page)
  const chat = await openChat(page)
  await say(page, 'Was ist das für ein Schrank?')
  const limit = chat.getByTestId('chat-token-limit')
  await expect(limit).toContainText(/Preis von gpt-6\.2-sol ist nicht bekannt.*Limit in Token|price of gpt-6\.2-sol is not known.*limit in tokens/)
  expect(posted(asked)).toEqual([])
  await limit.getByRole('textbox').fill('50000')
  await limit.getByRole('button', { name: /Limit setzen und senden|Set limit and send/ }).click()
  const answer = chat.getByTestId('chat-answer')
  await expect(answer.getByTestId('chat-text')).toHaveText('Ein Hängeschrank mit sechs Teilen.')
  await expect(answer.getByTestId('chat-usage')).toHaveText(/2[.,]100 .* 40 .*(Preis nicht bekannt|price not known)/)
  await expect(answer.getByTestId('chat-usage')).toHaveAttribute('data-cost', '')

  // what went to OpenAI's host: from the worker, with the key in the request's own header and nowhere else
  expect(asked.map((r) => `${r.method} ${r.url}`)).toEqual(['GET https://api.openai.com/v1/models', 'POST https://api.openai.com/v1/chat/completions'])
  for (const request of asked) {
    expect(request.headers.authorization).toBe(`Bearer ${KEY}`)
    const { authorization: _key, ...others } = request.headers
    expect(JSON.stringify([others, request.url, request.body])).not.toContain(KEY)
  }
  const sent = JSON.parse(asked[1].body!)
  expect(sent.model).toBe('gpt-6.2-sol')
  expect(sent.stream).toBe(true)
  expect(sent.stream_options).toEqual({ include_usage: true })
  // the app names no limit of its own for the answer's length, under either name
  expect('max_tokens' in sent || 'max_completion_tokens' in sent).toBe(false)
  expect(sent.messages.at(-1)).toEqual({ role: 'user', content: 'Was ist das für ein Schrank?' })
  expect(await findOnPage(page, KEY)).toEqual([])
  expect(await findOnPage(page, KEY.slice(0, 12))).toEqual([])
})

test('Google: a key the host does not take is said as refused; a list that does not name the start model says so, and the person chooses', async ({ page }) => {
  const KEY = 'test-google-0123456789-invented-IJKL'
  const BASE = 'https://generativelanguage.googleapis.com/v1beta/openai'
  // a list that does not name "Gemini Neon", and says nothing of what its models can do
  const list = { object: 'list', data: [{ id: 'models/muster-flash-1', object: 'model', owned_by: 'google' }, { id: 'models/gemini-4-hydrogen', object: 'model', owned_by: 'google' }] }
  // what Google's host answers a key it does not take: a bad request, for an answer as a list of one
  let taken = false
  const invalid = { error: { code: 400, message: 'Please pass a valid API key', status: 'INVALID_ARGUMENT' } }
  const refuses = (request: ProviderRequest) => (taken ? null : { status: 400, body: new URL(request.url).pathname.endsWith('/models') ? invalid : [invalid] })
  const asked = await noProviders(page, await chatAnswers('generativelanguage.googleapis.com', list, [{ text: 'Sechs Teile.', usage: { inputTokens: 1800, outputTokens: 20 } }], refuses))
  await bootWithSample(page)
  const section = await assistantSettings(page)
  await section.getByTestId('assistant-provider-google').click()
  const key = section.getByTestId('assistant-key')
  await expect(key).toHaveAttribute('data-provider', 'google')
  await expect(section.getByTestId('assistant-model-start')).toHaveText(/^Beginnt mit Gemini Neon: |^Starts with Gemini Neon: /)
  await expect(section.getByRole('link', { name: /Schlüssel bei Google anlegen|Make a key at Google/ })).toHaveAttribute('href', 'https://aistudio.google.com/api-keys')
  await expect(key.getByRole('link', { name: /Limit bei Google setzen|Set a limit at Google/ })).toHaveAttribute('href', 'https://aistudio.google.com/spend')
  expect(asked).toEqual([])

  // a key the host does not take: said as that, with the host's own words, and never as "the request was refused"
  await key.getByTestId('assistant-key-field').fill(KEY)
  await key.getByTestId('assistant-key-save').click()
  await expect(key).toHaveAttribute('data-set', 'yes')
  await expect(section.getByTestId('assistant-models-error')).toHaveText(/^Google nimmt diesen Schlüssel nicht an\. Prüfe ihn in den Einstellungen\. 400 Please pass a valid API key$|^Google does not take this key\. Check it in the settings\. 400 Please pass a valid API key$/)
  await expect(section.getByTestId('assistant-model')).toHaveCount(0)

  // the key is taken: the list is read again. It does not name the start model, and says of no model that it can
  // call tools, so none stands in: said in words, and the person chooses
  taken = true
  await section.getByTestId('assistant-models-load').click()
  await expect(section.getByTestId('assistant-models-error')).toHaveCount(0)
  await expect(section.getByTestId('assistant-model-start-missing')).toHaveText(/^Das Startmodell Gemini Neon steht nicht in der Liste von Google, deshalb ist noch kein Modell gewählt\. Wähle eines aus der Liste\.$|^The start model Gemini Neon was not found in the list of Google, so no model is chosen yet\. Choose one from the list\.$/)
  await expect(section.getByTestId('assistant-model')).toHaveValue('')
  // an id is listed as a request names it: without "models/" before it
  await expect(section.getByTestId('assistant-model').locator('option')).toHaveText([/– (Modell wählen|choose a model) –/, 'gemini-4-hydrogen', 'muster-flash-1'])
  await expect(section.getByTestId('assistant-model-note')).toHaveCount(0)

  // without a model nothing is sent: the assistant says to choose one
  await closeSettings(page)
  const chat = await openChat(page)
  await say(page, 'Wie viele Teile?')
  await expect(chat.getByTestId('chat-alert')).toContainText(/Wähle in den Einstellungen ein Modell aus der Liste|Choose a model from the list in the settings/)
  expect(posted(asked)).toEqual([])

  // the person chooses: the sentence goes, the model is said as it is, and the conversation runs under a limit in tokens
  await assistantSettings(page)
  await section.getByTestId('assistant-model').selectOption('gemini-4-hydrogen')
  await expect(section.getByTestId('assistant-model-start-missing')).toHaveCount(0)
  await expect(section.getByTestId('assistant-model-note')).toHaveText(NOT_SAID)
  await closeSettings(page)
  await openChat(page)
  await say(page, 'Wie viele Teile?')
  const limit = chat.getByTestId('chat-token-limit')
  await expect(limit).toContainText(/Preis von gemini-4-hydrogen ist nicht bekannt|price of gemini-4-hydrogen is not known/)
  await limit.getByRole('button', { name: /Limit setzen und senden|Set limit and send/ }).click()
  await expect(chat.getByTestId('chat-answer').getByTestId('chat-text')).toHaveText('Sechs Teile.')
  await expect(chat.getByTestId('chat-answer').getByTestId('chat-usage')).toHaveText(/1[.,]800 .* 20 .*(Preis nicht bekannt|price not known)/)

  // what went to Google's host: the key as the request's credential, in its own header, never in the address
  expect(asked.map((r) => `${r.method} ${r.url}`)).toEqual([`GET ${BASE}/models`, `GET ${BASE}/models`, `POST ${BASE}/chat/completions`])
  for (const request of asked) {
    expect(request.headers.authorization).toBe(`Bearer ${KEY}`)
    expect(new URL(request.url).search).toBe('')
    const { authorization: _key, ...others } = request.headers
    expect(JSON.stringify([others, request.url, request.body])).not.toContain(KEY)
  }
  const sent = JSON.parse(asked[2].body!)
  expect(sent.model).toBe('gemini-4-hydrogen')
  expect(sent.stream).toBe(true)
  expect('max_tokens' in sent).toBe(false)
  expect(await findOnPage(page, KEY)).toEqual([])
})
