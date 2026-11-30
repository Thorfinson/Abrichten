import { test, expect } from '@playwright/test'
import { bootWithSample, undoState } from './helpers'
import { openChat, reloaded, say, standIn, standInLog } from './assistant-fixture'

/**
 * The assistant's conversation in the window (spec 11, parts 1 and 10; acceptance criteria 1, 2, 14 and 15), with the
 * stand-in provider: the answers come from a script, through the same transport, worker and host as a real
 * provider's, and nothing leaves the machine.
 *  - an answer is written as it comes; the tools it names are answered, and the conversation goes on;
 *  - every answer shows what it used and the conversation its total; a limit in money stops a run and says so; for a
 *    model without a known price the app asks for a limit in tokens before the first request;
 *  - a model without tool calls is refused in words, in the conversation and in the settings;
 *  - markup in what the assistant writes and in what a source returns is shown as text, and a link opens outside without a
 *    referrer (how an answer is drawn as formatted text: 310);
 *  - a piece described is a proposal the person accepts, never boards read out of an answer (spec 11 part 2), and the
 *    conversation is kept between starts.
 */

const chatOf = (page: import('@playwright/test').Page) => page.getByRole('dialog', { name: /KI-Assistent|AI Assistant/ })
const settingsOf = (page: import('@playwright/test').Page) => page.getByRole('dialog', { name: /Einstellungen|Settings/ })
const setLimit = (page: import('@playwright/test').Page, usd: number | null) =>
  page.evaluate((limit) => (window as any).__assistantSettings.getState().setAssistant({ spendLimitUsd: limit }), usd)

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    // each test starts its own conversation; a reload inside a test keeps what the test did
    if (!sessionStorage.getItem('abrichten-test-started')) {
      sessionStorage.setItem('abrichten-test-started', '1')
      localStorage.removeItem('abrichten-chat-history')
      localStorage.removeItem('abrichten-settings')
    }
  })
})

test('an answer is written as it comes, a tool it names is answered, and every answer shows what it used', async ({ page }) => {
  await bootWithSample(page)
  await standIn(page, [
    { text: 'Ich sehe nach.', toolCalls: [{ name: 'count_parts', input: { assembly: 'Musterregal' } }], usage: { inputTokens: 1200, outputTokens: 80 } },
    { text: 'Der Wandschrank hat sechs Teile.', usage: { inputTokens: 1500, outputTokens: 60, cachedInputTokens: 1000 } }
  ])
  const chat = await openChat(page)
  await expect(chat.getByTestId('chat-no-key')).toHaveCount(0)
  await say(page, 'Wie viele Teile hat der Schrank?')
  const answers = chat.getByTestId('chat-answer')
  await expect(answers).toHaveCount(2)
  await expect(answers.nth(0).getByTestId('chat-text')).toHaveText('Ich sehe nach.')
  await expect(answers.nth(1).getByTestId('chat-text')).toHaveText('Der Wandschrank hat sechs Teile.')
  await expect(chat.getByRole('textbox')).toBeEnabled()

  // the tool the answer named: the assistant has no such tool, so the call is answered as an error, with the tools
  // there are (the door's, assistant/tools.ts) — answered, not dropped — and the conversation went on
  await expect(answers.nth(0).getByTestId('chat-tools').locator('li')).toHaveAttribute('data-state', 'failed')
  await expect(answers.nth(0).getByTestId('chat-tools')).toContainText('count_parts')
  const asked = await standInLog(page)
  expect(asked).toHaveLength(2)
  expect(asked[1].messages.map((m) => m.role)).toEqual(['user', 'assistant', 'tool'])
  expect(asked[1].messages[2].answers).toEqual([{ callId: expect.any(String), name: 'count_parts', ok: false, text: expect.stringMatching(/^There is no tool "count_parts"\. The tools are: project_outline, find_parts, .*propose_changes, propose_entries, .*compare_options\.$/) }])
  // every request of the run had the same start
  expect(asked[1].system).toEqual(asked[0].system)

  // every answer: tokens in and out and its price (the stand-in: 2 and 10 dollars per million tokens)
  const first = answers.nth(0).getByTestId('chat-usage')
  await expect(first).toHaveAttribute('data-in', '1200')
  await expect(first).toHaveAttribute('data-out', '80')
  expect(Number(await first.getAttribute('data-cost'))).toBeCloseTo((1200 * 2 + 80 * 10) / 1e6, 10)
  await expect(first).toHaveText(/^1[.,]200 Token hinein · 80 heraus · 0,0032\s\$$|^1,200 tokens in · 80 out · \$0\.0032$/)
  const second = answers.nth(1).getByTestId('chat-usage')
  await expect(second).toHaveText(/1[.,]500 .* 60 .*1[.,]000 .*(wiederverwendet|reused)/)
  expect(Number(await second.getAttribute('data-cost'))).toBeCloseTo((500 * 2 + 1000 * 0.2 + 60 * 10) / 1e6, 10)
  // the conversation: its total, against its limit
  const total = chat.getByTestId('chat-total')
  await expect(total).toHaveAttribute('data-tokens', '2840')
  expect(Number(await total.getAttribute('data-cost'))).toBeCloseTo(0.0032 + 0.0018, 10)
  await expect(total).toHaveText(/2[.,]840 .*(0,0050\s\$ von 5,00\s\$|\$0\.0050 of \$5\.00)/)

  // kept between starts, with what it used; "New Chat" begins at nothing
  await reloaded(page)
  const again = await openChat(page)
  await expect(again.getByTestId('chat-answer')).toHaveCount(2)
  await expect(again.getByTestId('chat-total')).toHaveAttribute('data-tokens', '2840')
  await expect(again.getByTestId('chat-answer').nth(0).getByTestId('chat-usage')).toHaveAttribute('data-in', '1200')
  await again.getByRole('button', { name: /Neuer Chat|New Chat/ }).click()
  await expect(again.getByTestId('chat-answer')).toHaveCount(0)
  await expect(again.getByTestId('chat-total')).toHaveCount(0)
})

