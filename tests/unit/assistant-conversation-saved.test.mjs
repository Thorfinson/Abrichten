// Nothing lives only in the conversation (spec 11 part 8, decision 0362). Known answers, on invented data:
//  - what a conversation leaves that is not in the project yet is named by rule: the proposals that wait, and the
//    sources it showed that no entry holds — each address once, only web addresses, taken over once any entry names it;
//  - a conversation as a text file says first what it is not, then what was said, with the tools an answer called,
//    the sources it named and what it used; a picture is named by its line, never included;
//  - its place is documents/ of the project, under a name the layout knows: bundle-conversations.test.mjs;
//  - without a project file, and where the bridge cannot, saving is refused in words.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { app, translator } from '../../scripts/lib/app.mjs'

const { unsavedOutcomes, outcomeCount } = await app('renderer/src/assistant/outcomes.ts')
const { conversationText, saveConversation, stampText } = await app('renderer/src/assistant/conversationFile.ts')

const de = await translator('de')
const en = await translator('en')
const AT = new Date(2026, 10, 30, 14, 5, 9)
const NAME = 'assistant-conversation-2026-11-30-140509.txt'
const USAGE = { inputTokens: 2600, outputTokens: 140, cachedInputTokens: 1000, cacheWriteTokens: 0, webSearches: 1, costUsd: 0.005, costFrom: 'price-list' }

test('what is not in the project yet: the proposals that wait, and the sources no entry names', () => {
  const sources = [
    { url: 'https://example.org/backofen', title: 'Einbauanleitung Musterofen', passage: 'Nische 560 bis 568 mm' },
    { url: 'https://example.org/backofen', title: 'Einbauanleitung Musterofen', passage: 'ein zweites Mal genannt' },
    { url: 'https://example.org/spuele?a="b"', title: 'Musterspüle', passage: 'Ausschnitt 500 × 400' },
    { url: 'javascript:alert(1)', title: 'kein Link', passage: 'p' },
    { url: 'https://example.org/schon-da', title: 'Schon übernommen', passage: 'q' }
  ]
  const pending = [{ id: 'p1', title: 'Leiste aus der Seite nehmen', kind: 'design' }, { id: 'p2', title: 'Maß an der Wand', kind: 'entries' }]
  // an entry holds an address wherever it stands: in its statement, its source line, or a field this build does not know
  const entries = [{ id: 'E1', kind: 'source', statement: 'Datenblatt', provenance: { source: 'https://example.org/schon-da, gelesen am 30.11.' } }]
  const open = unsavedOutcomes(sources, pending, entries)
  assert.deepEqual(open.proposals, [{ id: 'p1', title: 'Leiste aus der Seite nehmen', kind: 'design' }, { id: 'p2', title: 'Maß an der Wand', kind: 'entries' }])
  assert.deepEqual(open.sources.map((s) => s.url), ['https://example.org/backofen', 'https://example.org/spuele?a="b"'])
  assert.equal(outcomeCount(open), 4)
  // taken over: an entry that names the address, also one with characters JSON escapes
  const taken = unsavedOutcomes(sources, [], [...entries, { id: 'E2', kind: 'source', statement: 'Musterspüle', web: { url: 'https://example.org/spuele?a="b"' } }, { id: 'E3', statement: 'siehe https://example.org/backofen' }])
  assert.deepEqual(taken, { proposals: [], sources: [] })
  assert.equal(outcomeCount(taken), 0)
  // without entries every source is open; without anything nothing is
  assert.equal(unsavedOutcomes(sources, [], null).sources.length, 3)
  // a source taken over waits as a proposal of entries: named once, as the proposal
  const waiting = { id: 'p9', kind: 'entries', title: 'Quelle: Musterspüle', actions: [{ action: 'addEntry', args: [{ kind: 'source', statement: 'Musterspüle', web: { url: sources[0].url } }] }] }
  const proposed = unsavedOutcomes(sources, [waiting], null)
  assert.deepEqual(proposed.proposals, [{ id: 'p9', title: 'Quelle: Musterspüle', kind: 'entries' }])
  assert.ok(!proposed.sources.some((x) => x.url === sources[0].url))
  assert.equal(proposed.sources.length, 2)
  assert.equal(outcomeCount(unsavedOutcomes([], [], null)), 0)
})

