// Every text of an entry in German and English (spec 13, decision 0423): the entries' actions on the texts in the other
// language, on an invented shelf unit "Musterregal" whose texts are in German. Known answers:
//  - translateEntry writes the translation beside a text, never the text itself: in the entry's own language it is
//    refused, so is a path that is no text, a text the entry does not hold, and a project that states no language;
//  - what a script or the assistant translates reads "not read by a person" (its door), what a person writes in the
//    window does not; a request may name the text it translated, and one changed since lands as older;
//  - a translation is not part of what an entry says: it moves no door and no fingerprint, an entry confirmed in the
//    window stays confirmed, and the assistant translates any entry, a decided one too;
//  - only a person in the window confirms a translation; a person who writes the older side has both in step again;
//  - a quote — the person's wording — stays as said; its translation stands beside it, also where it was said in the
//    other language than the entry's own texts;
//  - addEntry and updateEntry write no translation (a new entry may say its language); setEntryBase states it;
//  - takeTextTable takes a table written outside the file, by text or by entry, and says what each row did.
import { test } from 'node:test'
import assert from 'node:assert/strict'

const { translator } = await import('../../scripts/lib/app.mjs')
const { validateProject } = await import('../../src/renderer/src/utils/validateProject.ts')
const model = await import('../../src/renderer/src/design/designModel.ts')
const { refusalText } = await import('../../src/renderer/src/design/designText.ts')
const { designFileContent } = await import('../../src/shared/designFile.ts')
const { textHash, textState, shownText } = await import('../../src/renderer/src/utils/texts.ts')
const { entryShown, quoteIn, entryMatches, unreadIn } = await import('../../src/renderer/src/design/entryTexts.ts')

const de = await translator('de')
const en = await translator('en')
const board = (id, name, [x, y, z], [w, h, d], partNo) => ({
  id, name, width: w, height: h, depth: d, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex', color: '#d2b48c', role: 'carcass', partNo
})
const shelf = (textLanguage = 'de') => validateProject({
  id: 'musterregal', name: 'Musterregal', displayUnit: 'mm', language: 'de', ...(textLanguage ? { textLanguage } : {}),
  createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  assemblies: [{ id: 'regal', name: 'Regal', visible: true, joints: [], boards: [
    board('sl', 'Seite links', [0, 0, 0], [18, 700, 300], 1),
    board('fb', 'Fachboden', [18, 350, 0], [564, 19, 280], 2)
  ] }]
})
const project = shelf()
const atWindow = (extra = {}) => ({ project, at: '2026-03-05', agent: 'person', by: 'Planerin', via: 'window', ...extra })
const byScript = (extra = {}) => ({ project, at: '2026-03-02', agent: 'person', via: 'script', ...extra })
const byAssistant = (extra = {}) => ({ project, at: '2026-03-04', agent: 'ai', via: 'window', ...extra })
const apply = (design, action, args, ctx) => model.applyDesignAction(design, action, args, ctx).design
const refusal = (design, action, args, ctx) => {
  try { apply(design, action, args, ctx) } catch (e) { assert.ok(e instanceof model.DesignRefusal, String(e)); return e }
  assert.fail(`${action} was applied`)
}
const entry = (design, id = 'E1') => design.entries.find((e) => e.id === id)

/** E1: a decision in force with a reason, a rejected variant and the person's own words, written in the window and
 *  confirmed there; E2: a proposal a script wrote */
function entries(p = project) {
  let d = model.emptyDesign(p.id)
  d = apply(d, 'addEntry', [{
    kind: 'decision', statement: 'Seiten aus 18 mm Multiplex', reason: 'Kanten bleiben sichtbar', wording: 'Beide Seiten aus Multiplex, bitte.',
    variants: [{ text: 'Spanplatte', rejected: true, reason: 'Kanten quellen' }], links: [{ kind: 'part', id: 'sl' }]
  }], atWindow({ project: p }))
  d = apply(d, 'setStatus', ['E1', 'decided', 'so besprochen'], atWindow({ project: p }))
  d = apply(d, 'addEntry', [{ kind: 'question', statement: 'Fachboden fest oder lose?', links: [{ kind: 'part', id: 'fb' }] }], byScript({ project: p }))
  return d
}