test('a limit set in money stops a run that reaches it and says so', async ({ page }) => {
  await bootWithSample(page)
  // each answer costs 0.003 dollars; the limit is reached with the second
  await standIn(page, [{ text: 'eins', toolCalls: [{ name: 'look', input: {} }] }, { text: 'zwei', toolCalls: [{ name: 'look', input: {} }] }, { text: 'drei' }, { text: 'vier' }])
  await setLimit(page, 0.004)
  const chat = await openChat(page)
  await say(page, 'Zähle.')
  const alert = chat.getByTestId('chat-alert')
  await expect(alert).toHaveText(/Ausgabenlimit von 0,0040\s\$ erreicht \(0,0060\s\$ verbraucht\)\. Der Lauf wurde gestoppt\.|spending limit of \$0\.0040 \(\$0\.0060 used\)\. The run was stopped\./)
  await expect(chat.getByTestId('chat-answer')).toHaveCount(2)
  expect(await standInLog(page)).toHaveLength(2)
  // the tool of the answer that reached the limit was not run
  await expect(chat.getByTestId('chat-answer').nth(1).getByTestId('chat-tools').locator('li')).toHaveAttribute('data-state', 'failed')
  // at its limit the conversation sends nothing more, and says so again
  await say(page, 'Weiter.')
  await expect(alert).toHaveCount(2)
  expect(await standInLog(page)).toHaveLength(2)
  await expect(chat.getByRole('textbox')).toHaveValue('Weiter.')
  // with a higher limit it goes on
  await setLimit(page, 1)
  await chat.getByRole('textbox').press('Enter')
  await expect(chat.getByTestId('chat-answer')).toHaveCount(3)
  await expect(chat.getByTestId('chat-answer').nth(2).getByTestId('chat-text')).toHaveText('drei')
})

