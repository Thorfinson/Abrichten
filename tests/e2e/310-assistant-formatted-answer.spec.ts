import { test, expect, type Locator, type Page } from '@playwright/test'
import { bootWithSample } from './helpers'
import { openChat, reloaded, say, standIn, standInLog } from './assistant-fixture'

/**
 * An answer of the assistant is drawn as formatted text, and nothing of it becomes markup (decision 0375), with the
 * stand-in provider:
 *  - a heading, a list and a table in an answer are elements; a script tag, an image tag and a link to a script in
 *    it are text, and nothing runs; a link opens outside without a referrer; a picture is its link and is not loaded;
 *  - what is kept between starts and what goes back to the provider is the answer's own text; what the person typed
 *    stays plain; the text can be selected;
 *  - a table and a block of code wider than the conversation scroll in their own box, and sizes are the type scale's;
 *  - while an answer is being written, half-finished markup is text, and what was drawn stays;
 *  - the code that draws an answer is fetched when an answer is first shown.
 */

const ANSWER = [
  '## Musterregal: die Teile',
  '',
  'Das Regal braucht **vier Teile** aus `multiplex`, *18 mm* stark.',
  'Die Maße 600*400*18 bleiben so.',
  '',
  '1. Seiten zuschneiden',
  '   - links',
  '   - rechts',
  '2. Boden einsetzen',
  '',
  '| Teil | Anzahl | Maß |',
  '|:-----|:------:|----:|',
  '| Seite | 2 | 700 × 300 |',
  '| **Boden** | 1 | 564 × 300 |',
  '',
  '> Erst messen, dann sägen.',
  '',
  '---',
  '',
  '```json',
  '{ "name": "Musterregal" }',
  '```',
  '',
  'Mehr dazu in [der Anleitung](https://example.org/anleitung) und unter https://example.org/boden.',
  'Ein Bild: ![Skizze](https://example.org/skizze.png). Kein Link: [klick](javascript:window.__pwned=3).',
  '',
  '<script>window.__pwned=1</script><img src=x onerror="window.__pwned=2"><a href="javascript:window.__pwned=4">klick</a>'
].join('\n')

const chatText = (answer: Locator): Locator => answer.getByTestId('chat-text')
const stop = (chat: Locator): Promise<void> => chat.getByRole('button', { name: /Stoppen|Stop/ }).click()
/** The elements inside an answer's text, by their names, in their order */
const elementsOf = (text: Locator): Promise<string[]> => text.evaluate((el) => Array.from(el.querySelectorAll('*')).map((e) => e.tagName.toLowerCase()))

async function ask(page: Page, question: string): Promise<{ chat: Locator; answer: Locator; text: Locator }> {
  const chat = await openChat(page)
  await say(page, question)
  const answer = chat.getByTestId('chat-answer').last()
  await expect(answer).toBeVisible()
  return { chat, answer, text: chatText(answer) }
}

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