test('a script translates an entry: the translation stands beside each text, made against it, and reads "not read by a person"', () => {
  const d0 = entries()
  const d = apply(d0, 'translateEntry', ['E1', 'en', { statement: 'Sides of 18 mm multiplex', reason: 'Edges stay visible', 'variants[0].text': 'Chipboard', 'history[1].reason': 'agreed so' }], byScript())
  const e = entry(d)
  assert.deepEqual(e.translations, { en: {
    statement: { text: 'Sides of 18 mm multiplex', of: textHash('Seiten aus 18 mm Multiplex'), unread: 'script' },
    reason: { text: 'Edges stay visible', of: textHash('Kanten bleiben sichtbar'), unread: 'script' },
    'variants[0].text': { text: 'Chipboard', of: textHash('Spanplatte'), unread: 'script' },
    'history[1].reason': { text: 'agreed so', of: textHash('so besprochen'), unread: 'script' }
  } })
  // the texts themselves are as they were, and the file reads as valid, with no field it does not know
  assert.equal(e.statement, 'Seiten aus 18 mm Multiplex')
  const reading = model.readDesignText(designFileContent(d))
  assert.deepEqual([reading.problems, reading.unknown], [[], []])
  // in the English view the English text, marked as written by a script; in the German view the German one
  assert.deepEqual(entryShown(e, 'statement', 'en', 'de'), { text: 'Sides of 18 mm multiplex', lang: 'en', own: true, state: 'inStep', older: false, unread: 'script', quote: false })
  assert.equal(entryShown(e, 'statement', 'de', 'de').text, 'Seiten aus 18 mm Multiplex')
  assert.deepEqual(unreadIn(e, 'en', 'de'), ['script'])
  assert.deepEqual(unreadIn(e, 'de', 'de'), [])
  // the assistant's: its own mark
  const byAi = entry(apply(d0, 'translateEntry', ['E1', 'en', { statement: 'Sides of 18 mm multiplex' }], byAssistant()))
  assert.equal(byAi.translations.en.statement.unread, 'assistant')
  // a person's in the window: no mark
  const byPerson = entry(apply(d0, 'translateEntry', ['E1', 'en', { statement: 'Sides of 18 mm multiplex' }], atWindow()))
  assert.deepEqual(byPerson.translations.en.statement, { text: 'Sides of 18 mm multiplex', of: textHash('Seiten aus 18 mm Multiplex') })
  // a context that names no door is no person: a script's
  const noDoor = entry(apply(d0, 'translateEntry', ['E1', 'en', { statement: 'Sides' }], { project, at: '2026-03-05', agent: 'person' }))
  assert.equal(noDoor.translations.en.statement.unread, 'script')
})

test('a translation moves no door and no fingerprint: an entry confirmed in the window stays confirmed', () => {
  let d = apply(entries(), 'confirmInWindow', ['E2'], atWindow())
  const before = d.entries.map((e) => [e.id, model.entryStanding(e), model.entryDoor(e), JSON.stringify(e.links)])
  d = apply(d, 'translateEntry', ['E1', 'en', { statement: 'Sides of 18 mm multiplex' }], byScript())
  d = apply(d, 'translateEntry', ['E2', 'en', { statement: 'Shelf fixed or loose?' }], byScript())
  d = apply(d, 'translateEntry', ['E2', 'en', { statement: 'Shelf fixed or removable?' }], byAssistant())
  assert.deepEqual(d.entries.map((e) => [e.id, model.entryStanding(e), model.entryDoor(e), JSON.stringify(e.links)]), before)
  assert.equal(model.entryDoor(entry(d, 'E2')), 'confirmed', 'a script\'s translation does not take back a person\'s confirmation')
  assert.equal(entry(d, 'E1').entered.via, 'window', 'the door stamp stays the window\'s')
})

