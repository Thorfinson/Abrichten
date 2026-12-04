// Every text in German and English: the one rule in utils/texts.ts (spec 13; decisions 0418, 0420). A text keeps the
// language it was written in in its field; the other language stands beside it in the owner's `translations`, by the
// text's path; how the two stand to each other is computed from the hash a translation keeps, never stored. Known
// answers on an invented shelf "Musterregal", German in its fields:
//  - a path names a text of its owner, an entry of a list by its place or its id, and says whether its holder is there;
//  - the states of section 3 of the design, each from its hash and mark; nothing stated: as written, no marks;
//  - what the window shows in each language, what a print says (the tag, the dagger), what a search finds;
//  - the transitions as pure functions: a person, a script, the assistant, a confirmation, a stated base, the marks a
//    run of a door leaves; a name kept as two fields (a material, a hardware item) reads as one text;
//  - every text of a project in one list, and the words loading fills in, in both languages.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { app } from '../../scripts/lib/app.mjs'

const T = await app('renderer/src/utils/texts.ts')
const { textHash, textState, shownText, printText, textMatches, textsOf, writeText, sameText, confirmTexts, setTextBase, unreadAfter,
  textAt, textPattern, parseTextPath, listTexts, pairText, withDefaultText, defaultText, TEXT_PATHS, NOT_TRANSLATED, isQuote } = T

const board = (extra = {}) => ({ id: 'b1', name: 'Seite links', width: 19, height: 720, depth: 400, position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 },
  materialId: 'spanplatte', color: '#d2b48c', cutouts: [{ id: 'c1', x: 40, z: 300, width: 80, depth: 80, purpose: 'Steckdose' }],
  installation: { gaps: [{ side: '+y', mm: 5, note: 'Lüftung' }] }, ...extra })
const tr = (lang, path, record) => ({ [lang]: { [path]: record } })

test('a path names a text of its owner, an entry of a list by place or id, and whether its holder is there', () => {
  const b = board()
  assert.deepEqual(parseTextPath('cutouts[id:c1].purpose'), [{ name: 'cutouts', id: 'c1' }, { name: 'purpose' }])
  assert.deepEqual(parseTextPath('installation.gaps[0].note'), [{ name: 'installation' }, { name: 'gaps', index: 0 }, { name: 'note' }])
  for (const bad of ['', '.name', 'name.', 'a[x]', 'a[id:]', 'a[1', 'a..b']) assert.equal(parseTextPath(bad), null, bad)
  assert.equal(textPattern('board', 'cutouts[id:c1].purpose'), 'cutouts[id].purpose')
  assert.equal(textPattern('board', 'cutouts[0].purpose'), null, 'a cut-out is named by its id')
  assert.equal(textPattern('board', 'installation.gaps[0].note'), 'installation.gaps[i].note')
  assert.equal(textPattern('roomElement', 'width.history[2].reason'), 'width.history[i].reason')
  assert.equal(textPattern('roomElement', 'keepFreeZones[0].sides.-y.source'), 'keepFreeZones[i].sides.<side>.source')
  assert.equal(textPattern('roomElement', 'keepFreeZones[0].sides.up.source'), null, 'a side is one of the six')
  assert.equal(textPattern('project', 'roleFinishes.visible.note'), 'roleFinishes.<role>.note')
  assert.equal(textPattern('project', 'roleFinishes.door.note'), null, 'a role is one of the roles')
  assert.equal(textPattern('board', 'materialId'), null, 'an id is no text')
  assert.deepEqual(textAt(b, 'cutouts[id:c1].purpose'), { holds: true, text: 'Steckdose' })
  assert.deepEqual(textAt(b, 'cutouts[id:c9].purpose'), { holds: false, text: '' }, 'a cut-out the part has not')
  assert.deepEqual(textAt(b, 'installation.gaps[1].note'), { holds: false, text: '' }, 'past the end of the list')
  assert.deepEqual(textAt(b, 'finish.note'), { holds: false, text: '' }, 'a finish the part has not')
  assert.deepEqual(textAt(b, 'materialReason'), { holds: true, text: '' }, 'the part is there, the text says nothing')
  // the registry names every text of every owner once, and nothing twice
  for (const [kind, paths] of Object.entries(TEXT_PATHS)) {
    assert.equal(new Set(paths).size, paths.length, kind)
    for (const p of paths) assert.ok(!(p in (NOT_TRANSLATED[kind] ?? {})), `${kind}.${p} is a text and not translated`)
  }
  assert.ok(isQuote('entry', 'wording') && isQuote('entry', 'web.passage') && !isQuote('entry', 'statement'))
})

