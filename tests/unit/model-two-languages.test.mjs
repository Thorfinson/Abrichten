// The model view and its editors in German and English (spec 13, part P3b; decision 0424). Known answers on an invented
// shelf "Musterregal", its texts written in German, some in English beside them:
//  - a part label's word is one rule: the word the window and the prints show (utils/partLabel shortNameIn) is the word
//    the store keeps unique in that language (store/textActions shortWordIn) — also where the field holds a short word
//    of its own and the name stands in the other language; renaming in a language keeps that language's labels.
import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { app } from '../../scripts/lib/app.mjs'

const { useProjectStore } = await app('renderer/src/store/useProjectStore.ts')
const { setDesignLockedNotice } = await app('renderer/src/store/designLock.ts')
const { shortWordIn, textsRefusal } = await app('renderer/src/store/textActions.ts')
const { textHash, textsOf } = await app('renderer/src/utils/texts.ts')
const { shortNameIn, partLabelsIn } = await app('renderer/src/utils/partLabel.ts')

const store = () => useProjectStore.getState()
setDesignLockedNotice(() => {})
const inStep = (text, original) => ({ text, of: textHash(original) })

const board = (id, name, partNo, extra = {}) => ({ id, name, partNo, width: 18, height: 720, depth: 300, position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 },
  materialId: 'multiplex-birke', color: '#d2b48c', ...extra })

/**
 * "Musterregal", German in its fields: a shelf whose short word "Regal" is the field's own and whose name has its English
 * ("Shelf left" — its English label word is "Shelf"), a cabinet named in both languages, a plinth only in German below
 * the shelf. Its project name has its English; a grade's source too.
 */
const musterregal = () => ({
  formatVersion: 2, id: 'mr', name: 'Musterregal', displayUnit: 'mm', language: 'de', textLanguage: 'de',
  createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  materialGrades: { fichte: { strengthClass: 'C24', source: 'Händler, visuell' } },
  assemblies: [
    { id: 'a1', name: 'Regal links', shortName: 'Regal', visible: true, joints: [], translations: { en: { name: inStep('Shelf left', 'Regal links') } },
      boards: [board('b1', 'Seite links', 1, { translations: { en: { name: { ...inStep('Left side', 'Seite links'), unread: 'script' } } } }), board('b2', 'Boden', 2)] },
    { id: 'a2', name: 'Schrank', visible: true, joints: [], translations: { en: { name: inStep('Cabinet', 'Schrank') } }, boards: [board('c1', 'Tür', 1)] },
    { id: 'a3', name: 'Sockel unten', parentId: 'a1', visible: true, joints: [], boards: [board('s1', 'Blende', 1)] }
  ],
  translations: { en: { name: inStep('Sample shelf', 'Musterregal'), 'materialGrades.fichte.source': inStep('Dealer, by eye', 'Händler, visuell') } }
})

beforeEach(() => { store().loadProject(musterregal()) })
const asm = (id) => store().project.assemblies.find((a) => a.id === id)

test('a label\'s word is one rule: the store keeps unique the word the window shows, in each language', () => {
  const p = store().project
  for (const lang of ['de', 'en']) {
    for (const a of p.assemblies) assert.equal(shortWordIn(a, lang, 'de'), shortNameIn(a, textsOf(p, lang)), `${a.id} in ${lang}`)
  }
  // the shelf's own short word is German; its name has its English: in English its word is the English name's
  assert.equal(shortNameIn(asm('a1'), textsOf(p, 'de')), 'Regal')
  assert.equal(shortNameIn(asm('a1'), textsOf(p, 'en')), 'Shelf')
  assert.deepEqual([...partLabelsIn(p.assemblies, textsOf(p, 'en'))].slice(0, 2), [['b1', 'Shelf 1'], ['b2', 'Shelf 2']])
  // so the cabinet may not take "shelf" in English, though "Regal" is the shelf's word in German only
  const refused = textsRefusal(p, { assembly: 'a2' }, 'en', { shortName: 'shelf' })
  assert.deepEqual(refused, { why: 'wordTaken', word: 'shelf' })
  assert.equal(store().setTexts({ assembly: 'a2' }, 'en', { shortName: 'shelf' }), false)
  assert.equal(store().setTexts({ assembly: 'a2' }, 'en', { shortName: 'Rack' }), true)
  assert.equal(shortNameIn(asm('a2'), textsOf(store().project, 'en')), 'Rack')
  assert.equal(shortNameIn(asm('a2'), textsOf(store().project, 'de')), 'Schrank', 'the German word stays')
})

test('renaming in English keeps the English labels, also where the field has a short word of its own', () => {
  assert.equal(store().setTexts({ assembly: 'a1' }, 'en', { name: 'Bookcase left' }), true)
  const a1 = asm('a1')
  assert.equal(a1.name, 'Regal links', 'the German name stays')
  assert.equal(a1.shortName, 'Regal', 'the German word stays')
  assert.equal(shortNameIn(a1, textsOf(store().project, 'en')), 'Shelf', '"Shelf 1" stays written on the part')
  assert.equal(shortNameIn(a1, textsOf(store().project, 'de')), 'Regal')
})