test('a translation writes only the other language: the own language, a path that is no text, one not held and an unstated language are refused', () => {
  const d = entries()
  const said = (e, t = de) => refusalText(e, t)
  const own = refusal(d, 'translateEntry', ['E1', 'de', { statement: 'Seiten aus Multiplex' }], byScript())
  assert.equal(own.code, 'ownLanguage')
  assert.equal(said(own, en), 'E1: "statement" is in DE already. What an entry says is changed by updateEntry, not by a translation; a quote stays as it was said.')
  assert.equal(refusal(d, 'translateEntry', ['E1', 'en', { colour: 'red' }], byScript()).code, 'noText')
  assert.equal(refusal(d, 'translateEntry', ['E1', 'en', { 'variants[3].text': 'MDF' }], byScript()).code, 'textNotHeld')
  assert.equal(refusal(d, 'translateEntry', ['E1', 'fr', { statement: 'x' }], byScript()).code, 'invalid')
  assert.equal(refusal(d, 'translateEntry', ['E1', 'en', { statement: 42 }], byScript()).code, 'invalid')
  assert.equal(refusal(d, 'translateEntry', ['E9', 'en', { statement: 'x' }], byScript()).code, 'noEntry')
  // the request names the text it was made against by a hash, and only for a text it translates
  assert.equal(refusal(d, 'translateEntry', ['E1', 'en', { statement: 'x' }, { of: { statement: 'nope' } }], byScript()).code, 'invalid')
  assert.equal(refusal(d, 'translateEntry', ['E1', 'en', { statement: 'x' }, { of: { reason: textHash('a') } }], byScript()).code, 'invalid')
  // the same again changes nothing
  const once = apply(d, 'translateEntry', ['E1', 'en', { statement: 'Sides' }], byScript())
  assert.equal(refusal(once, 'translateEntry', ['E1', 'en', { statement: 'Sides' }], byScript()).code, 'noChange')
  // a project that states no language for its texts, and an entry that does not either
  const bare = shelf(null)
  const unstated = refusal(entries(bare), 'translateEntry', ['E1', 'en', { statement: 'Sides' }], byScript({ project: bare }))
  assert.equal(unstated.code, 'textLanguageUnstated')
  assert.match(said(unstated), /^E1: In welcher Sprache die Texte stehen, ist nicht angegeben/)
  // the entry says it: then it is translated
  const stated = apply(entries(bare), 'setEntryBase', ['E1', 'de'], byScript({ project: bare }))
  assert.deepEqual(entry(stated).translations, { base: 'de' })
  assert.equal(entry(apply(stated, 'translateEntry', ['E1', 'en', { statement: 'Sides' }], byScript({ project: bare }))).translations.en.statement.text, 'Sides')
})

test('a text changed since a request was made lands as older; a person who writes the older side has both in step again', () => {
  // the script translated the statement as it read it; the statement changed meanwhile
  const asRead = textHash('Seiten aus Multiplex')
  let d = apply(entries(), 'translateEntry', ['E1', 'en', { statement: 'Sides of multiplex' }, { of: { statement: asRead } }], byScript())
  assert.equal(textState('entry', entry(d), 'statement', 'de'), 'translationOlder')
  assert.equal(entryShown(entry(d), 'statement', 'en', 'de').older, true)
  // a person writes the English in the window: in step, and read
  d = apply(d, 'translateEntry', ['E1', 'en', { statement: 'Sides of 18 mm multiplex' }], atWindow())
  assert.equal(textState('entry', entry(d), 'statement', 'de'), 'inStep')
  assert.equal(entry(d).translations.en.statement.unread, undefined)
  // a person changes the English again: now the German is the older side
  d = apply(d, 'translateEntry', ['E1', 'en', { statement: 'Both sides of 18 mm multiplex' }], atWindow())
  assert.equal(textState('entry', entry(d), 'statement', 'de'), 'originalOlder')
  assert.equal(entryShown(entry(d), 'statement', 'de', 'de').older, true)
  // a script's edit of the German leaves both changed, to check; a person's edit in the window puts them in step
  const scripted = apply(d, 'updateEntry', ['E1', { statement: 'Beide Seiten aus 18 mm Multiplex' }], byScript())
  assert.equal(textState('entry', entry(scripted), 'statement', 'de'), 'bothChanged')
  const edited = apply(d, 'updateEntry', ['E1', { statement: 'Beide Seiten aus 18 mm Multiplex' }], atWindow())
  assert.equal(textState('entry', entry(edited), 'statement', 'de'), 'inStep')
  assert.equal(entry(edited).statement, 'Beide Seiten aus 18 mm Multiplex')
})