test('the hash a translation keeps: short hex, empty for no text', () => {
  assert.match(textHash('Seite links'), /^[0-9a-f]{8}$/)
  assert.equal(textHash('Seite links'), textHash('Seite links'))
  assert.notEqual(textHash('Seite links'), textHash('Seite rechts'))
  assert.equal(textHash(''), '')
  assert.equal(textHash(undefined), '')
})

test('the states, each from the hash and the mark, never stored', () => {
  const h = textHash('Seite links')
  const state = (translations, textLanguage = 'de', extra = {}) => textState('board', board({ ...extra, ...(translations ? { translations } : {}) }), 'name', textLanguage ?? undefined)
  assert.equal(state(undefined, null), 'unstated', 'no language stated: as written')
  assert.equal(state(tr('en', 'name', { text: 'Side left', of: h }), null), 'unstated', 'a translation is not read while nothing is stated')
  assert.equal(state(undefined), 'untranslated')
  assert.equal(state(tr('en', 'name', { text: 'Side left', of: h })), 'inStep')
  assert.equal(state(tr('en', 'name', { text: 'Side left', of: textHash('Seite') })), 'translationOlder')
  assert.equal(state(tr('en', 'name', { text: 'Left side', of: h, ahead: true })), 'originalOlder')
  assert.equal(state(tr('en', 'name', { text: 'Left side', of: textHash('Seite'), ahead: true })), 'bothChanged')
  assert.equal(state(tr('en', 'name', { of: h, same: true })), 'same')
  assert.equal(state(tr('en', 'name', { of: textHash('Seite'), same: true })), 'translationOlder', 'the same as an older text')
  assert.equal(textState('board', board({ materialReason: undefined, translations: tr('en', 'materialReason', { text: 'Visible end', of: '' }) }), 'materialReason', 'de'), 'translatedOnly')
  assert.equal(textState('board', board(), 'materialReason', 'de'), 'empty')
  // the owner's own base wins over the project's language: its English name is the field
  assert.equal(state({ base: 'en', ...tr('de', 'name', { text: 'Seite links', of: h }) }, 'de', { name: 'Seite links' }), 'inStep')
  // a record that does not read counts as none
  assert.equal(state(tr('en', 'name', { text: '', of: h })), 'untranslated')
})

