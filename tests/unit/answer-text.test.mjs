// An answer of the assistant is read as formatted text from a fixed set of kinds (decision 0375,
// assistant/answerText.ts). Known answers, on invented data:
//  - each kind: headings, paragraphs with their line breaks, strong and emphasis, code, fenced code, bullet and
//    numbered lists with nesting, a table with its rule row, a quote, a rule, links;
//  - everything else stays the text it is: a tag, a script, an attribute, an address that is not http or https; a
//    picture is its link; a size written with stars and a name with underscores are not emphasis;
//  - while an answer is being written only finished markup is read: an open fence, a table with one row, a mark that
//    is not closed. For every length of a long answer, and for seeded random texts, reading never throws and what was
//    read from a shorter text is the beginning of what is read from a longer one.
// How the pieces are drawn: answer-text-drawn.test.mjs.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { app } from '../../scripts/lib/app.mjs'

const { parseAnswer } = await app('renderer/src/assistant/answerText.ts')

const text = (s) => ({ kind: 'text', text: s })
const p = (...children) => ({ kind: 'paragraph', children: children.map((c) => (typeof c === 'string' ? text(c) : c)) })
const strong = (...children) => ({ kind: 'strong', children: children.map((c) => (typeof c === 'string' ? text(c) : c)) })
const em = (...children) => ({ kind: 'em', children: children.map((c) => (typeof c === 'string' ? text(c) : c)) })
const code = (s) => ({ kind: 'code', text: s })
const link = (href, ...children) => ({ kind: 'link', href, children: children.map((c) => (typeof c === 'string' ? text(c) : c)) })
const ul = (...items) => ({ kind: 'list', ordered: false, start: 0, items })
const ol = (start, ...items) => ({ kind: 'list', ordered: true, start, items })
const live = (s) => parseAnswer(s, { live: true })

/** Every kind a text was read into, pieces of lines included */
function kindsOf(blocks, found = new Set()) {
  const inline = (nodes) => { for (const n of nodes) { found.add(n.kind); if (n.children) inline(n.children) } }
  for (const b of blocks) {
    found.add(b.kind)
    if (b.kind === 'heading' || b.kind === 'paragraph') inline(b.children)
    else if (b.kind === 'list') b.items.forEach((item) => kindsOf(item, found))
    else if (b.kind === 'quote') kindsOf(b.children, found)
    else if (b.kind === 'table') [...b.head, ...b.rows.flat()].forEach(inline)
  }
  return found
}

/**
 * What a text was read into, in its order: every block and every finished mark, without the plain text and without
 * what is still shown as text (`raw`). A finished mark carries its words: once drawn they do not change.
 */
function shape(blocks) {
  const out = []
  const words = (nodes) => nodes.map((n) => (n.kind === 'text' || n.kind === 'code' ? n.text : words(n.children))).join('')
  const inline = (nodes) => {
    for (const n of nodes) {
      if (n.kind === 'text') continue
      out.push(n.kind === 'link' ? `link ${n.href} "${words(n.children)}"` : n.kind === 'code' ? `code "${n.text}"` : `${n.kind} "${words(n.children)}"`)
      if (n.children) inline(n.children)
    }
  }
  const walk = (list) => {
    for (const b of list) {
      if (b.kind === 'heading') { out.push(`heading ${b.level}`); inline(b.children) }
      else if (b.kind === 'paragraph') { out.push('paragraph'); inline(b.children) }
      else if (b.kind === 'code') out.push('fenced code')
      else if (b.kind === 'list') { out.push(b.ordered ? `numbered list from ${b.start}` : 'bullet list'); for (const item of b.items) { out.push('item'); walk(item) } }
      else if (b.kind === 'table') { out.push(`table ${b.align.map((a) => a ?? '-').join(' ')}`); b.head.forEach(inline); for (const row of b.rows) { out.push('row'); row.forEach(inline) } }
      else if (b.kind === 'quote') { out.push('quote'); walk(b.children) }
      else if (b.kind === 'rule') out.push('rule')
    }
  }
  walk(blocks)
  return out
}
const begins = (shorter, longer) => shorter.length <= longer.length && shorter.every((x, i) => x === longer[i])