test('only a person in the window confirms a translation: it is then in step and read', () => {
  let d = apply(entries(), 'translateEntry', ['E1', 'en', { statement: 'Sides', reason: 'Edges stay visible' }], byScript())
  d = apply(d, 'updateEntry', ['E1', { reason: 'Die Kanten bleiben sichtbar' }], byScript())
  for (const ctx of [byScript(), byAssistant(), byScript({ agent: 'person', by: 'Planerin' })]) {
    const r = refusal(d, 'confirmTranslation', ['E1', 'en'], ctx)
    assert.equal(r.code, 'confirmTranslationInWindowOnly')
  }
  assert.equal(refusalText(refusal(d, 'confirmTranslation', ['E1', 'en'], byAssistant()), de), 'Eine Übersetzung bestätigt nur eine Person im Fenster; ein Skript oder der Assistent kann das nicht (E1).')
  // one text, then the rest
  let read = apply(d, 'confirmTranslation', ['E1', 'en', ['statement']], atWindow())
  assert.deepEqual(entry(read).translations.en.statement, { text: 'Sides', of: textHash('Seiten aus 18 mm Multiplex') })
  assert.equal(entry(read).translations.en.reason.unread, 'script')
  read = apply(read, 'confirmTranslation', ['E1', 'en'], atWindow())
  assert.deepEqual(entry(read).translations.en.reason, { text: 'Edges stay visible', of: textHash('Die Kanten bleiben sichtbar') })
  assert.equal(textState('entry', entry(read), 'reason', 'de'), 'inStep')
  assert.equal(refusal(read, 'confirmTranslation', ['E1', 'en'], atWindow()).code, 'noChange')
  // what the entry says, and its door, did not move
  assert.equal(model.entryStanding(entry(read)), model.entryStanding(entry(d)))
})

test('the assistant translates any entry, a decided one too, and decides nothing', () => {
  const d = entries()
  assert.equal(entry(d).status, 'decided')
  const translated = apply(d, 'translateEntry', ['E1', 'en', { statement: 'Sides of 18 mm multiplex' }], byAssistant())
  assert.equal(entry(translated).translations.en.statement.unread, 'assistant')
  assert.equal(model.entryDoor(entry(translated)), model.entryDoor(entry(d)))
  // which language a decided entry is in is the person's; a proposed one's the assistant may say
  assert.equal(refusal(d, 'setEntryBase', ['E1', 'en'], byAssistant()).code, 'assistantOnlyProposed')
  assert.deepEqual(entry(apply(d, 'setEntryBase', ['E2', 'en'], byAssistant()), 'E2').translations, { base: 'en' })
  // a status is still refused
  assert.equal(refusal(translated, 'setStatus', ['E1', 'inModel'], byAssistant()).code, 'assistantDecides')
})

test('a quote stays as said: its translation stands beside it, also where it was said in the other language', () => {
  const d = entries()
  // the person's wording, in German like the entry: its English translation beside it
  let q = apply(d, 'translateEntry', ['E1', 'en', { wording: 'Both sides of multiplex, please.' }], byScript())
  let e = entry(q)
  assert.equal(e.wording, 'Beide Seiten aus Multiplex, bitte.', 'never written over')
  assert.deepEqual(quoteIn(e, 'wording', 'de', 'de'), { said: 'Beide Seiten aus Multiplex, bitte.', saidIn: 'de' })
  assert.deepEqual(quoteIn(e, 'wording', 'en', 'de'), { said: 'Beide Seiten aus Multiplex, bitte.', saidIn: 'de', translation: { text: 'Both sides of multiplex, please.', unread: 'script' } })
  // the quote itself is never "translated" into its own language
  assert.equal(refusal(q, 'translateEntry', ['E1', 'de', { wording: 'Anders gesagt' }], byScript()).code, 'ownLanguage')
  // an entry written in English, with the person's words as said in German: the translation stands in English, the
  // entry's own language, and so tells the quote's language
  let p = apply(d, 'addEntry', [{ kind: 'requirement', statement: 'Shelf at least 19 mm', wording: 'Mindestens 19 mm, sonst biegt er sich.', translations: { base: 'en' } }], atWindow())
  p = apply(p, 'translateEntry', ['E3', 'en', { wording: 'At least 19 mm, or it bends.' }], byScript())
  e = entry(p, 'E3')
  assert.deepEqual(e.translations, { base: 'en', en: { wording: { text: 'At least 19 mm, or it bends.', of: textHash('Mindestens 19 mm, sonst biegt er sich.'), unread: 'script' } } })
  assert.deepEqual(model.readDesignText(designFileContent(p)).problems, [], 'the file allows it for a quote')
  // in the German view the German quote without translation; in the English view with it
  assert.equal(quoteIn(e, 'wording', 'de', 'de').translation, undefined)
  assert.equal(quoteIn(e, 'wording', 'en', 'de').translation.text, 'At least 19 mm, or it bends.')
  // the statement, English, gets its German translation in German
  p = apply(p, 'translateEntry', ['E3', 'de', { statement: 'Fachboden mindestens 19 mm' }], byScript())
  assert.equal(entryShown(entry(p, 'E3'), 'statement', 'de', 'de').text, 'Fachboden mindestens 19 mm')
  // a German wording in an English entry is not translated into German: it is German
  assert.equal(refusal(p, 'translateEntry', ['E3', 'de', { wording: 'x' }], byScript()).code, 'ownLanguage')
  q = apply(q, 'confirmTranslation', ['E1', 'en'], atWindow())
  assert.equal(quoteIn(entry(q), 'wording', 'en', 'de').translation.unread, undefined)
})