test('what the window shows in each language, and what a print says', () => {
  const h = textHash('Seite links')
  const shown = (translations, lang, textLanguage = 'de') => shownText('board', board({ translations }), 'name', lang, textLanguage ?? undefined)
  const print = (translations, lang, textLanguage = 'de') => printText('board', board({ translations }), 'name', lang, textLanguage ?? undefined)
  // in step: each language its own
  assert.deepEqual(shown(tr('en', 'name', { text: 'Side left', of: h }), 'en'), { text: 'Side left', lang: 'en', own: true, state: 'inStep', older: false, quote: false })
  assert.deepEqual(shown(tr('en', 'name', { text: 'Side left', of: h }), 'de'), { text: 'Seite links', lang: 'de', own: true, state: 'inStep', older: false, quote: false })
  assert.equal(print(tr('en', 'name', { text: 'Side left', of: h }), 'en'), 'Side left')
  // not translated: the other language's text with its tag
  assert.deepEqual(shown(undefined, 'en'), { text: 'Seite links', lang: 'de', own: false, state: 'untranslated', older: false, quote: false })
  assert.equal(print(undefined, 'en'), 'Seite links [DE]')
  assert.equal(print(undefined, 'de'), 'Seite links')
  // the translation is older: shown with its mark, printed as the newer side with its tag
  const older = tr('en', 'name', { text: 'Side', of: textHash('Seite') })
  assert.equal(shown(older, 'en').older, true)
  assert.equal(print(older, 'en'), 'Seite links [DE]')
  assert.equal(print(older, 'de'), 'Seite links')
  // the field is older: in its own language the newer translation with its tag
  const ahead = tr('en', 'name', { text: 'Left side panel', of: h, ahead: true })
  assert.equal(shown(ahead, 'de').older, true)
  assert.equal(print(ahead, 'de'), 'Left side panel [EN]')
  assert.equal(print(ahead, 'en'), 'Left side panel')
  // both changed: the field's text wins, in its language as it is, in the other with its tag
  const both = tr('en', 'name', { text: 'Left side panel', of: textHash('Seite'), ahead: true })
  assert.equal(print(both, 'de'), 'Seite links')
  assert.equal(print(both, 'en'), 'Seite links [DE]')
  // written by a script, not read by a person: the dagger, in the window a mark
  const script = tr('en', 'name', { text: 'Side left', of: h, unread: 'script' })
  assert.equal(shown(script, 'en').unread, 'script')
  assert.equal(print(script, 'en'), 'Side left†')
  assert.equal(print(script, 'de'), 'Seite links', 'the field is no script\'s')
  // the same in both: the field's text in either language, as its own
  assert.deepEqual(shown(tr('en', 'name', { of: h, same: true }), 'en'), { text: 'Seite links', lang: 'en', own: true, state: 'same', older: false, quote: false })
  // nothing stated: as written, no tag
  assert.equal(print(tr('en', 'name', { text: 'Side left', of: h }), 'en', null), 'Seite links')
  assert.equal(shown(undefined, 'en', null).lang, null)
  // a text only in the other language stands in the field's language with its tag
  const only = board({ translations: tr('en', 'materialReason', { text: 'Visible end', of: '' }) })
  assert.equal(printText('board', only, 'materialReason', 'de', 'de'), 'Visible end [EN]')
  assert.equal(printText('board', only, 'materialReason', 'en', 'de'), 'Visible end')
})

test('a search finds a text in either language and says which', () => {
  const b = board({ translations: tr('en', 'name', { text: 'Side left', of: textHash('Seite links') }) })
  assert.equal(textMatches('board', b, 'name', 'side', 'en', 'de'), 'own')
  assert.equal(textMatches('board', b, 'name', 'SEITE', 'en', 'de'), 'other')
  assert.equal(textMatches('board', b, 'name', 'seite', 'de', 'de'), 'own')
  assert.equal(textMatches('board', b, 'name', 'left', 'de', 'de'), 'other')
  assert.equal(textMatches('board', b, 'name', 'Boden', 'de', 'de'), null)
  const tx = textsOf({ textLanguage: 'de' }, 'en')
  assert.equal(tx('board', b, 'name'), 'Side left')
  assert.equal(tx.print('board', board(), 'name'), 'Seite links [DE]')
  assert.equal(tx.matches('board', b, 'name', 'links'), 'other')
  assert.equal(tx.lang, 'en')
})