test('for a model without a known price the app asks for a limit in tokens before the first request', async ({ page }) => {
  await bootWithSample(page)
  await standIn(page, [{ text: 'eins', toolCalls: [{ name: 'look', input: {} }] }, { text: 'zwei', toolCalls: [{ name: 'look', input: {} }] }, { text: 'drei' }], { model: 'stand-in/no-price' })
  const chat = await openChat(page)
  await say(page, 'Zähle.')
  // nothing is sent: the app says that a limit in money cannot be held, and asks for one in tokens
  const ask = chat.getByTestId('chat-token-limit')
  await expect(ask).toContainText(/Preis von Stand-in without a price ist nicht bekannt.*Limit in Token|price of Stand-in without a price is not known.*limit in tokens/)
  expect(await standInLog(page)).toHaveLength(0)
  await expect(chat.getByTestId('chat-answer')).toHaveCount(0)
  await ask.getByRole('textbox').fill('2000')
  await ask.getByRole('button', { name: /Limit setzen und senden|Set limit and send/ }).click()
  // the message that waited goes out; each answer says its tokens and that its price is not known
  await expect(chat.getByTestId('chat-answer')).toHaveCount(2)
  await expect(chat.getByTestId('chat-answer').nth(0).getByTestId('chat-usage')).toHaveText(/1[.,]000 .* 100 .*(Preis nicht bekannt|price not known)/)
  await expect(chat.getByTestId('chat-answer').nth(0).getByTestId('chat-usage')).toHaveAttribute('data-cost', '')
  // the limit in tokens holds: 1100 tokens an answer, stopped with the second
  await expect(chat.getByTestId('chat-alert')).toHaveText(/Limit von 2[.,]000 Token erreicht \(2[.,]200 verbraucht\)|limit of 2,000 tokens \(2,200 used\)/)
  expect(await standInLog(page)).toHaveLength(2)
  await expect(chat.getByTestId('chat-total')).toHaveText(/2[.,]200 .*(Preis nicht bekannt|price not known)/)
  // it is kept for this model, and the settings show it with the reason
  expect(await page.evaluate(() => (window as any).__assistantSettings.getState().assistant.tokenLimits)).toEqual({ 'stand-in/stand-in/no-price': 2000 })
  await page.evaluate(() => window.__uiStore.getState().setSettingsOpen(true))
  await settingsOf(page).getByRole('button', { name: /KI \/ API|AI \/ API/ }).click()
  await expect(settingsOf(page).getByTestId('assistant-token-limit')).toHaveValue('2000')
  await expect(settingsOf(page).getByTestId('assistant-model-note')).toHaveText(/Limit in Geld lässt sich dafür also nicht halten|a limit in money cannot be held for it/)
  await expect(settingsOf(page).getByTestId('assistant-model-price')).toHaveText(/Preis nicht bekannt\.|Price not known\./)
})