test('addEntry and updateEntry write no translation; a new entry may say its language, or takes the window\'s', () => {
  const d = entries()
  const added = refusal(d, 'addEntry', [{ kind: 'question', statement: 'x', translations: { base: 'en', en: { statement: { text: 'x', of: '' } } } }], byScript())
  assert.equal(added.code, 'translationsByAction')
  assert.equal(refusal(d, 'updateEntry', ['E2', { translations: { base: 'en' } }], byScript()).code, 'translationsByAction')
  assert.match(refusalText(added, en), /translateEntry writes the texts in the other language/)
  // written in the window in English, in a German project: it says it is English; in German, nothing is added
  const inEnglish = apply(d, 'addEntry', [{ kind: 'question', statement: 'Shelf pins or dowels?' }], atWindow({ writtenIn: 'en' }))
  assert.deepEqual(entry(inEnglish, 'E3').translations, { base: 'en' })
  assert.equal(entryShown(entry(inEnglish, 'E3'), 'statement', 'de', 'de').own, false, 'in the German view it stands in English, with its tag')
  const inGerman = apply(d, 'addEntry', [{ kind: 'question', statement: 'Bodenträger oder Dübel?' }], atWindow({ writtenIn: 'de' }))
  assert.equal(entry(inGerman, 'E3').translations, undefined)
  // a project that states no language: nothing is said about the entry's
  const bare = shelf(null)
  assert.equal(entry(apply(entries(bare), 'addEntry', [{ kind: 'question', statement: 'Shelf pins?' }], atWindow({ project: bare, writtenIn: 'en' })), 'E3').translations, undefined)
  // translations stand last in the entry
  assert.deepEqual(Object.keys(entry(inEnglish, 'E3')).at(-1), 'translations')
})

test('setEntryBase states the language of an entry\'s texts and never swaps it', () => {
  const d = entries()
  const stated = apply(d, 'setEntryBase', ['E2', 'en'], byScript())
  assert.deepEqual(entry(stated, 'E2').translations, { base: 'en' })
  assert.equal(model.entryStanding(entry(stated, 'E2')), model.entryStanding(entry(d, 'E2')))
  assert.equal(refusal(stated, 'setEntryBase', ['E2', 'en'], byScript()).code, 'noChange')
  const translated = apply(d, 'translateEntry', ['E1', 'en', { statement: 'Sides' }], byScript())
  const taken = refusal(translated, 'setEntryBase', ['E1', 'en'], byScript())
  assert.equal(taken.code, 'baseTaken')
  assert.equal(refusalText(taken, en), 'E1: there are translations in EN already; which language is its own is not swapped.')
})

test('a bundle\'s title is translated like an entry\'s texts', () => {
  let d = apply(entries(), 'addBundle', [{ title: 'Seiten', entries: ['E1'] }], byScript())
  d = apply(d, 'translateEntry', [{ bundle: 'B1' }, 'en', { title: 'Sides' }], byScript())
  assert.deepEqual(d.bundles[0].translations, { en: { title: { text: 'Sides', of: textHash('Seiten'), unread: 'script' } } })
  assert.equal(shownText('bundle', d.bundles[0], 'title', 'en', 'de').text, 'Sides')
  assert.deepEqual(model.readDesignText(designFileContent(d)).problems, [])
  d = apply(d, 'confirmTranslation', [{ bundle: 'B1' }, 'en'], atWindow())
  assert.equal(d.bundles[0].translations.en.title.unread, undefined)
  assert.equal(refusal(d, 'translateEntry', [{ bundle: 'B9' }, 'en', { title: 'x' }], byScript()).code, 'noBundle')
})