test('headings, and a paragraph with its line breaks, strong, emphasis and code', () => {
  assert.deepEqual(parseAnswer('# Eins\n## Zwei\n### Drei\n#### Vier ####\n###### Sechs'), [1, 2, 3, 4, 6].map((level, i) => ({ kind: 'heading', level, children: [text(['Eins', 'Zwei', 'Drei', 'Vier', 'Sechs'][i])] })))
  // no heading: no space after the marks, or more than six of them
  assert.deepEqual(parseAnswer('#Regal\n####### sieben'), [p('#Regal\n####### sieben')])
  assert.deepEqual(parseAnswer('Ein **fetter** und *schräger* Satz mit `code`.\nZweite Zeile.  \nDritte.\n\nNeuer Absatz.'), [
    p('Ein ', strong('fetter'), ' und ', em('schräger'), ' Satz mit ', code('code'), '.\nZweite Zeile.\nDritte.'),
    p('Neuer Absatz.')
  ])
  assert.deepEqual(parseAnswer('__fett__ und _schräg_ und ***beides*** und **fett mit *schräg* darin**'), [
    p(strong('fett'), ' und ', em('schräg'), ' und ', em(strong('beides')), ' und ', strong('fett mit ', em('schräg'), ' darin'))
  ])
  // emphasis over a line break; a heading's words carry marks too
  assert.deepEqual(parseAnswer('**zwei\nZeilen** fett\n## Die `Seite` **links**'), [p(strong('zwei\nZeilen'), ' fett'), { kind: 'heading', level: 2, children: [text('Die '), code('Seite'), text(' '), strong('links')] }])
  // code keeps what stands in it, backticks too
  assert.deepEqual(parseAnswer('``a ` b`` und ` c ` und `**kein** <b>`'), [p(code('a ` b'), ' und ', code('c'), ' und ', code('**kein** <b>'))])
})

test('fenced code, to its closing fence or to the end, with what stands in it kept as it is', () => {
  assert.deepEqual(parseAnswer('Vorher\n```json\n{ "a": 1 }\n\n  **kein** <b>fett</b>\n```\nNachher'), [p('Vorher'), { kind: 'code', text: '{ "a": 1 }\n\n  **kein** <b>fett</b>' }, p('Nachher')])
  assert.deepEqual(parseAnswer('~~~\n```\ninnen\n~~~'), [{ kind: 'code', text: '```\ninnen' }])
  assert.deepEqual(parseAnswer('````\n```\n````'), [{ kind: 'code', text: '```' }])
  // a fence that is never closed runs to the end
  assert.deepEqual(parseAnswer('```\noffen\nbis zum Ende'), [{ kind: 'code', text: 'offen\nbis zum Ende' }])
  // backticks in a line that go on with code are no fence
  assert.deepEqual(parseAnswer('```a``` b'), [p(code('a'), ' b')])
})

test('bullet and numbered lists, with nesting, further paragraphs and code in an item', () => {
  assert.deepEqual(parseAnswer('- eins\n- zwei\n  - innen a\n  - innen b\n    1. tief\n- drei\n* vier\n+ fünf'), [
    ul([p('eins')], [p('zwei'), ul([p('innen a')], [p('innen b'), ol(1, [p('tief')])])], [p('drei')], [p('vier')], [p('fünf')])
  ])
  assert.deepEqual(parseAnswer('1. eins\n2. zwei\n\n   zweiter Absatz\n\n   ```\n   code\n   ```\n3) drei'), [
    ol(1, [p('eins')], [p('zwei'), p('zweiter Absatz'), { kind: 'code', text: 'code' }], [p('drei')])
  ])
  // bullets under a numbered item, set in by less than its text: still its own
  assert.deepEqual(parseAnswer('1. **Korpus**\n  - Seiten\n  - Boden\n2. **Front**'), [ol(1, [p(strong('Korpus')), ul([p('Seiten')], [p('Boden')])], [p(strong('Front'))])])
  // a list that goes on after something else keeps its number
  assert.deepEqual(parseAnswer('1. eins\n\nDazwischen.\n\n2. zwei'), [ol(1, [p('eins')]), p('Dazwischen.'), ol(2, [p('zwei')])])
  // a list begins within a paragraph: with a bullet, or numbered with 1; a line that begins with a year does not
  assert.deepEqual(parseAnswer('Die Schritte:\n1. sägen\n2. bohren\nUnd die Teile:\n- Seite\nim Jahr\n2024. war das'), [
    p('Die Schritte:'), ol(1, [p('sägen')], [p('bohren')]), p('Und die Teile:'), ul([p('Seite')]), p('im Jahr\n2024. war das')
  ])
  // a mark without words is no item; "1.5" is a number
  assert.deepEqual(parseAnswer('-\n1.\n1.5 mm\n-18 mm'), [p('-\n1.\n1.5 mm\n-18 mm')])
})

