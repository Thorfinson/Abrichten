// Every text in German and English, as the window shows it and a print says it (spec 13; decisions 0420, 0431): the
// display primitives on the one rule of utils/texts.ts. Known answers on an invented shelf "Musterregal", its texts
// written in German, some of them in English beside them:
//  - a part's chip and label through the resolver (utils/partRef, utils/partLabel): the label's word follows the
//    language and the number stays ("Regal 2" / "Shelf 2"); a name without English stands in German, with its tag
//    where it is plain text; the order of a list is the same in both languages; a project that states no language
//    reads as before;
//  - the marks of a text (utils/textMarks): one per state — not translated, older, both changed, not read, the
//    translation of a quote —, each in its colour; the plain form with its tag and "†";
//  - a print in one language: its tags [DE]/[EN] and "†", counted once per text, its head line and foot note in the
//    print's words; printText is its pieces joined;
//  - the window drawn: useTexts in the window's language, a text with its marks (ShownText), the marks' key, the text
//    field (TextField) and what a commit writes, the output language and its switch (outputWords, OutputFrame).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { app } from './tsx-loader.mjs'
import { translator } from '../../scripts/lib/app.mjs'

// the window the project store reports its state to: nothing of it is used here
globalThis.document ??= { querySelector: () => null }
globalThis.window ??= { location: { search: '' }, document: globalThis.document, addEventListener() {}, removeEventListener() {} }

const { textHash, textsOf, printText, printedText, TEXT_LANGS } = await app('renderer/src/utils/texts.ts')
const { partRefs, sortedPartIds } = await app('renderer/src/utils/partRef.ts')
const { partLabel, partLabelsIn, shortNameIn, doubledWords, doubledWordsIn } = await app('renderer/src/utils/partLabel.ts')
const M = await app('renderer/src/utils/textMarks.ts')
const { STATE_CLASSES, knownClass } = await app('renderer/src/utils/stateColors.ts')
const { useProjectStore } = await app('renderer/src/store/useProjectStore.ts')
const { default: i18n } = await app('renderer/src/i18n/index.ts')
const { useTexts, useWindowLang, targetKind, storeTextActions } = await app('renderer/src/hooks/useTexts.ts')
const { ShownText, TextMarkKey } = await app('renderer/src/components/ui/ShownText.tsx')
const { TextField, textFieldModel, commitText } = await app('renderer/src/components/ui/TextField.tsx')
const { useOutputLanguage, outputLang, outputT } = await app('renderer/src/components/manufacturing/outputWords.ts')
const { OutputLanguageSwitch } = await app('renderer/src/components/manufacturing/OutputLanguageSwitch.tsx')
const { createElement } = await import('react')
const { renderToStaticMarkup } = await import('react-dom/server')

const tDe = await translator('de'), tEn = await translator('en')
const inStep = (text, original) => ({ text, of: textHash(original) })
/** Drawn into markup on the server, a store's hook reads the store's first state (zustand's server snapshot): this
 *  makes that the state as it is now, as the window reads it */
const asDrawn = () => { for (const store of [useProjectStore, useOutputLanguage]) Object.assign(store.getInitialState(), store.getState()) }

/** A part of the invented shelf */
const board = (id, name, partNo, extra = {}) => ({ id, name, partNo, width: 18, height: 720, depth: 300, position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 },
  materialId: 'multiplex-birke', color: '#d2b48c', ...extra })

/**
 * "Musterregal", German in its fields: an assembly with its short word in both languages, one with its name only in
 * both (its English word is the first of its English name), one only in German, and one whose English word is the same
 * as the first's. Its parts: a name in step, one a script wrote and no person read, one only in German, one whose
 * German changed after its English was made, one where both changed, one with a quote (where its weight comes from).
 */