test('takeTextTable takes a table written outside the file and says what each row did', () => {
  let d = apply(entries(), 'addEntry', [{ kind: 'decision', statement: 'Kanten bleiben sichtbar', status: 'proposed' }], byScript())
  // the statement of E1 has moved on since the table was made
  d = apply(d, 'updateEntry', ['E1', { statement: 'Seiten aus 18 mm Multiplex, geölt' }], byScript())
  const out = model.applyDesignAction(d, 'takeTextTable', ['en', [
    // by text: every text that reads so — E1's reason and E3's statement
    { old: 'Edges stay visible', new: 'Kanten bleiben sichtbar' },
    // by entry, made against the statement as it was: lands as older
    { kind: 'entry', id: 'E1', path: 'statement', old: 'Sides of 18 mm multiplex', new: 'Seiten aus 18 mm Multiplex' },
    // reads the same in both languages
    { old: 'Spanplatte', new: 'Spanplatte' },
    // the row's language is the text's own: skipped
    { old: 'Fachboden fest?', new: 'Fachboden fest oder lose?', oldLang: 'de' },
    { old: 'nothing', new: 'nirgends' }
  ]], byScript())
  assert.deepEqual(out.returned, [
    { row: 1, texts: [{ kind: 'entry', id: 'E1', path: 'reason', did: 'taken' }, { kind: 'entry', id: 'E3', path: 'statement', did: 'taken' }] },
    { row: 2, texts: [{ kind: 'entry', id: 'E1', path: 'statement', did: 'older' }] },
    { row: 3, texts: [{ kind: 'entry', id: 'E1', path: 'variants[0].text', did: 'same' }] },
    { row: 4, texts: [{ kind: 'entry', id: 'E2', path: 'statement', did: 'skipped' }] },
    { row: 5, texts: [], notFound: true }
  ])
  const e = entry(out.design)
  assert.deepEqual(e.translations.en.reason, { text: 'Edges stay visible', of: textHash('Kanten bleiben sichtbar'), unread: 'script' })
  assert.equal(textState('entry', e, 'statement', 'de'), 'translationOlder')
  assert.deepEqual(e.translations.en['variants[0].text'], { of: textHash('Spanplatte'), same: true, unread: 'script' })
  assert.equal(entryShown(e, 'variants[0].text', 'en', 'de').text, 'Spanplatte')
  // no door moved, and the file reads as valid
  assert.deepEqual(out.design.entries.map((x) => model.entryDoor(x)), d.entries.map((x) => model.entryDoor(x)))
  assert.deepEqual(model.readDesignText(designFileContent(out.design)).problems, [])
  // taken again, nothing changes, and it says so
  assert.deepEqual(model.applyDesignAction(out.design, 'takeTextTable', ['en', [{ old: 'Edges stay visible', new: 'Kanten bleiben sichtbar' }]], byScript()).returned,
    [{ row: 1, texts: [{ kind: 'entry', id: 'E1', path: 'reason', did: 'unchanged' }, { kind: 'entry', id: 'E3', path: 'statement', did: 'unchanged' }] }])
  // a row that names half a text, or a field it does not know, is refused
  assert.equal(refusal(d, 'takeTextTable', ['en', [{ old: 'a', new: 'b', id: 'E1' }]], byScript()).code, 'invalid')
  assert.equal(refusal(d, 'takeTextTable', ['en', [{ old: 'a', new: 'b', note: 'x' }]], byScript()).code, 'unknownField')
})

test('a search finds an entry by either language and says when the hit is in the other', () => {
  const d = apply(entries(), 'translateEntry', ['E1', 'en', { statement: 'Sides of 18 mm multiplex', reason: 'Edges stay visible' }], byScript())
  const e = entry(d)
  assert.equal(entryMatches(e, 'multiplex', 'de', 'de'), 'own')
  assert.equal(entryMatches(e, 'edges', 'de', 'de'), 'other')
  assert.equal(entryMatches(e, 'EDGES', 'en', 'de'), 'own')
  assert.equal(entryMatches(e, 'Kanten', 'en', 'de'), 'other')
  assert.equal(entryMatches(e, 'Dübel', 'de', 'de'), null)
})