test('a table: its head, the rule row with the sides of its columns, its rows', () => {
  assert.deepEqual(parseAnswer('| Teil | Anzahl | Maß |\n|:---|:-:|---:|\n| Seite | 2 | 700 × 300 |\n| **Boden** | 1 | `564` |\nDanach'), [
    { kind: 'table', align: ['left', 'center', 'right'], head: [[text('Teil')], [text('Anzahl')], [text('Maß')]], rows: [
      [[text('Seite')], [text('2')], [text('700 × 300')]],
      [[strong('Boden')], [text('1')], [code('564')]]
    ] },
    p('Danach')
  ])
  // a row with fewer cells is filled, one with more is cut; a | with a backslash stays in its cell
  assert.deepEqual(parseAnswer('| a | b |\n|---|---|\n| 1 |\n| 1 | 2 | 3 |\n| x \\| y | z'), [
    { kind: 'table', align: [null, null], head: [[text('a')], [text('b')]], rows: [[[text('1')], []], [[text('1')], [text('2')]], [[text('x | y')], [text('z')]]] }
  ])
  // directly under a paragraph's line
  assert.deepEqual(shape(parseAnswer('Die Teile:\n| a |\n|---|\n| 1 |')), ['paragraph', 'table -', 'row'])
  // no table: no rule row, or one with another number of columns
  assert.deepEqual(parseAnswer('| a | b |\n| 1 | 2 |'), [p('| a | b |\n| 1 | 2 |')])
  assert.deepEqual(parseAnswer('| a | b |\n|---|\n| 1 | 2 |'), [p('| a | b |\n|---|\n| 1 | 2 |')])
})

test('a quote with what stands in it, a rule, and links', () => {
  assert.deepEqual(parseAnswer('> **Hinweis:** erst messen\n> - dann sägen\n>\n> Zweiter Absatz\n\n---\n***\n___\n- - -'), [
    { kind: 'quote', children: [p(strong('Hinweis:'), ' erst messen'), ul([p('dann sägen')]), p('Zweiter Absatz')] },
    { kind: 'rule' }, { kind: 'rule' }, { kind: 'rule' }, { kind: 'rule' }
  ])
  // a rule directly under a line is a rule, never a heading of that line
  assert.deepEqual(parseAnswer('Text\n---'), [p('Text'), { kind: 'rule' }])
  assert.deepEqual(parseAnswer('Siehe [die **Anleitung**](https://example.org/a_(b)) und [mit Titel](https://example.org/t "Titel"), auch https://example.org/x?y=1. (https://example.org/k)'), [
    p('Siehe ', link('https://example.org/a_(b)', 'die ', strong('Anleitung')), ' und ', link('https://example.org/t', 'mit Titel'), ', auch ',
      link('https://example.org/x?y=1', 'https://example.org/x?y=1'), '. (', link('https://example.org/k', 'https://example.org/k'), ')')
  ])
  // a link in strong words; a link's own words hold no further link
  assert.deepEqual(parseAnswer('**[fett](http://example.org)** [zu https://example.org/a](https://example.org/b)'), [
    p(strong(link('http://example.org/', 'fett')), ' ', link('https://example.org/b', 'zu https://example.org/a'))
  ])
})

test('an address that is not http or https is no link, and a picture is its link', () => {
  for (const no of ['[klick](javascript:window.__pwned=3)', '[klick](JaVaScRiPt:alert(1))', '[klick](data:text/html,<script>alert(1)</script>)', '[klick](file:///etc/passwd)', '[klick](vbscript:x)',
    '[klick](/relativ)', '[klick](example.org)', '[klick]()', '![bild](javascript:alert(1))', '![bild](data:image/png;base64,AAAA)', '<a href="javascript:window.__pwned=3">klick</a>', 'javascript:alert(1)', 'http://']) {
    assert.deepEqual(parseAnswer(no), [p(no)], no)
  }
  // a picture: a link to it, with its words or its address, and no kind of its own
  const picture = parseAnswer('![Skizze des Regals](https://example.org/regal.png) ![](https://example.org/b.png)')
  assert.deepEqual(picture, [p(link('https://example.org/regal.png', 'Skizze des Regals'), ' ', link('https://example.org/b.png', 'https://example.org/b.png'))])
  // every link read carries an address links.ts took
  const all = []
  const inline = (nodes) => { for (const n of nodes) { if (n.kind === 'link') all.push(n.href); if (n.children) inline(n.children) } }
  for (const b of parseAnswer('[a](https://example.org/1) [b](HTTP://EXAMPLE.ORG/2) [c](javascript:alert(1)) https://example.org/3 ftp://example.org/4 [d](mailto:x@example.org)')) inline(b.children)
  assert.deepEqual(all, ['https://example.org/1', 'http://example.org/2', 'https://example.org/3'])
})