function musterregal(textLanguage = 'de') {
  return {
    formatVersion: 2, id: 'mr', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
    ...(textLanguage ? { textLanguage } : {}),
    assemblies: [
      { id: 'a1', name: 'Regal links', shortName: 'Regal', visible: true, joints: [], translations: { en: { name: inStep('Shelf left', 'Regal links'), shortName: inStep('Shelf', 'Regal') } }, boards: [
        board('b1', 'Seite links', 1, { translations: { en: { name: inStep('Side left', 'Seite links') } } }),
        board('b2', 'Boden', 2, { translations: { en: { name: { ...inStep('Bottom', 'Boden'), unread: 'script' } } } }),
        board('b3', 'Rückwand', 3),
        board('b4', 'Fachboden lang', 4, { translations: { en: { name: inStep('Shelf board', 'Fachboden') } } }),
        board('b5', 'Deckel neu', 5, { translations: { en: { name: { ...inStep('Top lid', 'Deckel'), ahead: true } } } }),
        board('b6', 'Sockel', 6, { weightBasis: { source: 'Datenblatt S. 3' }, translations: { en: { name: inStep('Plinth', 'Sockel'), 'weightBasis.source': inStep('Data sheet p. 3', 'Datenblatt S. 3') } } })
      ] },
      { id: 'a2', name: 'Kommode', visible: true, joints: [], translations: { en: { name: inStep('Chest of drawers', 'Kommode') } }, boards: [board('k1', 'Front', 1)] },
      { id: 'a3', name: 'Unterbau', visible: true, joints: [], boards: [board('u1', 'Riegel', 1)] },
      { id: 'a4', name: 'Regalfach oben', visible: true, joints: [], translations: { en: { name: inStep('Shelf compartment', 'Regalfach oben') } }, boards: [board('f1', 'Brett', 1)] }
    ]
  }
}

const P = musterregal()
const A = P.assemblies
const b = (id) => A.flatMap((a) => a.boards).find((x) => x.id === id)
const draw = (el) => renderToStaticMarkup(el)

// ── A part's chip and label ──────────────────────────────────────────────────────

test('a part\'s label follows the language and keeps its number; a name without English stands in German with its tag', () => {
  const inDe = partRefs(A, textsOf(P, 'de')), inEn = partRefs(A, textsOf(P, 'en'))
  assert.equal(inDe.get('b1').label, 'Regal 1')
  assert.equal(inEn.get('b1').label, 'Shelf 1', 'the short word in English')
  assert.equal(inEn.get('k1').label, 'Chest 1', 'no English short word: the first word of the English name')
  assert.equal(inEn.get('u1').label, 'Unterbau 1', 'no English at all: the word as stored, with no tag (it is written on the part)')
  assert.equal(inEn.get('b1').title, 'Shelf 1 Side left')
  assert.equal(inDe.get('b1').title, 'Regal 1 Seite links')
  assert.equal(inEn.get('b3').name, 'Rückwand')
  assert.equal(inEn.get('b3').title, 'Shelf 3 Rückwand [DE]', 'plain text: the other language with its tag')
  assert.equal(inEn.get('b2').title, 'Shelf 2 Bottom†', 'what a script wrote and no person read carries "†"')
  assert.equal(inEn.get('b3').shown.own, false)
  assert.equal(partRefs(A, textsOf(P, 'en')), inEn, 'worked out once per version of the parts and language')
  assert.notEqual(inDe, inEn)
  // the order of a list is the fields' order: the same in both languages
  assert.deepEqual(sortedPartIds(A, ['k1', 'b3', 'u1', 'b1', 'f1']), ['k1', 'b1', 'b3', 'f1', 'u1'])
})

test('labels in a language, and the short words two assemblies share in that language only', () => {
  const en = textsOf(P, 'en')
  assert.deepEqual([...partLabelsIn(A, en)].slice(0, 3), [['b1', 'Shelf 1'], ['b2', 'Shelf 2'], ['b3', 'Shelf 3']])
  assert.equal(shortNameIn(A[3], en), 'Shelf')
  assert.equal(shortNameIn(A[0], textsOf(P, 'de')), 'Regal')
  assert.deepEqual(doubledWords(A), [], 'in German "Regal" and "Regalfach" differ')
  assert.deepEqual(doubledWordsIn(A, en), ['Shelf'], 'in English both are "Shelf"')
})

test('a project that states no language for its texts reads as before: stored labels and names, no tags', () => {
  const plain = musterregal(null)
  const refs = partRefs(plain.assemblies, textsOf(plain, 'en'))
  assert.equal(refs.get('b1').label, partLabel(plain.assemblies[0], plain.assemblies[0].boards[0]))
  assert.equal(refs.get('b1').title, 'Regal 1 Seite links')
  assert.equal(refs.get('b3').title, 'Regal 3 Rückwand')
})

