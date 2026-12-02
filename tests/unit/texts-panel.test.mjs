// The Texts panel (spec 13 part P4, decision 0442; components/panels/textsPanelModel.ts, the store's confirmManyTexts).
// Known answers on an invented shelf unit "Musterregal" whose texts are German, with entries beside it:
//  - every text of the project and of the entries is a row, with both languages, labelled in the window's language;
//  - the filters are the one rule's (store/textActions listedIn) in either language, and "accepted on a word" the stamp's;
//  - "confirm all shown" confirms what a person can confirm and may change here, says how many of each file, and the
//    project's are one undo step; no door has it, and the store refuses anyone but a person;
//  - every field of the project file has words of its own in both languages.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { app, translator } from '../../scripts/lib/app.mjs'

const { panelRows, filteredRows, filterCounts, confirmPlan, fieldLabel, inFilter } = await app('renderer/src/components/panels/textsPanelModel.ts')
const { scratchProjectStore } = await app('renderer/src/store/useProjectStore.ts')
const { PROJECT_ACTIONS } = await app('renderer/src/store/projectActions.ts')
const { withTextSource } = await app('renderer/src/store/textSource.ts')
const { validateProject } = await app('renderer/src/utils/validateProject.ts')
const { textHash, textsOf, TEXT_PATHS, PROJECT_OWNERS } = await app('renderer/src/utils/texts.ts')
const model = await app('renderer/src/design/designModel.ts')