test('a model without tool calls is refused for the assistant in words; what a model cannot do is said in the settings', async ({ page }) => {
  await bootWithSample(page)
  await standIn(page, [{ text: 'nie gefragt' }], { model: 'stand-in/no-tools' })
  const chat = await openChat(page)
  await say(page, 'Hallo')
  await expect(chat.getByTestId('chat-alert')).toHaveText(/Dieses Modell kann keine Werkzeuge aufrufen\. Der Assistent arbeitet über seine Werkzeuge, deshalb ist er mit diesem Modell nicht nutzbar\.|This model cannot call tools\. The assistant works through its tools, so it cannot be used with this model\./)
  expect(await standInLog(page)).toHaveLength(0)
  await expect(chat.getByTestId('chat-answer')).toHaveCount(0)

  // the settings: the model from the provider's list, with what it cannot do in words
  await page.evaluate(() => { window.__uiStore.getState().setShowChatPanel(false); window.__uiStore.getState().setSettingsOpen(true) })
  const settings = settingsOf(page)
  await settings.getByRole('button', { name: /KI \/ API|AI \/ API/ }).click()
  const model = settings.getByTestId('assistant-model')
  await expect(model).toHaveValue('stand-in/no-tools')
  await expect(settings.getByTestId('assistant-model-refused')).toHaveText(/Dieses Modell kann keine Werkzeuge aufrufen\.|This model cannot call tools\./)
  await expect(model.locator('option')).toHaveText([/^Stand-in \(everything\)$/, /^Stand-in without tool calls – (keine Werkzeugaufrufe|no tool calls)$/, 'Stand-in without web research', 'Stand-in without images and PDF', 'Stand-in without a price'])
  await model.selectOption('stand-in/no-research')
  await expect(settings.getByTestId('assistant-model-refused')).toHaveCount(0)
  await expect(settings.getByTestId('assistant-model-note')).toHaveText(/^(Dieses Modell kann nicht im Web suchen\. Recherche ist mit ihm nicht verfügbar\.|This model cannot search the web\. Research is not available with it\.)$/)
  await expect(settings.getByTestId('assistant-model-price')).toHaveText(/2,00\s\$ je Million Token hinein, 10,00\s\$ heraus|\$2\.00 per million tokens in, \$10\.00 out/)
  await model.selectOption('stand-in/no-pictures')
  await expect(settings.getByTestId('assistant-model-note')).toHaveCount(2)
  await model.selectOption('stand-in/tools')
  await expect(settings.getByTestId('assistant-model-note')).toHaveCount(0)
  // the model chosen is the one used
  await settings.getByRole('button', { name: /^(Schließen|Close)$/ }).last().click()
  await openChat(page)
  await say(page, 'Hallo')
  await expect(chat.getByTestId('chat-answer').getByTestId('chat-text')).toHaveText('nie gefragt')
  expect((await standInLog(page))[0].model).toBe('stand-in/tools')
})

test('markup in what the assistant writes and in what a source returns is shown as text; a link opens outside without a referrer', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(String(e)))
  await bootWithSample(page)
  const hostile = '<img src=x onerror="window.__pwned=1"><script>window.__pwned=2</script><b>fett</b> [link](javascript:window.__pwned=3)'
  await standIn(page, [{
    text: hostile,
    research: [{ action: 'search', query: '<i>Regal</i>' }, { action: 'read', url: 'https://example.org/gelesen?x=<script>' }, { action: 'read', url: 'javascript:window.__pwned=4' }],
    sources: [
      { url: 'https://example.org/regal', title: '<b onmouseover="window.__pwned=5">Regale bauen</b>', passage: '<iframe src="javascript:window.__pwned=6"></iframe>Ein Regal hat Seiten.' },
      { url: 'javascript:window.__pwned=7', title: 'Kein Link', passage: 'p' },
      { url: 'data:text/html,<script>window.__pwned=8</script>', title: 'Auch keiner', passage: 'q' }
    ]
  }])
  const chat = await openChat(page)
  await say(page, '<u>Frage</u>')
  const answer = chat.getByTestId('chat-answer')
  await expect(answer.getByTestId('chat-text')).toHaveText(hostile)
  await expect(chat.getByTestId('chat-question')).toHaveText('<u>Frage</u>')
  // nothing of it became markup: no element of the answer is one a provider named, and nothing ran
  expect(await answer.locator('img, script, iframe, b, i, u, object, embed, form').count()).toBe(0)
  expect(await chat.locator('script, iframe, u').count()).toBe(0)
  await expect(answer.getByTestId('chat-sources')).toContainText('<b onmouseover="window.__pwned=5">Regale bauen</b>')
  await expect(answer.getByTestId('chat-sources')).toContainText('<iframe src="javascript:window.__pwned=6"></iframe>Ein Regal hat Seiten.')
  await expect(answer.getByTestId('chat-research').nth(0)).toContainText('<i>Regal</i>')
  // only an http or https address is a link; it opens outside the page, cannot reach back, and tells no referrer
  const links = answer.locator('a')
  await expect(links).toHaveCount(2)
  expect(await links.evaluateAll((all) => all.map((a) => [a.getAttribute('href'), a.getAttribute('target'), a.getAttribute('rel'), a.getAttribute('referrerpolicy')]))).toEqual([
    ['https://example.org/gelesen?x=%3Cscript%3E', '_blank', 'noopener noreferrer', 'no-referrer'],
    ['https://example.org/regal', '_blank', 'noopener noreferrer', 'no-referrer']
  ])
  // the addresses that are no links are still shown, as the text they are
  await expect(answer).toContainText('javascript:window.__pwned=4')
  await expect(answer).toContainText('javascript:window.__pwned=7')
  await expect(answer).toContainText('data:text/html,<script>window.__pwned=8</script>')
  // a click on what looks like markup does nothing
  await answer.getByTestId('chat-text').click()
  expect(await page.evaluate(() => (window as any).__pwned)).toBeUndefined()
  expect(errors).toEqual([])
})