test('markup and a script written into an answer are no kind: they stay the characters they are', () => {
  const hostile = [
    '<script>window.__pwned=1</script>',
    '<img src=x onerror="window.__pwned=2">',
    '<a href="javascript:window.__pwned=3">klick</a>',
    '<iframe srcdoc="<script>parent.__pwned=4</script>"></iframe>',
    '<svg onload=alert(1)><style>*{display:none}</style>',
    '<b>fett</b> &lt;i&gt; &amp; &#x3C;script&#x3E;',
    '<!-- --> <?x ?> <![CDATA[x]]>'
  ]
  for (const s of hostile) {
    assert.deepEqual(parseAnswer(s), [p(s)], s)
    assert.deepEqual(live(s + '\n\n'), [p(s)], s)
  }
  // within marks that are read, too: the mark is read, the tag stays text
  assert.deepEqual(parseAnswer('# <script>x</script>\n- **<img onerror=y>**\n\n| <b> |\n|---|\n| <i>z</i> |'), [
    { kind: 'heading', level: 1, children: [text('<script>x</script>')] },
    ul([p(strong('<img onerror=y>'))]),
    { kind: 'table', align: [null], head: [[text('<b>')]], rows: [[[text('<i>z</i>')]]] }
  ])
  // the kinds are a closed set, whatever the text
  const KINDS = new Set(['heading', 'paragraph', 'code', 'list', 'table', 'quote', 'rule', 'raw', 'text', 'strong', 'em', 'link'])
  for (const s of [...hostile, hostile.join('\n'), LONG]) {
    for (const kind of [...kindsOf(parseAnswer(s)), ...kindsOf(live(s))]) assert.ok(KINDS.has(kind), kind)
  }
})

test('what is no mark stays as written: a size with stars, a name with underscores, a mark with a backslash', () => {
  assert.deepEqual(parseAnswer('600*400*18 mm, 2*3=6 und 5 * 3 * 2'), [p('600*400*18 mm, 2*3=6 und 5 * 3 * 2')])
  assert.deepEqual(parseAnswer('count_parts und propose_changes, a_b_c und _d'), [p('count_parts und propose_changes, a_b_c und _d')])
  assert.deepEqual(parseAnswer('Fuß*note und **halb'), [p('Fuß*note und **halb')])
  // a backslash before a letter is a backslash: a folder written with them stays as written
  assert.deepEqual(parseAnswer('1\\. keine Liste, \\*kein\\* Stern, \\# kein Kopf, \\[kein\\](Link), Ordner\\Muster\\regal'), [p('1. keine Liste, *kein* Stern, # kein Kopf, [kein](Link), Ordner\\Muster\\regal')])
  assert.deepEqual(parseAnswer('[ohne Adresse] [1] [a][b] ![x] a]b(c) `offen'), [p('[ohne Adresse] [1] [a][b] ![x] a]b(c) `offen')])
  // a text that ends with a line end, line ends of another system, tabs before a list's mark
  assert.deepEqual(parseAnswer('eins\r\n\r\n\t- zwei\r\n'), [p('eins'), ul([p('zwei')])])
  assert.deepEqual(parseAnswer(''), [])
  assert.deepEqual(parseAnswer('\n \n'), [])
})