// ── The marks of a text ──────────────────────────────────────────────────────────

test('one mark per state, each in its colour: not translated, older, both changed, not read, a quote\'s translation', () => {
  const en = textsOf(P, 'en'), de = textsOf(P, 'de')
  const marks = (tx, id, path = 'name') => M.textMarksOf(tx, 'board', b(id), path).marks
  assert.deepEqual(marks(en, 'b1'), [], 'in step')
  assert.deepEqual(marks(en, 'b3'), ['other'], 'only in German')
  assert.deepEqual(marks(en, 'b4'), ['older'], 'the German changed after the English was made')
  assert.deepEqual(marks(de, 'b4'), [], 'the German is the newer side')
  assert.deepEqual(marks(en, 'b5'), ['changed'], 'both changed since they were in step')
  assert.deepEqual(marks(de, 'b5'), ['changed'])
  assert.deepEqual(marks(en, 'b2'), ['unread'])
  assert.deepEqual(marks(en, 'b6', 'weightBasis.source'), ['quote'], 'the English is the translation of the quote')
  assert.deepEqual(marks(de, 'b6', 'weightBasis.source'), [], 'the quote itself')
  const plain = musterregal(null)
  assert.deepEqual(M.textMarksOf(textsOf(plain, 'en'), 'board', plain.assemblies[0].boards[2], 'name').marks, [], 'nothing stated: no mark')
  // the palette's colours (decision 0181) and the estimated look (decision 0364); a missing translation is no state
  assert.deepEqual([...M.TEXT_MARKS], ['other', 'older', 'changed', 'unread', 'quote'])
  assert.equal(M.textMarkClass('older'), STATE_CLASSES.warning.soft)
  assert.equal(M.textMarkClass('changed'), STATE_CLASSES.unknown.soft)
  assert.equal(M.textMarkClass('unread'), knownClass('estimated'))
  assert.equal(M.TEXT_MARK_STATE.other, null)
  // the words of each mark, in the window's words
  assert.deepEqual(M.textMarkWords('other', en.shown('board', b('b3'), 'name'), 'de', tEn), { label: 'DE', title: 'Not translated: the text in the other language (DE) stands here.' })
  assert.deepEqual(M.textMarkWords('older', en.shown('board', b('b4'), 'name'), 'de', tEn).label, 'older than DE')
  assert.deepEqual(M.textMarkWords('unread', en.shown('board', b('b2'), 'name'), 'de', tDe), { label: '†', title: 'Von einem Skript eingetragen, von keiner Person gelesen.' })
  assert.deepEqual(M.textMarkKeyWords(tDe, 'en').map((k) => k.words), ['EN nicht übersetzt', 'älter als EN', 'beide geändert', '† von keiner Person gelesen', 'Übersetzung eines Zitats'])
})

test('where only plain text fits a text carries its tag and its "†"', () => {
  const en = textsOf(P, 'en')
  assert.equal(M.plainShown(en.shown('board', b('b3'), 'name')), 'Rückwand [DE]')
  assert.equal(M.plainShown(en.shown('board', b('b2'), 'name')), 'Bottom†')
  assert.equal(M.plainShown(en.shown('board', b('b1'), 'name')), 'Side left')
  assert.equal(M.plainShown(en.shown('board', b('b4'), 'name')), 'Shelf board', 'the window shows its own side, marked older where a mark can stand')
})

// ── A print in one language ──────────────────────────────────────────────────────