test('boards written into an answer are text and change nothing; a stopped answer keeps what came', async ({ page }) => {
  await bootWithSample(page)
  // until spec 11 part 2 such a block was parsed and offered with "Apply"; a new piece is a proposal now (298)
  const boards = '{ "name": "Musterregal", "boards": [\n  { "name": "Seite links", "width": 18, "height": 700, "depth": 300, "positionX": 0, "positionY": 0, "positionZ": 0, "material": "multiplex" },\n  { "name": "Seite rechts", "width": 18, "height": 700, "depth": 300, "positionX": 582, "positionY": 0, "positionZ": 0, "material": "multiplex" }\n] }'
  const block = `Hier ist das Regal:\n\`\`\`json\n${boards}\n\`\`\``
  await standIn(page, [{ text: block }, { text: 'Teilantwort', hang: true }])
  const chat = await openChat(page)
  const before = await page.evaluate(() => window.__projectStore.getState().project.assemblies.length)
  const steps = (await undoState(page)).past
  await say(page, 'Ein Regal, 600 breit, 700 hoch.')
  // an answer is drawn as formatted text (decision 0375): the fenced block is code, its marks are not shown, and
  // what stands in it is the text it is
  const answered = chat.getByTestId('chat-answer').getByTestId('chat-text')
  await expect(answered.locator('pre')).toHaveText(boards)
  await expect(answered).toHaveText(`Hier ist das Regal:${boards}`)
  await expect(chat.getByRole('button', { name: /^Senden$|^Send$/ })).toBeVisible()
  // no button applies it, nothing was added, no proposal waits: the answer is the text it is
  await expect(chat.getByRole('button', { name: /Übernehmen|Apply/ })).toHaveCount(0)
  await expect(page.getByTestId('proposal-card')).toHaveCount(0)
  expect(await page.evaluate(() => window.__projectStore.getState().project.assemblies.length)).toBe(before)
  expect((await undoState(page)).past).toBe(steps)
  // the request carried the rules and the project in outline, never the parts with their sizes
  const [asked] = await standInLog(page)
  expect(asked.system.stable).toMatch(/^You are the assistant built into "Abrichten"/)
  expect(asked.system.stable).toContain('A new piece from a description or a sketch is a proposal like any other change')
  expect(asked.system.changing).toContain('## The project in outline (everything else: ask a tool)')
  expect(asked.system.changing).not.toMatch(/pos\(|\d+x\d+x\d+mm/)
  // and the tools of the door
  expect(asked.tools.map((t) => t.name)).toEqual(expect.arrayContaining(['project_outline', 'propose_changes', 'explain_finding', 'view_picture']))

  // an answer the person stops: what came stays, and the stop is said
  await say(page, 'Und ein Sockel?')
  await expect(chat.getByTestId('chat-answer').last().getByTestId('chat-text')).toHaveText('Teilantwort')
  await chat.getByRole('button', { name: /Stoppen|Stop/ }).click()
  await expect(chat.getByTestId('chat-note').last()).toHaveText(/Antwort gestoppt\.|Reply stopped\./)
  await expect(chat.getByTestId('chat-answer').last().getByTestId('chat-text')).toHaveText('Teilantwort')
  await expect(chat.getByRole('button', { name: /^Senden$|^Send$/ })).toBeVisible()
})