// One long answer with every kind in it, as a provider writes it (invented data)
const LONG = [
  '## Musterregal: was noch fehlt',
  '',
  'Das Regal ist **600 mm breit** und *700 mm hoch*; die Teile sind `multiplex`, 18 mm.',
  'Die Maße 600*400*18 bleiben, wie sie sind, und `count_parts` zählt weiter.',
  '',
  '### Die Schritte',
  '',
  '1. **Seiten** zuschneiden',
  '   - links: 700 × 300',
  '   - rechts: 700 × 300',
  '     1. erst die Kante',
  '     2. dann die Fläche',
  '2. Boden einsetzen, siehe [die Anleitung](https://example.org/anleitung_(regal)) oder https://example.org/boden.',
  '',
  '   Ein zweiter Absatz des Schritts, mit __fett__ und _schräg_.',
  '3. Rückwand',
  '',
  '| Teil | Anzahl | Maß |',
  '|:-----|:------:|----:|',
  '| Seite | 2 | 700 × 300 |',
  '| **Boden** | 1 | `564 × 300` |',
  '| Rückwand \\| dünn | 1 | 700 × 600 |',
  '',
  '> **Hinweis:** erst messen,',
  '> - dann sägen',
  '> - dann bohren',
  '',
  '---',
  '',
  '```json',
  '{ "name": "Musterregal", "boards": 4 }',
  '```',
  '',
  'Ein Bild: ![Skizze](https://example.org/skizze.png), kein Link: [klick](javascript:window.__pwned=3).',
  '<script>window.__pwned=1</script> und <img src=x onerror="window.__pwned=2"> bleiben Text.',
  '',
  '- [ ] offen',
  '- ***wichtig***, mit \\*Stern\\*',
  ''
].join('\n')

test('the long answer is read whole', () => {
  assert.deepEqual(shape(parseAnswer(LONG)), [
    'heading 2',
    'paragraph', 'strong "600 mm breit"', 'em "700 mm hoch"', 'code "multiplex"', 'code "count_parts"',
    'heading 3',
    'numbered list from 1',
    'item', 'paragraph', 'strong "Seiten"', 'bullet list', 'item', 'paragraph', 'item', 'paragraph', 'numbered list from 1', 'item', 'paragraph', 'item', 'paragraph',
    'item', 'paragraph', 'link https://example.org/anleitung_(regal) "die Anleitung"', 'link https://example.org/boden "https://example.org/boden"',
    'paragraph', 'strong "fett"', 'em "schräg"',
    'item', 'paragraph',
    'table left center right', 'row', 'row', 'strong "Boden"', 'code "564 × 300"', 'row',
    'quote', 'paragraph', 'strong "Hinweis:"', 'bullet list', 'item', 'paragraph', 'item', 'paragraph',
    'rule',
    'fenced code',
    'paragraph', 'link https://example.org/skizze.png "Skizze"',
    'bullet list', 'item', 'paragraph', 'item', 'paragraph', 'em "wichtig"', 'strong "wichtig"'
  ])
  // nothing of it is still shown as unfinished, and the hostile line is one paragraph's text
  assert.ok(!kindsOf(parseAnswer(LONG)).has('raw'))
  assert.deepEqual(parseAnswer(LONG).at(-2), p('Ein Bild: ', link('https://example.org/skizze.png', 'Skizze'), ', kein Link: [klick](javascript:window.__pwned=3).\n<script>window.__pwned=1</script> und <img src=x onerror="window.__pwned=2"> bleiben Text.'))
  // written whole, the answer still being written reads the same but for its last line, which may go on
  assert.deepEqual(live(`${LONG}\n`), parseAnswer(LONG))
})