const de = await translator('de')
const en = await translator('en')
const board = (id, name, extra = {}) => ({ id, name, width: 600, height: 720, depth: 18, position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex', ...extra })
const musterregal = () => validateProject({
  id: 'musterregal', name: 'Musterregal', displayUnit: 'mm', language: 'de', textLanguage: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  translations: { en: { name: { text: 'Sample shelf', of: textHash('Musterregal') } } },
  assemblies: [{ id: 'regal', name: 'Regal', visible: true, boards: [
    // a script's translation, not read
    board('sl', 'Seite links', { partNo: 1, translations: { en: { name: { text: 'Left side', of: textHash('Seite links'), unread: 'script' } } } }),
    // older: the German name changed since
    board('sr', 'Seite rechts', { partNo: 2, translations: { en: { name: { text: 'Right side', of: textHash('Seite rechts alt') } } } }),
    // not translated
    board('fb', 'Fachboden', { partNo: 3 })
  ], joints: [{ id: 'j1', type: 'screw', boardA: 'sl', boardB: 'fb', position: { x: 0, y: 0, z: 0 }, fasteners: [], note: 'vorbohren' }] }],
  customMaterials: [{ id: 'cm1', name: 'Eigenplatte', category: 'panel', density: 600, eModul: 3000, bendingStrength: 20, defaultThickness: 18, color: '#ccbbaa' }]
})
const design = () => {
  let d = model.emptyDesign('musterregal')
  const c = { project: musterregal(), at: '2026-12-02', agent: 'person', via: 'script' }
  d = model.applyDesignAction(d, 'addEntry', [{ kind: 'decision', statement: 'Seiten aus Multiplex', status: 'decided', links: [{ kind: 'part', id: 'sl' }] }], c).design
  return model.applyDesignAction(d, 'translateEntry', ['E1', 'en', { statement: 'Sides of multiplex' }], c).design
}
const rowOf = (rows, key) => rows.find((r) => r.key === key)

test('every text of the project and of its entries is a row with both languages, labelled in the window\'s language', () => {
  const p = musterregal()
  const rows = panelRows(p, design(), textsOf(p, 'en'))
  const sl = rowOf(rows, 'p:board:sl:name')
  assert.deepEqual(sl.row.texts, { de: 'Seite links', en: 'Left side' })
  assert.equal(sl.label, 'Regal 1 Left side')
  assert.equal(sl.recordLang, 'en')
  assert.equal(sl.confirmable, true)
  assert.equal(rowOf(rows, 'p:joint:j1:note').label, 'Regal 1 Left side – Regal 3 Fachboden')
  assert.equal(rowOf(rows, 'p:board:fb:name').confirmable, false, 'nothing to confirm where there is no translation')
  assert.equal(rowOf(rows, 'p:material:cm1:pair:name').row.pair, true)
  const e1 = rowOf(rows, 'e:entry:E1:statement')
  assert.equal(e1.file, 'entries')
  assert.equal(e1.row.record.unread, 'script')
  // in the German window the same rows, labelled in German
  assert.equal(rowOf(panelRows(p, design(), textsOf(p, 'de')), 'p:board:sl:name').label, 'Regal 1 Seite links')
})

test('the filters are the one rule\'s, in either language; "accepted on a word" is the stamp\'s', () => {
  const p = musterregal()
  const rows = panelRows(p, design(), textsOf(p, 'de'))
  const keys = (f, kind = null) => filteredRows(rows, f, kind).map((r) => r.key)
  assert.deepEqual(keys('unread'), ['p:board:sl:name', 'e:entry:E1:statement'])
  assert.deepEqual(keys('older'), ['p:board:sr:name'])
  assert.ok(keys('missing').includes('p:board:fb:name'))
  assert.ok(keys('missing').includes('p:joint:j1:note'))
  assert.deepEqual(keys('unread', 'entry'), ['e:entry:E1:statement'])
  assert.equal(filterCounts(rows, null).all, rows.length)
  assert.deepEqual(keys('byWord'), [])
  // a script's word: the two it accepted are no longer "not read", and stand under their own filter
  const s = scratchProjectStore(p)
  withTextSource({ writer: 'script' }, () => s.getState().acceptByWord('all', { by: 'the owner', at: '2026-12-02', wording: 'All accepted.' }))
  const q = s.getState().project
  const after = panelRows(q, null, textsOf(q, 'de'))
  assert.deepEqual(filteredRows(after, 'byWord', null).map((r) => r.key), ['p:board:sl:name'])
  assert.ok(!inFilter(rowOf(after, 'p:board:sl:name'), 'unread'))
  assert.equal(rowOf(after, 'p:board:sl:name').confirmable, true, 'a person may still read it and confirm it')
})

test('"confirm all shown" confirms what may change here, says how many of each file, and is one undo step', () => {
  const p = musterregal()
  const rows = panelRows(p, design(), textsOf(p, 'de'))
  const shown = filteredRows(rows, 'all', null)
  const plan = confirmPlan(shown, () => true)
  assert.deepEqual(plan.counts, { project: 2, entries: 1, notHere: 0 })
  assert.deepEqual(plan.project, [{ target: { board: 'sl' }, paths: ['name'] }, { target: { board: 'sr' }, paths: ['name'] }])
  assert.deepEqual(plan.entries, [{ target: 'E1', lang: 'en', paths: ['statement'] }])
  // what the workspace shown may not change is said, not confirmed
  assert.deepEqual(confirmPlan(shown, (r) => r.file === 'entries').counts, { project: 0, entries: 1, notHere: 2 })

  const s = scratchProjectStore(p)
  const steps = s.temporal.getState().pastStates.length
  assert.ok(s.getState().confirmManyTexts(plan.project))
  assert.equal(s.temporal.getState().pastStates.length, steps + 1, 'one undo step')
  const q = s.getState().project
  const after = panelRows(q, null, textsOf(q, 'de'))
  assert.deepEqual(filteredRows(after, 'unread', null), [])
  assert.deepEqual(filteredRows(after, 'older', null), [])
  // a person's in the window only: no door has it, and the store refuses a door's writer
  assert.equal('confirmManyTexts' in PROJECT_ACTIONS, false)
  const t = scratchProjectStore(musterregal())
  assert.equal(withTextSource({ writer: 'script' }, () => t.getState().confirmManyTexts(plan.project)), false)
  assert.equal(t.getState().project.assemblies[0].boards[0].translations.en.name.unread, 'script')
})

test('every field of the project file and of the entries has words of its own in both languages', () => {
  // an entry's field is named by the entries' own words (design/DesignTranslations textLabel), handed in
  const words = () => (path) => `entry field ${path}`
  for (const kind of PROJECT_OWNERS) {
    for (const pattern of TEXT_PATHS[kind]) {
      // a path of the pattern: a place in a list, an id, a key of a map
      const path = pattern.replace(/\[i\]/g, '[1]').replace(/\[id\]/g, '[id:c1]').replace('<role>', 'visible').replace('<id>', 'm1').replace('<side>', '-y')
      for (const t of [de, en]) {
        const label = fieldLabel({ kind, path, row: { pattern, pair: false } }, t, words(t))
        assert.notEqual(label, path, `${kind} ${pattern}`)
        assert.doesNotMatch(label, /texts\.panel|\{\{/, `${kind} ${pattern}: ${label}`)
      }
    }
  }
  assert.equal(fieldLabel({ kind: 'roomElement', path: 'width.history[1].reason', row: { pattern: 'width.history[i].reason', pair: false } }, de, words(de)), 'Breite · Verlauf 2 · Grund')
  assert.equal(fieldLabel({ kind: 'board', path: 'cutouts[id:c1].purpose', row: { pattern: 'cutouts[id].purpose', pair: false } }, en, words(en)), 'Cut-out c1 · purpose')
  assert.equal(fieldLabel({ kind: 'entry', path: 'history[1].reason', row: { pattern: 'history[i].reason', pair: false } }, de, words(de)), 'entry field history[1].reason')
})