test('a print says each text in its language: [DE]/[EN] where it has none or is the older side, "†" where no person read it', () => {
  const en = M.printTextsOf(P, 'en'), de = M.printTextsOf(P, 'de')
  assert.equal(en('board', b('b1'), 'name'), 'Side left')
  assert.equal(en('board', b('b3'), 'name'), 'Rückwand [DE]')
  assert.equal(en('board', b('b4'), 'name'), 'Fachboden lang [DE]', 'the English is older: the newer German with its tag')
  assert.equal(en('board', b('b2'), 'name'), 'Bottom†')
  assert.equal(de('board', b('b2'), 'name'), 'Boden')
  assert.equal(de('board', b('b5'), 'name'), 'Deckel neu', 'both changed: the field\'s text in its own language as it is')
  assert.equal(en('board', b('b5'), 'name'), 'Deckel neu [DE]', 'and in the other with its tag')
  assert.equal(en.print('board', b('b3'), 'name'), 'Rückwand [DE]', 'the call and .print are one')
  // counted once per text, however often it is printed
  en('board', b('b3'), 'name')
  assert.deepEqual(en.tally(), { lang: 'en', stated: true, tagged: 3, unread: 1 })
  assert.deepEqual(de.tally(), { lang: 'de', stated: true, tagged: 0, unread: 0 })
  // what stands is the window's reading still
  assert.equal(en.shown('board', b('b4'), 'name').text, 'Shelf board')
  // a name kept as two fields (a material, a hardware item): its tag where its language has none, counted once
  const oak = { name: 'Eiche', nameEn: 'Oak' }, ash = { name: 'Esche', nameEn: '' }
  assert.equal(en.printPair(oak), 'Oak')
  assert.equal(de.printPair(oak), 'Eiche')
  assert.equal(en.printPair(ash), 'Esche [DE]')
  en.printPair(ash)
  assert.equal(en.tally().tagged, 4)
  const plain = musterregal(null)
  const p = M.printTextsOf(plain, 'en')
  assert.equal(p('board', plain.assemblies[0].boards[2], 'name'), 'Rückwand')
  assert.deepEqual(p.tally(), { lang: 'en', stated: false, tagged: 0, unread: 0 })
})

test('a print\'s head line says the language of its texts and what it marked; its foot note what "†" means', () => {
  const en = M.printTextsOf(P, 'en')
  for (const id of ['b1', 'b2', 'b3', 'b4']) en('board', b(id), 'name')
  assert.equal(M.printTextsLine(en.tally(), tEn), 'Texts in English · 2 in the other language [DE] · 1 not read by a person (†)')
  assert.equal(M.printTextsFoot(en.tally(), tEn), '† Entered by a script or the assistant and not read by a person.')
  const de = M.printTextsOf(P, 'de')
  de('board', b('b1'), 'name')
  assert.equal(M.printTextsLine(de.tally(), tDe), 'Texte auf Deutsch')
  assert.equal(M.printTextsFoot(de.tally(), tDe), null)
  const deEn = M.printTextsOf(P, 'de')
  deEn('board', b('k1'), 'name')
  assert.equal(M.printTextsLine({ lang: 'de', stated: true, tagged: 2, unread: 3 }, tDe), 'Texte auf Deutsch · 2 in der anderen Sprache [EN] · 3 von keiner Person gelesen (†)')
  assert.equal(M.printTextsLine(M.printTextsOf(musterregal(null), 'de').tally(), tDe), null, 'no language stated: no line about it')
})

test('printText is its pieces joined, for every state, in both languages', () => {
  const owners = A.flatMap((a) => [['assembly', a], ...a.boards.map((x) => ['board', x])])
  let n = 0
  for (const proj of [P, musterregal('en'), musterregal(null)]) {
    for (const [kind, owner] of owners) {
      for (const path of ['name', 'shortName', 'weightBasis.source']) {
        for (const lang of TEXT_LANGS) {
          const p = printedText(kind, owner, path, lang, proj.textLanguage)
          const joined = p.text ? `${p.text}${p.unread ? '†' : ''}${p.tag ? ` [${p.tag.toUpperCase()}]` : ''}` : ''
          assert.equal(printText(kind, owner, path, lang, proj.textLanguage), joined)
          n++
        }
      }
    }
  }
  assert.ok(n > 100)
})

// ── In the window ────────────────────────────────────────────────────────────────

/** Draws an element with the project in the store and the window in a language */
async function inWindow(lang, project, el) {
  useProjectStore.getState().loadProject(structuredClone(project))
  await i18n.changeLanguage(lang)
  asDrawn()
  return draw(el)
}