test('a person writes: the side that was older is in step again, a side that was not makes the other the older', () => {
  const p = { by: 'person' }
  // the first translation: in step with the field as it is
  let b = writeText('board', board(), 'name', 'en', 'Side left', p, 'de')
  assert.deepEqual(b.translations, { en: { name: { text: 'Side left', of: textHash('Seite links') } } })
  assert.equal(textState('board', b, 'name', 'de'), 'inStep')
  assert.equal(Object.keys(b).at(-1), 'translations', 'translations stand last in the owner')
  // a new field's text leaves `of`: the translation is the older side
  b = writeText('board', b, 'name', 'de', 'Seite links außen', p, 'de')
  assert.equal(b.name, 'Seite links außen')
  assert.equal(textState('board', b, 'name', 'de'), 'translationOlder')
  // the older side written: in step
  b = writeText('board', b, 'name', 'en', 'Outer left side', p, 'de')
  assert.equal(textState('board', b, 'name', 'de'), 'inStep')
  // a translation written while both were in step: the field is the older side ...
  b = writeText('board', b, 'name', 'en', 'Left outer side', p, 'de')
  assert.equal(textState('board', b, 'name', 'de'), 'originalOlder')
  assert.equal(b.translations.en.name.ahead, true)
  // ... until the field is written
  b = writeText('board', b, 'name', 'de', 'Linke Außenseite', p, 'de')
  assert.equal(textState('board', b, 'name', 'de'), 'inStep')
  assert.equal(b.translations.en.name.ahead, undefined)
  // both changed, then the translation written: in step
  b = { ...b, name: 'Seite', translations: { en: { name: { ...b.translations.en.name, ahead: true } } } }
  assert.equal(textState('board', b, 'name', 'de'), 'bothChanged')
  b = writeText('board', b, 'name', 'en', 'Side', p, 'de')
  assert.equal(textState('board', b, 'name', 'de'), 'inStep')
  // the same text again changes nothing; the text is cleaned by its field's rule; null takes the translation away
  assert.equal(writeText('board', b, 'name', 'en', 'Side', p, 'de'), b)
  assert.equal(writeText('board', b, 'name', 'en', '  Side\n', p, 'de'), b)
  assert.equal(writeText('board', b, 'name', 'en', null, p, 'de').translations, undefined)
  // a text that is no text of the kind, and a project that states no language, are refused
  assert.throws(() => writeText('board', b, 'materialId', 'en', 'x', p, 'de'), /no-text/)
  assert.throws(() => writeText('board', b, 'name', 'en', 'Side', p, undefined), /text-language-unstated/)
  assert.throws(() => writeText('board', b, 'finish.note', 'de', 'geölt', p, 'de'), /text-not-held/)
  // a text in a list by its id, and one written while the field is empty
  const c = writeText('board', board(), 'cutouts[id:c1].purpose', 'en', 'Socket', p, 'de')
  assert.equal(c.translations.en['cutouts[id:c1].purpose'].text, 'Socket')
  const only = writeText('board', board(), 'materialReason', 'en', 'Visible end', p, 'de')
  assert.deepEqual(only.translations.en.materialReason, { text: 'Visible end', of: '' })
  assert.equal(textState('board', only, 'materialReason', 'de'), 'translatedOnly')
})

test('a script or the assistant writes: made to the field as it is or as the request names it, and not read', () => {
  const b = writeText('board', board(), 'name', 'en', 'Side left', { by: 'script' }, 'de')
  assert.deepEqual(b.translations.en.name, { text: 'Side left', of: textHash('Seite links'), unread: 'script' })
  assert.equal(shownText('board', b, 'name', 'en', 'de').unread, 'script')
  // a request made against an older text lands as older
  const late = writeText('board', board(), 'name', 'en', 'Side', { by: 'assistant', of: textHash('Seite') }, 'de')
  assert.equal(textState('board', late, 'name', 'de'), 'translationOlder')
  assert.equal(late.translations.en.name.unread, 'assistant')
  // a door writing the field changes nothing else: the state follows from the hash
  const moved = writeText('board', b, 'name', 'de', 'Seite', { by: 'script' }, 'de')
  assert.equal(moved.translations, b.translations)
  assert.equal(textState('board', moved, 'name', 'de'), 'translationOlder')
  // the same text again by the door: nothing changes
  assert.equal(writeText('board', b, 'name', 'en', 'Side left', { by: 'script' }, 'de'), b)
  // "the same in both"
  const same = sameText('board', board(), 'name', { by: 'script' }, 'de')
  assert.deepEqual(same.translations.en.name, { of: textHash('Seite links'), same: true, unread: 'script' })
})

test('a person confirms: in step and read; a base is stated where the owner holds no text of that language', () => {
  let b = writeText('board', board(), 'name', 'en', 'Side', { by: 'assistant', of: textHash('Seite') }, 'de')
  b = confirmTexts('board', b, ['name'], 'de')
  assert.deepEqual(b.translations.en.name, { text: 'Side', of: textHash('Seite links') })
  assert.equal(textState('board', b, 'name', 'de'), 'inStep')
  assert.equal(confirmTexts('board', b, undefined, 'de'), b, 'nothing to confirm: unchanged')
  const english = setTextBase(board({ name: 'Side left' }), 'en')
  assert.equal(english.translations.base, 'en')
  assert.equal(textState('board', english, 'name', 'de'), 'untranslated', 'its English name is the field; German is not there yet')
  assert.throws(() => setTextBase(b, 'en'), /text-base-taken/, 'which side is the original is not swapped')
})

