// An answer of the assistant is drawn as formatted text, and nothing of it becomes markup (decision 0375). The
// component is drawn here as the window draws it (components/ai/AnswerText.tsx, with the app's own link component),
// into markup, on invented data:
//  - each kind is the element the component names for it; a link carries what every link out of the app carries;
//  - a tag, a script and an attribute written into an answer are text in the markup; the elements and the attributes
//    drawn are a closed set, whatever the answer;
//  - an address that is not http or https is no link; a picture is a link and never an image;
//  - while an answer is being written, unfinished markup is text and what was drawn stays.
// Guards, read from the sources: nothing in the assistant's components puts text into the page as markup; the
// answer's code is loaded when an answer is first shown; sizes are the type scale's and colours the chrome's; what the
// person typed stays plain; what is kept and saved is the answer's own text.
// How an answer is read: answer-text.test.mjs.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { app } from './tsx-loader.mjs'
import { srcPath, relative } from './src-paths.mjs'
import { translator } from '../../scripts/lib/app.mjs'

const { default: AnswerText } = await app('renderer/src/components/ai/AnswerText.tsx')
const { storedChat, restoreChat } = await app('renderer/src/components/ai/chatHistory.ts')
const { conversationText } = await app('renderer/src/assistant/conversationFile.ts')
const { NO_USAGE } = await app('shared/assistant/seam.ts')
const { createElement } = await import('react')
const { renderToStaticMarkup } = await import('react-dom/server')

const draw = (text, live = false) => renderToStaticMarkup(createElement(AnswerText, { text, live }))
/** The elements of a piece of markup, in their order */
const elements = (markup) => [...markup.matchAll(/<([a-z][a-z0-9]*)[\s/>]/g)].map((m) => m[1])
/** The attributes of every element of a piece of markup */
const attributes = (markup) => [...markup.matchAll(/<[a-z][a-z0-9]*((?:\s+[a-zA-Z-]+="[^"]*")*)\s*\/?>/g)].flatMap((m) => [...m[1].matchAll(/\s([a-zA-Z-]+)="[^"]*"/g)].map((a) => a[1]))

const ELEMENTS = new Set(['h3', 'h4', 'h5', 'h6', 'p', 'strong', 'em', 'code', 'pre', 'ul', 'ol', 'li', 'div', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'blockquote', 'hr', 'a', 'span'])
const ATTRIBUTES = new Set(['class', 'start', 'scope', 'data-testid', 'href', 'target', 'rel', 'referrerPolicy'])
const LINK = 'target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer"'

const ROOT = srcPath('../../src/renderer/src/', import.meta.url)
async function sources(dir) {
  const out = []
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) out.push(...await sources(path))
    else if (/\.(ts|tsx)$/.test(entry.name)) out.push(path)
  }
  return out
}
const code = Object.fromEntries(await Promise.all((await sources(ROOT)).map(async (f) => [relative(ROOT, f), await readFile(f, 'utf8')])))