test('while an answer is being written, unfinished markup stays text', () => {
  // a mark that is not closed: from it on, the text as it is; what was closed before it is drawn
  assert.deepEqual(live('Ein **fertiges** und ein **halb'), [p('Ein ', strong('fertiges'), ' und ein **halb')])
  assert.deepEqual(live('Ein **halbes mit `code` und [Link](https://example.org) darin'), [p('Ein **halbes mit `code` und [Link](https://example.org) darin')])
  assert.deepEqual(live('Ein `halber Code mit **fett** darin'), [p('Ein `halber Code mit **fett** darin')])
  assert.deepEqual(live('Ein [halber Link](https://example.org/a'), [p('Ein [halber Link](https://example.org/a')])
  assert.deepEqual(live('Eine Adresse https://example.org/reg'), [p('Eine Adresse https://example.org/reg')])
  // a mark at the very end may still grow: decided with the next character
  assert.deepEqual(live('Ein *schräges*'), [p('Ein *schräges*')])
  assert.deepEqual(live('Ein *schräges* '), [p('Ein ', em('schräges'), ' ')])
  assert.deepEqual(live('Ein *schräges*s'), [p('Ein *schräges*s')])
  assert.deepEqual(live('Ein `Code`'), [p('Ein `Code`')])
  assert.deepEqual(live('Ein `Code`\n'), [p('Ein ', code('Code'))])
  // the paragraph may go on over the line end; a blank line ends it, and the mark is the text it is for good
  assert.deepEqual(live('Ein **halb\nweiter'), [p('Ein **halb\nweiter')])
  assert.deepEqual(live('Ein **halb\nweiter** fett.'), [p('Ein ', strong('halb\nweiter'), ' fett.')])
  assert.deepEqual(live('Ein **halb\n\nNeu'), [p('Ein **halb'), p('Neu')])

  // an open fence is code from its first line on, and stays code
  assert.deepEqual(live('```js'), [{ kind: 'raw', text: '```js' }])
  assert.deepEqual(live('```js\n'), [{ kind: 'code', text: '' }])
  assert.deepEqual(live('```js\nconst a = 1\ncon'), [{ kind: 'code', text: 'const a = 1\ncon' }])
  assert.deepEqual(live('```js\nconst a = 1\n```\nDanach'), [{ kind: 'code', text: 'const a = 1' }, p('Danach')])

  // a table with one row is text until its rule row is whole; then every row is a row, also the one being written
  assert.deepEqual(live('| Teil | Anzahl |'), [{ kind: 'raw', text: '| Teil | Anzahl |' }])
  assert.deepEqual(live('| Teil | Anzahl |\n|---|--'), [{ kind: 'raw', text: '| Teil | Anzahl |\n|---|--' }])
  assert.deepEqual(live('Davor **halb\n| Teil | Anzahl |\n|--'), [p('Davor **halb'), { kind: 'raw', text: '| Teil | Anzahl |\n|--' }])
  assert.deepEqual(live('| Teil | Anzahl |\n|---|---|\n'), [{ kind: 'table', align: [null, null], head: [[text('Teil')], [text('Anzahl')]], rows: [] }])
  assert.deepEqual(live('| Teil | Anzahl |\n|---|---|\n| Seite | **zw'), [{ kind: 'table', align: [null, null], head: [[text('Teil')], [text('Anzahl')]], rows: [[[text('Seite')], [text('**zw')]]] }])
  assert.deepEqual(live('| Teil | Anzahl |\n|---|---|\n| Seite | **zwei** |'), [{ kind: 'table', align: [null, null], head: [[text('Teil')], [text('Anzahl')]], rows: [[[text('Seite')], [strong('zwei')]]] }])
  // rows that turn out to be no table are the paragraph's text
  assert.deepEqual(live('| Teil | Anzahl |\nkein'), [p('| Teil | Anzahl |\nkein')])

  // a line that may yet become a heading, a rule, an item or a quote is text until it is one
  for (const begun of ['#', '## ', '-', '- ', '--', '---', '*', '**', '***', '_', '+ ', '1', '1.', '12) ', '>', '> ', '`', '``', '~~~', '|']) {
    assert.deepEqual(live(begun), [{ kind: 'raw', text: begun.trimEnd() }], begun)
    assert.deepEqual(live(`Davor\n\n${begun}`), [p('Davor'), { kind: 'raw', text: begun.trimEnd() }], begun)
  }
  assert.deepEqual(live('## K'), [{ kind: 'heading', level: 2, children: [text('K')] }])
  assert.deepEqual(live('- e'), [ul([p('e')])])
  assert.deepEqual(live('1. e'), [ol(1, [p('e')])])
  assert.deepEqual(live('> z'), [{ kind: 'quote', children: [p('z')] }])
  assert.deepEqual(live('---\n'), [{ kind: 'rule' }])
  assert.deepEqual(live('-x'), [p('-x')])
  // within a list and a quote the same: the item's own line still being written
  assert.deepEqual(live('- eins\n  -'), [ul([p('eins'), { kind: 'raw', text: '-' }])])
  assert.deepEqual(live('- eins\n  - z'), [ul([p('eins'), ul([p('z')])])])
  assert.deepEqual(live('- eins **halb\n  weiter** so'), [ul([p('eins ', strong('halb\nweiter'), ' so')])])
  assert.deepEqual(live('> eins\n> #'), [{ kind: 'quote', children: [p('eins'), { kind: 'raw', text: '#' }] }])
  // whole, the same texts read as what they are
  assert.deepEqual(parseAnswer('Ein *schräges*'), [p('Ein ', em('schräges'))])
  assert.deepEqual(parseAnswer('| Teil | Anzahl |\n|---|--'), [{ kind: 'table', align: [null, null], head: [[text('Teil')], [text('Anzahl')]], rows: [] }])
  assert.deepEqual(parseAnswer('---'), [{ kind: 'rule' }])
})