test('after a run of a door, what it made or changed is not read; what it left keeps its mark', () => {
  const read = { en: { name: { text: 'Side left', of: textHash('Seite links') }, 'cutouts[id:c1].purpose': { text: 'Socket', of: textHash('Steckdose') } } }
  const before = board({ translations: read })
  const after = board({ translations: { en: { ...read.en, name: { text: 'Left side', of: textHash('Seite links') } } } })
  const marked = unreadAfter(before, after, 'assistant')
  assert.equal(marked.translations.en.name.unread, 'assistant')
  assert.equal(marked.translations.en['cutouts[id:c1].purpose'].unread, undefined)
  assert.equal(unreadAfter(before, before, 'script'), before)
})

test('a name kept as two fields reads as one text in two languages', () => {
  assert.deepEqual(pairText({ name: 'Eiche massiv', nameEn: 'Solid oak' }, 'en'), { text: 'Solid oak', lang: 'en', own: true, state: 'inStep', older: false, quote: false })
  assert.deepEqual(pairText({ name: 'MDF', nameEn: 'MDF' }, 'en'), { text: 'MDF', lang: 'en', own: true, state: 'same', older: false, quote: false })
  assert.deepEqual(pairText({ name: 'Eiche massiv' }, 'en'), { text: 'Eiche massiv', lang: 'de', own: false, state: 'untranslated', older: false, quote: false })
  assert.equal(textsOf({ textLanguage: 'de' }, 'de').pair({ name: 'Eiche massiv', nameEn: 'Solid oak' }).text, 'Eiche massiv')
})

test('every text of a project in one list, with both languages and the state', () => {
  const project = {
    id: 'p', name: 'Musterregal', textLanguage: 'de', translations: tr('en', 'name', { text: 'Sample shelf', of: textHash('Musterregal') }),
    assemblies: [{ id: 'a', name: 'Regal', visible: true, boards: [board({ translations: tr('en', 'cutouts[id:c1].purpose', { text: 'Socket', of: textHash('Steckdose') }) })],
      joints: [{ id: 'j', type: 'screw', boardA: 'b1', boardB: 'b1', position: { x: 0, y: 0, z: 0 }, fasteners: [], note: 'vorbohren' }] }],
    customMaterials: [{ id: 'm', name: 'Eiche massiv', nameEn: 'Solid oak' }]
  }
  const rows = listTexts(project)
  const row = (kind, path) => rows.find((r) => r.kind === kind && r.path === path)
  assert.deepEqual(row('project', 'name').texts, { de: 'Musterregal', en: 'Sample shelf' })
  assert.equal(row('project', 'name').state, 'inStep')
  assert.equal(row('board', 'name').state, 'untranslated')
  assert.equal(row('board', 'cutouts[id:c1].purpose').texts.en, 'Socket')
  assert.equal(row('board', 'installation.gaps[0].note').original, 'Lüftung')
  assert.equal(row('joint', 'note').id, 'j')
  assert.equal(row('assembly', 'shortName'), undefined, 'no text, no row')
  assert.deepEqual(row('material', 'name').texts, { de: 'Eiche massiv', en: 'Solid oak' })
  assert.equal(row('material', 'name').pair, true)
})

test('the words loading fills in, in both languages where the project states its language', () => {
  assert.equal(defaultText('step', 'en', 3), 'Step 3')
  const english = withDefaultText('board', board({ name: 'Brett' }), 'en')
  assert.equal(english.name, 'Board')
  // the app's own words, marked so (decision 0427)
  assert.deepEqual(english.translations.de.name, { text: 'Brett', of: textHash('Board'), app: true })
  assert.equal(textState('board', english, 'name', 'en'), 'inStep')
  const german = withDefaultText('board', board({ name: 'Brett' }), 'de')
  assert.equal(german.name, 'Brett')
  assert.equal(german.translations.en.name.text, 'Board')
  assert.equal(withDefaultText('board', board({ name: 'Brett' }), undefined).translations, undefined, 'nothing stated: the German word as before')
})