test('each kind is drawn as its element', () => {
  assert.equal(elements(draw('# Eins\n## Zwei\n### Drei\n#### Vier\n##### Fünf\n###### Sechs')).join(' '), 'h3 h4 h5 h6 h6 h6')
  assert.match(draw('## Die Teile'), /^<h4 class="[^"]*">Die Teile<\/h4>$/)
  // a paragraph keeps its line breaks
  const paragraph = draw('Ein **fetter** und *schräger* Satz mit `code`.\nZweite Zeile.')
  assert.match(paragraph, /^<p class="whitespace-pre-wrap">Ein <strong class="[^"]*">fetter<\/strong> und <em class="[^"]*">schräger<\/em> Satz mit <code class="[^"]*">code<\/code>\.\nZweite Zeile\.<\/p>$/)
  assert.match(draw('```json\n{ "a": 1 }\n  <b>\n```'), /^<pre class="[^"]*"><code>\{ &quot;a&quot;: 1 \}\n  &lt;b&gt;<\/code><\/pre>$/)
  assert.equal(elements(draw('- eins\n- zwei\n  1. innen\n  2. noch\n- drei')).join(' '), 'ul li p li p ol li p li p li p')
  assert.match(draw('3. drei\n4. vier'), /^<ol start="3" class="[^"]*"><li class="[^"]*"><p class="[^"]*">drei<\/p><\/li><li class="[^"]*"><p class="[^"]*">vier<\/p><\/li><\/ol>$/)
  const table = draw('| Teil | Anzahl | Maß |\n|:---|:-:|---:|\n| Seite | 2 | 700 |')
  assert.equal(elements(table).join(' '), 'div table thead tr th th th tbody tr td td td')
  assert.match(table, /<th scope="col" class="[^"]*\btext-left">Teil<\/th><th scope="col" class="[^"]*\btext-center">Anzahl<\/th><th scope="col" class="[^"]*\btext-right">Maß<\/th>/)
  assert.match(table, /<td class="[^"]*\btext-left">Seite<\/td><td class="[^"]*\btext-center">2<\/td><td class="[^"]*\btext-right">700<\/td>/)
  assert.equal(elements(draw('> Zitat\n> - Punkt\n\n---')).join(' '), 'blockquote p ul li p hr')
  // a link: through the app's link component, opened outside and without a referrer
  assert.equal(draw('[die Anleitung](https://example.org/a?b=1)'), `<p class="whitespace-pre-wrap"><a href="https://example.org/a?b=1" ${LINK} class="text-info underline hover:text-info-text break-all">die Anleitung</a></p>`)
  assert.match(draw('Siehe https://example.org/x.'), new RegExp(`Siehe <a href="https://example\\.org/x" ${LINK} class="[^"]*">https://example\\.org/x</a>\\.</p>$`))
  // nothing at all, and text alone
  assert.equal(draw(''), '')
  assert.equal(draw('Der Wandschrank hat sechs Teile.'), '<p class="whitespace-pre-wrap">Der Wandschrank hat sechs Teile.</p>')
})

test('a tag, a script and an attribute written into an answer are text in the markup', () => {
  const hostile = [
    '<script>window.__pwned=1</script>',
    '<img src=x onerror="window.__pwned=2">',
    '<a href="javascript:window.__pwned=3">klick</a>'
  ]
  const escaped = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
  for (const s of hostile) {
    for (const markup of [draw(s), draw(s, true), draw(`${s}\n\n`, true)]) {
      assert.equal(markup, `<p class="whitespace-pre-wrap">${escaped(s)}</p>`, s)
    }
    // inside every kind that carries words
    const inside = draw(`# ${s}\n\n**${s}** *${s}* \`${s}\`\n\n- ${s}\n\n> ${s}\n\n| ${s} |\n|---|\n| ${s} |\n\n\`\`\`\n${s}\n\`\`\`\n\n[${s}](https://example.org/a)`)
    assert.equal(inside.split(escaped(s)).length - 1, 10, s)
    for (const el of elements(inside)) assert.ok(ELEMENTS.has(el), `${el} in ${inside}`)
    assert.doesNotMatch(inside, /<(script|img|iframe|svg|style|object|embed|form|input|button|link|meta|base)\b/i)
    assert.deepEqual(attributes(inside).filter((a) => !ATTRIBUTES.has(a)), [])
  }
  // an address that is not http or https: no link, the characters as written
  for (const no of ['[klick](javascript:window.__pwned=3)', '[klick](data:text/html,<script>alert(1)</script>)', '![bild](javascript:alert(1))', '[klick](file:///etc/passwd)']) {
    assert.equal(draw(no), `<p class="whitespace-pre-wrap">${escaped(no)}</p>`, no)
  }
  // a picture: its link, never an image, so the page asks no other host for it
  assert.equal(draw('![Skizze des Regals](https://example.org/regal.png)'), `<p class="whitespace-pre-wrap"><a href="https://example.org/regal.png" ${LINK} class="text-info underline hover:text-info-text break-all">Skizze des Regals</a></p>`)
  // an address with what would end an attribute in it stays inside its attribute
  const quoted = draw('[x](https://example.org/a"onmouseover="alert(1))')
  assert.deepEqual(attributes(quoted).filter((a) => !ATTRIBUTES.has(a)), [])
  assert.match(quoted, /href="https:\/\/example\.org\/a%22onmouseover=%22alert\(1\)"/)
})