test('for every length of the long answer: reading never throws, and nothing read is taken back', () => {
  let before = []
  let grew = 0
  for (let n = 0; n <= LONG.length; n++) {
    const part = LONG.slice(0, n)
    const now = shape(live(part))
    assert.ok(begins(before, now), `after ${n} characters, what was read before is no longer the beginning:\n${JSON.stringify(part.slice(-60))}\n${JSON.stringify(before.slice(-4))}\n${JSON.stringify(now.slice(-4))}`)
    // stopped here, the answer is read whole: what was drawn while it was written stays
    assert.ok(begins(now, shape(parseAnswer(part))), `stopped after ${n} characters, what was drawn is taken back: ${JSON.stringify(part.slice(-60))}`)
    if (now.length > before.length) grew++
    before = now
  }
  // it was drawn piece by piece, not at the end
  assert.ok(grew >= 30, `${grew} steps`)
  assert.deepEqual(shape(live(`${LONG}\n`)), shape(parseAnswer(LONG)))
  // in pieces as a provider sends them (12 characters), too
  for (let n = 0; n <= LONG.length; n += 12) assert.doesNotThrow(() => live(LONG.slice(0, n)))
})

test('the same for seeded random texts of marks, and for texts made to be hard', () => {
  let seed = 20261130
  const random = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32
  const PIECES = ['*', '*', '_', '`', '`', '[', ']', '(', ')', '|', '|', '-', '-', '#', '>', ' ', ' ', ' ', '\n', '\n', '\n', 'a', 'b', '1', '.', '\\', '~', '!', 'https://example.org/x', '<b>', '  ', '**', '```', '- ', '1. ', '| a | b |\n|---|---|\n', '+', ':']
  for (let run = 0; run < 1500; run++) {
    let s = ''
    for (let k = 5 + Math.floor(random() * 40); k > 0; k--) s += PIECES[Math.floor(random() * PIECES.length)]
    let before = []
    for (let n = 0; n <= s.length; n++) {
      const part = s.slice(0, n)
      const now = shape(live(part))
      assert.ok(begins(before, now), `taken back: ${JSON.stringify(part)}\n${JSON.stringify(before)}\n${JSON.stringify(now)}`)
      assert.ok(begins(now, shape(parseAnswer(part))), `taken back when whole: ${JSON.stringify(part)}`)
      before = now
    }
  }
  // made to be hard: deep, long, never closed. Read without an error, in time, and no deeper than the limits
  const depthOf = (nodes) => nodes.reduce((d, n) => Math.max(d, n.children ? 1 + depthOf(n.children) : 0), 0)
  const started = Date.now()
  for (const hard of ['> '.repeat(5000) + 'tief', '- '.repeat(3000) + 'tief', '*_'.repeat(20000) + 'x' + '_*'.repeat(20000), '['.repeat(100000), '`'.repeat(3) + 'a`'.repeat(50000),
    '[a](https://example.org/'.repeat(20000), '**a '.repeat(50000), 'a* '.repeat(50000), '|'.repeat(50000) + '\n|-|\n' + '|a'.repeat(50000), '\\'.repeat(100001), '![' + 'x'.repeat(200000) + '](https://example.org)']) {
    for (const blocks of [parseAnswer(hard), live(hard)]) {
      const inline = []
      const walk = (list, depth) => {
        assert.ok(depth <= 9, 'lists and quotes are not nested deeper than the limit')
        for (const b of list) {
          if (b.kind === 'heading' || b.kind === 'paragraph') inline.push(b.children)
          else if (b.kind === 'list') b.items.forEach((item) => walk(item, depth + 1))
          else if (b.kind === 'quote') walk(b.children, depth + 1)
        }
      }
      walk(blocks, 0)
      for (const nodes of inline) assert.ok(depthOf(nodes) <= 7, 'emphasis is not nested deeper than the limit')
    }
  }
  assert.ok(Date.now() - started < 20_000, `${Date.now() - started} ms`)
})