test('useTexts reads the project\'s texts in the window\'s language', async () => {
  const probe = () => {
    const tx = useTexts()
    const deTx = useTexts('de')
    const p = useProjectStore.getState().project
    const part = p.assemblies[0].boards[2]
    return createElement('p', null, `${useWindowLang()}|${tx.lang}|${tx.textLanguage}|${tx('board', p.assemblies[0].boards[0], 'name')}|${tx.shown('board', part, 'name').own}|${deTx('board', p.assemblies[0].boards[0], 'name')}`)
  }
  assert.equal(await inWindow('en', P, createElement(probe)), '<p>en|en|de|Side left|false|Seite links</p>')
  assert.equal(await inWindow('de', P, createElement(probe)), '<p>de|de|de|Seite links|true|Seite links</p>')
})

test('a text is drawn with its marks; the marks\' key names each', async () => {
  const p = () => useProjectStore.getState().project
  const part = (id) => p().assemblies[0].boards.find((x) => x.id === id)
  const html = await inWindow('en', P, createElement(() => createElement('div', null,
    createElement(ShownText, { kind: 'board', owner: part('b3'), path: 'name', testId: 'other' }),
    createElement(ShownText, { kind: 'board', owner: part('b4'), path: 'name', testId: 'older' }),
    createElement(ShownText, { kind: 'board', owner: part('b2'), path: 'name', testId: 'unread' }),
    createElement(ShownText, { kind: 'board', owner: part('b1'), path: 'name', testId: 'plain' }))))
  assert.match(html, /data-testid="other" data-text-lang="de" data-text-state="untranslated"><span class="text-chrome-muted" lang="de">Rückwand<\/span><span class="[^"]*" title="Not translated: the text in the other language \(DE\) stands here." data-text-mark="other">DE<\/span>/)
  assert.match(html, /data-testid="older"[^>]*><span class="" lang="en">Shelf board<\/span><span class="[^"]*text-state-warning-soft" title="The DE text was changed after this one was written: this one is the older." data-text-mark="older">older than DE<\/span>/)
  assert.match(html, /data-testid="unread"[^>]*data-known="estimated"><span class="text-state-warning-soft" lang="en">Bottom<\/span><span class="[^"]*" title="Entered by a script, not read by a person." data-text-mark="unread"><span aria-hidden="true">†<\/span>/)
  assert.match(html, /data-testid="plain"[^>]*><span class="" lang="en">Side left<\/span><\/span>/)
  // read in English (an output's language) in a German window: the mark names the language beside the one it is in
  const shownEn = textsOf(P, 'en').shown('board', b('b4'), 'name')
  const inDe = await inWindow('de', P, createElement(ShownText, { shown: shownEn, base: 'de' }))
  assert.match(inDe, />älter als DE</)
  const key = await inWindow('de', P, createElement(TextMarkKey))
  assert.equal(key.match(/data-text-mark="/g).length, 5)
  assert.match(key, /Texte: .*EN nicht übersetzt.*älter als EN.*beide geändert.*† von keiner Person gelesen.*Übersetzung eines Zitats/)
})

test('a text field edits the window\'s language; without a text there it shows the other\'s greyed with "DE · not translated"', async () => {
  const en = textFieldModel('board', b('b3'), 'name', 'en', 'de')
  assert.deepEqual({ value: en.value, standIn: en.standIn, other: en.other, base: en.base, stated: en.stated, otherValue: en.otherValue }, { value: '', standIn: 'Rückwand', other: 'de', base: 'de', stated: true, otherValue: 'Rückwand' })
  const older = textFieldModel('board', b('b4'), 'name', 'en', 'de')
  assert.deepEqual([older.value, older.marks, older.confirmable], ['Shelf board', ['older'], true])
  assert.equal(textFieldModel('board', b('b2'), 'name', 'de', 'de').confirmable, true, 'what a script wrote is confirmed in either language')
  assert.equal(textFieldModel('board', b('b1'), 'name', 'en', 'de').confirmable, false)
  assert.equal(textFieldModel('board', b('b3'), 'name', 'en', undefined).stated, false)
  assert.equal(targetKind({ board: 'b3' }), 'board')
  assert.equal(targetKind({ project: true }), 'project')
  // part P1 of spec 13 brought the store's text actions: the adapter finds them under the names the field calls
  const found = storeTextActions()
  assert.ok(found, 'the store has its text actions')
  assert.deepEqual(['setTexts', 'setTextLanguage', 'confirmTexts'].map((k) => typeof found[k]), ['function', 'function', 'function'])

  const actions = { calls: [], setTexts(...a) { this.calls.push(['setTexts', ...a]) }, setTextLanguage(l) { this.calls.push(['setTextLanguage', l]) }, confirmTexts(...a) { this.calls.push(['confirmTexts', ...a]) } }
  const field = (props) => createElement(TextField, { target: { board: 'b3' }, path: 'name', label: 'Name', onPlain: () => {}, ...props })
  const html = await inWindow('en', P, createElement(() => field({ owner: useProjectStore.getState().project.assemblies[0].boards[2], actions })))
  assert.match(html, /<input[^>]*placeholder="Rückwand"[^>]*value=""/)
  assert.match(html, /DE · not translated/)
  assert.match(html, /aria-expanded="false"[^>]*>DE<\/button>/, 'the chip of the other language')
  const without = await inWindow('en', P, createElement(() => field({ owner: useProjectStore.getState().project.assemblies[0].boards[2], actions: null })))
  assert.doesNotMatch(without, /aria-expanded/, 'without the store\'s text actions there is no other language to open')
  const older2 = await inWindow('en', P, createElement(() => field({ owner: useProjectStore.getState().project.assemblies[0].boards[3], actions })))
  assert.match(older2, /value="Shelf board"/)
  assert.match(older2, /older than DE.*Read, says the same/)
})

test('a commit writes the window\'s language through the store\'s setTexts; with no language stated, the field as before', () => {
  const calls = []
  const actions = { setTexts: (...a) => calls.push(['setTexts', ...a]), setTextLanguage: (l) => calls.push(['setTextLanguage', l]), confirmTexts: (...a) => calls.push(['confirmTexts', ...a]) }
  const plain = []
  const w = { target: { board: 'b3' }, path: 'name', actions, onPlain: (t) => plain.push(t) }
  const m = textFieldModel('board', b('b3'), 'name', 'en', 'de')
  assert.equal(commitText(m, 'en', 'Back panel', w), 'texts')
  assert.equal(commitText(m, 'de', 'Rückwand neu', w), 'texts')
  assert.equal(commitText(m, 'en', '  ', w), 'texts')
  assert.deepEqual(calls, [['setTexts', { board: 'b3' }, 'en', { name: 'Back panel' }], ['setTexts', { board: 'b3' }, 'de', { name: 'Rückwand neu' }], ['setTexts', { board: 'b3' }, 'en', { name: null }]])
  assert.equal(commitText(m, 'en', ' ', { ...w, required: true }), 'none', 'a name is not taken away')
  // no language stated: the editor's own action, in the field's language only
  const unstated = textFieldModel('board', b('b3'), 'name', 'en', undefined)
  assert.equal(commitText(unstated, 'en', 'Rückwand 2', w), 'plain')
  assert.deepEqual(plain, ['Rückwand 2'])
  // a store without text actions: the field's own language through the editor's action, the other not at all
  assert.equal(commitText(m, 'de', 'Rückwand 3', { ...w, actions: null }), 'plain')
  assert.equal(commitText(m, 'en', 'Back', { ...w, actions: null }), 'none')
  assert.deepEqual(plain, ['Rückwand 2', 'Rückwand 3'])
})

test('the outputs\' language is the window\'s until one is chosen, one for every output, and the switch says which', async () => {
  useOutputLanguage.getState().set(null)
  assert.equal(outputLang('de'), 'de')
  assert.equal(outputLang('en'), 'en')
  let html = await inWindow('de', P, createElement(OutputLanguageSwitch))
  assert.match(html, /data-testid="output-language" data-lang="de"/)
  assert.match(html, /aria-pressed="true"[^>]*>Deutsch<\/button>/)
  assert.match(html, /aria-pressed="false"[^>]*>English<\/button>/)
  assert.match(html, /Sprache/)
  useOutputLanguage.getState().set('en')
  assert.equal(outputLang('de'), 'en')
  html = await inWindow('de', P, createElement(OutputLanguageSwitch))
  assert.match(html, /data-lang="en"/)
  assert.match(html, /aria-pressed="true"[^>]*>English<\/button>/)
  assert.equal(outputT('en')('texts.print.head', { language: 'English' }), 'Texts in English')
  assert.equal(outputT('de')('texts.print.head', { language: 'Deutsch' }), 'Texte auf Deutsch')
  useOutputLanguage.getState().set(null)
})