test('the elements and attributes drawn are a closed set, whatever the answer', () => {
  let seed = 20261130
  const random = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32
  const PIECES = ['*', '_', '`', '[', ']', '(', ')', '|', '-', '#', '>', ' ', ' ', '\n', '\n', 'a', '1', '.', '\\', '!', 'https://example.org/x', '<script>', '<img onerror=x>', '<a href="javascript:x">', '"', '\'', '&', '**', '```', '- ', '1. ', '| a | b |\n|---|---|\n', 'javascript:', 'data:']
  for (let run = 0; run < 400; run++) {
    let s = ''
    for (let k = 5 + Math.floor(random() * 50); k > 0; k--) s += PIECES[Math.floor(random() * PIECES.length)]
    for (const markup of [draw(s), draw(s, true)]) {
      for (const el of elements(markup)) assert.ok(ELEMENTS.has(el), `${el}: ${JSON.stringify(s)}`)
      assert.deepEqual(attributes(markup).filter((a) => !ATTRIBUTES.has(a)), [], JSON.stringify(s))
      for (const href of [...markup.matchAll(/href="([^"]*)"/g)].map((m) => m[1])) assert.match(href, /^https?:\/\//, JSON.stringify(s))
    }
  }
})

test('while an answer is being written, unfinished markup is text and what was drawn stays', () => {
  // an open fence is code; a table with one row and a mark that is not closed are the characters they are
  assert.match(draw('```js\nconst a = 1', true), /^<pre class="[^"]*"><code>const a = 1<\/code><\/pre>$/)
  assert.equal(draw('| Teil | Anzahl |\n|---', true), '<p class="whitespace-pre-wrap">| Teil | Anzahl |\n|---</p>')
  assert.equal(draw('## Kopf\n\nEin **halb', true), '<h4 class="pt-1 font-bold">Kopf</h4><p class="whitespace-pre-wrap">Ein **halb</p>')
  // a row being written stands with all its cells; a mark that closes in one of them is drawn inside it
  assert.equal(elements(draw('| Teil | Anzahl |\n|---|---|\n| **Bod', true)).join(' '), 'div table thead tr th th tbody tr td td')
  assert.equal(elements(draw('| Teil | Anzahl |\n|---|---|\n| **Boden** | 1', true)).join(' '), 'div table thead tr th th tbody tr td strong td')
  // every element drawn from a beginning is still there, in its order, in what is drawn from more
  const answer = '## Kopf\n\nEin **fetter** Satz mit `code`.\n\n- eins\n- zwei\n\n| Teil | Anzahl |\n|---|---|\n| **Seite** | 2 |\n| Boden | `1` |\n\n```\ncode\n```\nEnde [Link](https://example.org).'
  let before = []
  for (let n = 0; n <= answer.length; n++) {
    // the paragraph that holds what is still text is not counted: it becomes what its text turns out to be
    const now = elements(draw(answer.slice(0, n), true))
    const settled = before.at(-1) === 'p' ? before.slice(0, -1) : before
    let kept = 0
    for (const el of now) if (kept < settled.length && el === settled[kept]) kept++
    assert.deepEqual(settled.slice(kept), [], `${JSON.stringify(answer.slice(0, n))}: ${settled.join(' ')} -> ${now.join(' ')}`)
    before = now
  }
  assert.equal(elements(draw(answer)).join(' '), 'h4 p strong code ul li p li p div table thead tr th th tbody tr td strong td tr td td code pre code p a')
})

test('nothing in the assistant\'s components puts text into the page as markup', () => {
  const files = Object.keys(code).filter((f) => f.startsWith('components/ai/') || f.startsWith('components/assistant/') || f === 'assistant/answerText.ts').sort()
  for (const must of ['components/ai/Answer.tsx', 'components/ai/AnswerText.tsx', 'components/ai/AnswerSources.tsx', 'components/ai/ChatPanel.tsx', 'components/ai/ExternalLink.tsx', 'components/assistant/ProposalCard.tsx', 'assistant/answerText.ts']) {
    assert.ok(files.includes(must), `${must} is scanned`)
  }
  for (const f of files) {
    assert.doesNotMatch(code[f], /dangerouslySetInnerHTML|innerHTML|outerHTML|insertAdjacentHTML|document\.write|DOMParser|createContextualFragment|srcDoc|srcdoc/, `${f}: what a provider returns is never put into the page as markup`)
    if (f !== 'components/ai/ExternalLink.tsx') assert.doesNotMatch(code[f], /<a\s/, `${f}: a link goes through ExternalLink`)
  }
  // the answer's component: the elements it names and no other, none made from a name the answer could give
  const drawn = code['components/ai/AnswerText.tsx']
  const named = new Set([...drawn.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '').matchAll(/<([a-z][a-z0-9]*)[\s>/]/g)].map((m) => m[1]))
  assert.deepEqual([...named].sort(), ['blockquote', 'code', 'div', 'em', 'hr', 'li', 'ol', 'p', 'pre', 'strong', 'table', 'tbody', 'td', 'th', 'thead', 'tr', 'ul'])
  assert.match(drawn, /const HEADING = \['h3', 'h4', 'h5', 'h6', 'h6', 'h6'\] as const/)
  assert.match(drawn, /const Tag = HEADING\[block\.level - 1\]/)
  assert.deepEqual([...new Set([...drawn.matchAll(/<([A-Z]\w*)[\s>/]/g)].map((m) => m[1]))].filter((name) => !['Tag', 'ExternalLink', 'Exclude', 'Align'].includes(name)), [])
  assert.doesNotMatch(drawn, /createElement|cloneElement|<img|<iframe|<script|<object|<embed|style=/)
  assert.match(drawn, /case 'link': return <ExternalLink key=\{i\} href=\{node\.href\}>/)
})