test('a conversation as text says first what it is not, then what was said, and names a picture by its line', () => {
  const messages = [
    { role: 'user', content: 'Was ist am Regal noch zu tun?', image: 'data:image/png;base64,QUJD', imageCaption: '3D-Ansicht, wie im Fenster gezeigt' },
    { role: 'assistant', content: 'Die Leiste liegt 8 mm tief in der linken Seite.', tools: [{ name: 'findings', state: 'ok' }, { name: 'view_picture', state: 'failed' }],
      pictures: [{ caption: 'Vorderansicht, das ganze Modell', src: 'data:image/png;base64,REVG' }], usage: USAGE, model: 'stand-in/anderes',
      research: [{ action: 'search', query: 'Musterofen Nische' }, { action: 'read', url: 'https://example.org/backofen' }],
      sources: [{ url: 'https://example.org/backofen', title: 'Einbauanleitung Musterofen', passage: 'Nische 560\n bis 568 mm' }] },
    { role: 'user', content: 'Datenblatt', file: 'Musterofen.pdf' },
    { role: 'system', content: 'Antwort gestoppt.' }
  ]
  const text = conversationText(messages, { project: 'Musterregal', provider: 'Stand-in', model: 'Stand-in (everything)', at: AT, usage: USAGE }, de)
  assert.equal(stampText(AT), '2026-11-30 14:05')
  assert.ok(text.startsWith([
    'Abrichten – Gespräch mit dem Assistenten', 'Projekt: Musterregal', 'Gespeichert: 2026-11-30 14:05', 'Anbieter und Modell: Stand-in · Stand-in (everything)',
    'Verbraucht: 2740 Token, 0.0050 USD', '',
    'Das ist die Mitschrift eines Gesprächs. Nichts darin ist ein Ergebnis einer Prüfung, eine Entscheidung oder eine Messung des Projekts: Was übernommen wurde, steht in den Einträgen des Projekts. Die App liest diese Datei nicht.',
    '', '[Du]', '(Bild: 3D-Ansicht, wie im Fenster gezeigt)', 'Was ist am Regal noch zu tun?', '', '[Assistent]'
  ].join('\n')), text)
  assert.match(text, /\n\(Im Web gesucht: Musterofen Nische\)\n\(Gelesen: https:\/\/example\.org\/backofen\)\nDie Leiste liegt 8 mm tief in der linken Seite\.\n/)
  assert.match(text, /\n\(Beantwortet von stand-in\/anderes\.\)\n\(Werkzeug findings: beantwortet\)\n\(Werkzeug view_picture: mit einem Fehler beantwortet\)\n\(Bild: Vorderansicht, das ganze Modell\)\n/)
  assert.match(text, /\n\(Quelle: Einbauanleitung Musterofen – https:\/\/example\.org\/backofen: „Nische 560 bis 568 mm“\)\n\(2600 Token hinein · 140 heraus\)\n/)
  assert.match(text, /\n\[Du\]\n\(Datei: Musterofen\.pdf\)\nDatenblatt\n\n\[App\]\nAntwort gestoppt\.\n$/)
  // no picture and no file is in it
  assert.ok(!text.includes('base64') && !text.includes('QUJD') && !text.includes('REVG'))
  // in the other language, and without a price
  const english = conversationText([], { project: 'Sample shelf', provider: 'Stand-in', model: 'm', at: AT, usage: { ...USAGE, costUsd: null } }, en)
  assert.ok(english.startsWith('Abrichten – conversation with the assistant\nProject: Sample shelf\nSaved: 2026-11-30 14:05\nProvider and model: Stand-in · m\nUsed: 2740 tokens, price not known\n\nThis is the record of a conversation. Nothing in it is a result of a check, a decision or a measurement of the project'))
})

test('saving asks the bridge with a name of the layout; without a project file, and where the bridge cannot, it is refused in words', async () => {
  const had = globalThis.window
  try {
    // no bridge at all (the end-to-end harness), and a bridge without the call (an older preload)
    globalThis.window = {}
    assert.deepEqual(await saveConversation('x', AT, '/Werkstatt/Musterregal.abrichten.json', de), { saved: false, why: 'Das Gespräch wird neben der Projektdatei gespeichert. Speichere das Projekt zuerst in eine Datei.' })
    const asked = []
    globalThis.window = { electronAPI: { documentSave: async (target, name, text) => { asked.push([target, name, text]); return { file: name } } } }
    // no project file held
    assert.equal((await saveConversation('x', AT, null, en)).why, 'The conversation is saved beside the project file. Save the project to a file first.')
    assert.deepEqual(asked, [])
    assert.deepEqual(await saveConversation('Mitschrift', AT, '/Werkstatt/Musterregal.abrichten.json', de), { saved: true, file: NAME })
    assert.deepEqual(asked, [['/Werkstatt/Musterregal.abrichten.json', NAME, 'Mitschrift']])
    // what the bridge refuses comes back in words
    globalThis.window = { electronAPI: { documentSave: async () => { throw new Error('Error invoking remote method \'document:save\': Error: abrichten:bundle-unsafeName notiz.txt') } } }
    const refused = await saveConversation('x', AT, 't', de)
    assert.equal(refused.saved, false)
    assert.match(refused.why, /^Die Datei ließ sich nicht schreiben \(bundle-unsafeName notiz\.txt\)\.$/)
    globalThis.window = { electronAPI: { documentSave: async () => { throw new Error('das veröffentlichte Beispiel wird gezeigt und nicht geändert') } } }
    assert.equal((await saveConversation('x', AT, 't', de)).why, 'das veröffentlichte Beispiel wird gezeigt und nicht geändert')
  } finally {
    if (had === undefined) delete globalThis.window; else globalThis.window = had
  }
})