test('a heading, a list and a table in an answer are elements; a script tag in it is text, and nothing runs', async ({ page }) => {
  const errors: string[] = []
  const requests: string[] = []
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('request', (r) => requests.push(r.url()))
  await bootWithSample(page)
  await standIn(page, [{ text: ANSWER }])
  const { chat, answer, text } = await ask(page, 'Welche **Teile** braucht das `Regal`? <b>x</b>')

  // the heading, the lists and the table, as elements
  await expect(text.getByRole('heading', { name: 'Musterregal: die Teile' })).toBeVisible()
  await expect(text.locator('h4')).toHaveText('Musterregal: die Teile')
  await expect(text.locator('ol > li')).toHaveCount(2)
  await expect(text.locator('ol > li').nth(0).locator('ul > li')).toHaveText(['links', 'rechts'])
  await expect(text.locator('ol > li').nth(1)).toHaveText('Boden einsetzen')
  const table = text.getByRole('table')
  await expect(table.getByRole('columnheader')).toHaveText(['Teil', 'Anzahl', 'Maß'])
  await expect(table.getByRole('row')).toHaveCount(3)
  await expect(table.getByRole('row').nth(1).getByRole('cell')).toHaveText(['Seite', '2', '700 × 300'])
  await expect(table.getByRole('row').nth(2).getByRole('cell').first().locator('strong')).toHaveText('Boden')
  expect(await table.getByRole('columnheader').evaluateAll((all) => all.map((th) => getComputedStyle(th).textAlign))).toEqual(['left', 'center', 'right'])
  // strong, emphasis, code, a quote, a rule, fenced code
  await expect(text.locator('p strong').first()).toHaveText('vier Teile')
  await expect(text.locator('p em')).toHaveText('18 mm')
  await expect(text.locator('p code')).toHaveText('multiplex')
  await expect(text.locator('blockquote')).toHaveText('Erst messen, dann sägen.')
  await expect(text.locator('hr')).toHaveCount(1)
  await expect(text.locator('pre')).toHaveText('{ "name": "Musterregal" }')
  // no mark of the markup is left standing, and a size written with stars is as it was written
  const shown = (await text.innerText()).replace(/\s+/g, ' ')
  expect(shown).toContain('Das Regal braucht vier Teile aus multiplex, 18 mm stark. Die Maße 600*400*18 bleiben so.')
  expect(shown).not.toMatch(/##|\*\*|```|\|---|:--/)

  // what is markup or a script in the answer is text; no element of it is one the answer named, and nothing ran
  await expect(text).toContainText('<script>window.__pwned=1</script><img src=x onerror="window.__pwned=2"><a href="javascript:window.__pwned=4">klick</a>')
  await expect(text).toContainText('Kein Link: [klick](javascript:window.__pwned=3).')
  expect(await answer.locator('script, img, iframe, object, embed, form, style, svg, b, i, u').count()).toBe(0)
  expect(await chat.locator('script, iframe').count()).toBe(0)
  const allowed = ['h3', 'h4', 'h5', 'h6', 'p', 'strong', 'em', 'code', 'pre', 'ul', 'ol', 'li', 'div', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'blockquote', 'hr', 'a']
  expect((await elementsOf(text)).filter((name) => !allowed.includes(name))).toEqual([])
  // links: http and https only, opened outside the page, with no way back and no referrer; the picture is one of them
  const links = text.locator('a')
  expect(await links.evaluateAll((all) => all.map((a) => [a.textContent, a.getAttribute('href'), a.getAttribute('target'), a.getAttribute('rel'), a.getAttribute('referrerpolicy')]))).toEqual([
    ['der Anleitung', 'https://example.org/anleitung', '_blank', 'noopener noreferrer', 'no-referrer'],
    ['https://example.org/boden', 'https://example.org/boden', '_blank', 'noopener noreferrer', 'no-referrer'],
    ['Skizze', 'https://example.org/skizze.png', '_blank', 'noopener noreferrer', 'no-referrer']
  ])
  // a click on what looks like markup does nothing
  await text.locator('p').last().click()
  expect(await page.evaluate(() => (window as any).__pwned)).toBeUndefined()
  // the picture was not loaded, and nothing else of the answer was asked for
  expect(requests.filter((url) => /example\.org/.test(url))).toEqual([])
  expect(errors).toEqual([])

  // what the person typed stays as typed
  const question = chat.getByTestId('chat-question')
  await expect(question).toHaveText('Welche **Teile** braucht das `Regal`? <b>x</b>')
  expect(await question.locator('strong, code, b').count()).toBe(0)

  // the text can be selected, markup and all of it
  const selected = await text.evaluate((el) => {
    const range = document.createRange()
    range.selectNodeContents(el)
    const selection = getSelection()!
    selection.removeAllRanges()
    selection.addRange(range)
    return { text: selection.toString(), none: Array.from(el.querySelectorAll('*')).filter((e) => getComputedStyle(e).userSelect === 'none').length }
  })
  expect(selected.none).toBe(0)
  expect(selected.text).toContain('Musterregal: die Teile')
  expect(selected.text).toContain('{ "name": "Musterregal" }')
  expect(selected.text.replace(/\s+/g, ' ')).toContain('Seite 2 700 × 300')

  // what is kept between starts is the answer's own text, and it is drawn again from it
  const kept = await page.evaluate(() => JSON.parse(localStorage.getItem('abrichten-chat-history')!))
  expect(kept.messages[1].content).toBe(ANSWER)
  expect(kept.history[1].text).toBe(ANSWER)
  await reloaded(page)
  const again = await openChat(page)
  await expect(chatText(again.getByTestId('chat-answer')).getByRole('table').getByRole('row')).toHaveCount(3)
  // and what goes back to the provider with the next message, too
  await standIn(page, [{ text: 'Gern.' }])
  await say(page, 'Danke.')
  await expect(chatText(again.getByTestId('chat-answer').last())).toHaveText('Gern.')
  const [asked] = await standInLog(page)
  expect(asked.messages.map((m) => m.role)).toEqual(['user', 'assistant', 'user'])
  expect(asked.messages[1].text).toBe(ANSWER)
})

test('a table and code wider than the conversation scroll in their own box; sizes are the type scale\'s', async ({ page }) => {
  await bootWithSample(page)
  const columns = Array.from({ length: 14 }, (_, i) => `Musterspalte ${i + 1}`)
  const wide = [
    '# Übersicht', '## Teile', '### Maße', '',
    'Ein Satz mit `code` darin.', '',
    `| ${columns.join(' | ')} |`, `|${columns.map(() => '---').join('|')}|`, `| ${columns.map((_, i) => `Wert ${i + 1}`).join(' | ')} |`, '',
    '```', `const zeile = '${'sehr lang '.repeat(40)}'`, '```', '',
    '- ein Punkt'
  ].join('\n')
  await standIn(page, [{ text: wide }])
  const { answer, text } = await ask(page, 'Eine breite Tabelle, bitte.')
  await expect(text.getByRole('table').getByRole('columnheader')).toHaveCount(14)

  const boxes = await answer.evaluate((bubble) => {
    const wider = (el: Element): boolean => el.scrollWidth > el.clientWidth + 1
    let panel = bubble.parentElement!
    while (getComputedStyle(panel).overflowY !== 'auto') panel = panel.parentElement!
    const table = bubble.querySelector('[data-testid="chat-table"]')!
    const pre = bubble.querySelector('pre')!
    const right = (el: Element): number => el.getBoundingClientRect().right
    return {
      table: { wider: wider(table), overflow: getComputedStyle(table).overflowX },
      pre: { wider: wider(pre), overflow: getComputedStyle(pre).overflowX },
      panelWider: wider(panel), bubbleWider: wider(bubble), bubbleInPanel: right(bubble) <= right(panel) + 0.5, tableInBubble: right(table) <= right(bubble) + 0.5
    }
  })
  // each scrolls sideways in its own box; the bubble and the conversation do not
  expect(boxes.table).toEqual({ wider: true, overflow: 'auto' })
  expect(boxes.pre).toEqual({ wider: true, overflow: 'auto' })
  expect(boxes).toMatchObject({ panelWider: false, bubbleWider: false, bubbleInPanel: true, tableInBubble: true })
  // the last column is reached by scrolling the table's own box
  const last = text.getByRole('columnheader').last()
  await last.scrollIntoViewIfNeeded()
  await expect(last).toBeInViewport()

  // sizes: the answer's own size (the title step, 14 px) for text and headings, the body step (12 px) for code and
  // tables; colours: the chrome's own
  const looks = await text.evaluate((el) => {
    const size = (selector: string): string => getComputedStyle(el.querySelector(selector)!).fontSize
    const probe = document.createElement('span')
    document.body.append(probe)
    const token = (name: string): string => { probe.style.color = `var(${name})`; return getComputedStyle(probe).color }
    const tokens = { text: token('--color-chrome-text'), border: token('--color-chrome-border'), divider: token('--color-chrome-divider'), title: getComputedStyle(document.documentElement).getPropertyValue('--text-title').trim(), body: getComputedStyle(document.documentElement).getPropertyValue('--text-body').trim() }
    probe.remove()
    return {
      tokens,
      sizes: { h3: size('h3'), h4: size('h4'), h5: size('h5'), p: size('p'), li: size('li'), code: size('p code'), pre: size('pre'), th: size('th'), td: size('td') },
      colours: { h3: getComputedStyle(el.querySelector('h3')!).color, p: getComputedStyle(el.querySelector('p')!).color, td: getComputedStyle(el.querySelector('td')!).borderBottomColor, th: getComputedStyle(el.querySelector('th')!).borderBottomColor },
      weights: [getComputedStyle(el.querySelector('h3')!).fontWeight, getComputedStyle(el.querySelector('p')!).fontWeight]
    }
  })
  expect(looks.tokens).toMatchObject({ title: '14px', body: '12px' })
  expect(looks.sizes).toEqual({ h3: '14px', h4: '14px', h5: '14px', p: '14px', li: '14px', code: '12px', pre: '12px', th: '12px', td: '12px' })
  expect(looks.colours).toEqual({ h3: looks.tokens.text, p: looks.tokens.text, td: looks.tokens.border, th: looks.tokens.divider })
  // a heading is told from text by its weight
  expect(Number(looks.weights[0])).toBeGreaterThan(Number(looks.weights[1]))
})

test('while an answer is being written, half-finished markup is text, and what was drawn stays', async ({ page }) => {
  await bootWithSample(page)
  await standIn(page, [
    { text: '## Kopf\n\n- eins\n- zwei\n\n```js\nconst a = 1\ncon', hang: true },
    { text: 'Ein **fertiges** und ein **halbes mit *schräg*', hang: true },
    { text: 'Die Teile:\n\n| Teil | Anzahl |\n', hang: true },
    { text: ANSWER, delayMs: 30 }
  ])
  // a fence that is still open is code already; the heading and the list before it are drawn
  const first = await ask(page, 'Eins.')
  await expect(first.text.locator('pre')).toHaveText('const a = 1 con')
  expect(await elementsOf(first.text)).toEqual(['h4', 'ul', 'li', 'p', 'li', 'p', 'pre', 'code'])
  await stop(first.chat)
  await expect(first.chat.getByTestId('chat-note').last()).toHaveText(/Antwort gestoppt\.|Reply stopped\./)
  expect(await elementsOf(first.text)).toEqual(['h4', 'ul', 'li', 'p', 'li', 'p', 'pre', 'code'])

  // a mark that is not closed: text from it on, and the mark at the very end is not decided yet; what was closed
  // before is drawn. Stopped, the answer is read whole: the open mark stays the text it is, the closed one is drawn
  const second = await ask(page, 'Zwei.')
  await expect(second.text).toHaveText('Ein fertiges und ein **halbes mit *schräg*')
  expect(await elementsOf(second.text)).toEqual(['p', 'strong'])
  await stop(second.chat)
  await expect(second.text).toHaveText('Ein fertiges und ein **halbes mit schräg')
  expect(await elementsOf(second.text)).toEqual(['p', 'strong', 'em'])

  // a table with one row is text until the row under it stands; stopped, it is the text it is
  const third = await ask(page, 'Drei.')
  await expect(third.text).toHaveText('Die Teile:| Teil | Anzahl |')
  expect(await elementsOf(third.text)).toEqual(['p', 'p'])
  await stop(third.chat)
  await expect(third.chat.getByTestId('chat-note')).toHaveCount(3)
  expect(await elementsOf(third.text)).toEqual(['p', 'p'])

  // written piece by piece: at every change of the answer, what was drawn before is still there
  await page.evaluate((answersBefore) => {
    const seen: string[][] = []
    ;(window as any).__drawn = seen
    const note = (): void => {
      const text = document.querySelectorAll('[data-testid="chat-answer"] [data-testid="chat-text"]')[answersBefore]
      if (text) seen.push(Array.from(text.querySelectorAll('*')).map((e) => e.tagName.toLowerCase()))
    }
    new MutationObserver(note).observe(document.querySelector('[data-testid="chat-panel"]')!, { childList: true, subtree: true, characterData: true })
  }, 3)
  const fourth = await ask(page, 'Vier.')
  await expect(fourth.text.locator('p').last()).toContainText('<script>window.__pwned=1</script>')
  await expect(fourth.answer.getByTestId('chat-usage')).toBeVisible()
  const drawn: string[][] = (await page.evaluate(() => (window as any).__drawn)).filter((tags: string[]) => tags.length > 0)
  // it grew in steps, not all at its end (how many the window drew depends on the machine: far more than these)
  expect(new Set(drawn.map((tags) => tags.length)).size).toBeGreaterThan(8)
  for (let i = 1; i < drawn.length; i++) {
    // the last paragraph holds what is still text: it becomes what its text turns out to be
    const before = drawn[i - 1].at(-1) === 'p' ? drawn[i - 1].slice(0, -1) : drawn[i - 1]
    // every element drawn before is still there, in its order; new ones come after it or inside it (a mark that
    // closes in a cell of the row being written, whose other cells stand already)
    let kept = 0
    for (const tag of drawn[i]) if (kept < before.length && tag === before[kept]) kept++
    expect(before.slice(kept), `step ${i}: ${before.join(' ')} -> ${drawn[i].join(' ')}`).toEqual([])
  }
  expect(drawn.at(-1)).toEqual(await elementsOf(fourth.text))
  expect(await fourth.text.getByRole('table').getByRole('row').count()).toBe(3)
  expect(await page.evaluate(() => (window as any).__pwned)).toBeUndefined()
})

test('the code that draws an answer is fetched when an answer is first shown', async ({ page }) => {
  const requests: string[] = []
  page.on('request', (r) => requests.push(r.url()))
  const scripts = (): string[] => requests.filter((u) => /\.js(\?|$)/.test(u)).map((u) => u.split('/').pop()!).filter((f) => /^AnswerText-/.test(f))
  await bootWithSample(page)
  await standIn(page, [{ text: '**Sechs** Teile.' }, { text: 'Und *vier* Böden.' }])
  const chat = await openChat(page)
  await expect(chat.getByTestId('chat-empty')).toBeVisible()
  await page.waitForTimeout(300)
  expect(scripts(), 'not with the window, not with the panel').toEqual([])
  await say(page, 'Wie viele Teile?')
  await expect(chatText(chat.getByTestId('chat-answer')).locator('strong')).toHaveText('Sechs')
  expect(scripts()).toHaveLength(1)
  // a second answer fetches nothing more
  await say(page, 'Und Böden?')
  await expect(chatText(chat.getByTestId('chat-answer').last()).locator('em')).toHaveText('vier')
  expect(scripts()).toHaveLength(1)
})