test('the answer\'s code is loaded when an answer is first shown, and an answer that is not read is its text', () => {
  const lines = (f) => code[f].split('\n').filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).join('\n')
  const importers = (module) => Object.keys(code).filter((f) => new RegExp(`from '[^']*/${module}'`).test(lines(f))).sort()
  // the one place that asks for it, and it asks when it draws an answer
  assert.deepEqual(importers('AnswerText'), [])
  assert.deepEqual(Object.keys(code).filter((f) => /import\('[^']*AnswerText'\)/.test(lines(f))), ['components/ai/Answer.tsx'])
  assert.deepEqual(importers('answerText'), ['components/ai/AnswerText.tsx'])
  assert.deepEqual(importers('Answer'), ['components/ai/ChatPanel.tsx'])
  const door = code['components/ai/Answer.tsx']
  // until it is there, and if it cannot be loaded, the text as it is; the test id stays on the element that holds it
  assert.match(door, /<div className=\{`break-words cursor-text \$\{Formatted \? 'space-y-2' : 'whitespace-pre-wrap'\}`\} data-testid="chat-text">\r?\n\s*\{Formatted \? <Formatted text=\{text\} live=\{live\} \/> : text\}/)
  assert.match(code['components/ai/AnswerText.tsx'], /try \{ return parseAnswer\(text, \{ live \}\) \} catch \{ return null \}/)
  assert.match(code['components/ai/AnswerText.tsx'], /return read \? <>\{blocks\(read\)\}<\/> : <p className="whitespace-pre-wrap">\{text\}<\/p>/)
})

test('what the person typed stays plain, and an answer is drawn while it is written', () => {
  const panel = code['components/ai/ChatPanel.tsx']
  assert.match(panel, /\{isUser\r?\n\s*\? <div className="whitespace-pre-wrap break-words cursor-text" data-testid="chat-text">\{message\.content\}<\/div>\r?\n\s*: <Answer text=\{message\.content\} live=\{!!message\.live\} \/>\}/)
  // the panel lets its text be selected, and no element of an answer switches that off
  assert.match(panel, /data-testid="chat-panel" className="[^"]*\bselect-text\b/)
  for (const f of ['components/ai/Answer.tsx', 'components/ai/AnswerText.tsx']) assert.doesNotMatch(code[f], /select-none|pointer-events-none|user-select/, f)
})

test('sizes are the type scale\'s and colours the chrome\'s; a wide table and wide code scroll in their own box', () => {
  for (const f of ['components/ai/Answer.tsx', 'components/ai/AnswerText.tsx']) {
    const words = [...new Set(code[f].match(/[\w:./[\]#-]+/g))]
    // a size: the body step (12 px) for code and tables; everything else takes the answer's own size
    const sizes = words.filter((w) => /^(?:[a-z-]+:)*text-(?:\[|xs$|sm$|base$|lg$|xl$|\dxl$|label$|meta$|body$|title$)/.test(w))
    assert.deepEqual(sizes.filter((w) => w !== 'text-xs'), [], f)
    // a colour: a token of the chrome, never a palette colour, a state's colour or a hex
    const colours = words.filter((w) => /^(?:[a-z-]+:)*(?:text|bg|border|decoration|ring|outline)-(?!left$|center$|right$|xs$|collapse$|b$|l-2$|b-)/.test(w))
    for (const w of colours) assert.match(w, /^(?:[a-z-]+:)*(?:text|bg|border)-chrome-(?:bg|deep|surface|border|divider|text|secondary|muted)(?:\/\d+)?$/, `${f}: ${w}`)
    assert.doesNotMatch(code[f], /#[0-9a-fA-F]{3,8}\b/, f)
  }
  const drawn = code['components/ai/AnswerText.tsx']
  // the answer's component is the one that names sizes and colours; it does name them
  assert.ok(/\btext-xs\b/.test(drawn) && /\bborder-chrome-border\b/.test(drawn) && /\btext-chrome-secondary\b/.test(drawn))
  assert.match(drawn, /<div key=\{i\} className="overflow-x-auto" data-testid="chat-table">/)
  assert.match(drawn, /<pre key=\{i\} className="overflow-x-auto /)
  // the bubble that holds an answer is no wider than its column, so what is too wide scrolls inside it
  assert.match(code['components/ai/ChatPanel.tsx'], /data-testid=\{isUser \? 'chat-question' : 'chat-answer'\}\r?\n\s*className=\{`max-w-\[90%\] /)
})

test('what is drawn is a view: the conversation kept and saved holds the answer\'s own text', async () => {
  const answer = '## Die Teile\n\n- **Seite**, 2 Stück\n\n| Teil | Anzahl |\n|---|---|\n| Seite | 2 |\n\n<script>x</script>'
  const messages = [{ role: 'user', content: '**Was** fehlt?' }, { role: 'assistant', content: answer, usage: NO_USAGE }]
  const history = [{ role: 'user', parts: [{ type: 'text', text: '**Was** fehlt?' }] }, { role: 'assistant', text: answer, toolCalls: [], sources: [] }]
  // kept between starts, and read back
  const kept = JSON.parse(JSON.stringify(storedChat(messages, history, NO_USAGE)))
  const back = restoreChat(kept)
  assert.equal(back.messages[1].content, answer)
  assert.equal(back.history[1].text, answer)
  // saved into the project as a text file
  const saved = conversationText(messages, { project: 'Musterregal', provider: 'Stand-in', model: 'Stand-in (everything)', at: new Date(2026, 10, 30, 14, 5, 9), usage: NO_USAGE }, await translator('de'))
  assert.ok(saved.includes(`\n[Assistent]\n${answer}\n`), saved)
  assert.ok(saved.includes('\n[Du]\n**Was** fehlt?\n'))
})
