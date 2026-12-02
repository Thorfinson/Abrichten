// The model view and its editors in German and English (spec 13, part P3b; decision 0424). Known answers on an invented
// shelf "Musterregal", its texts written in German, some in English beside them:
//  - a part label's word is one rule: the word the window and the prints show (utils/partLabel shortNameIn) is the word
//    the store keeps unique in that language (store/textActions shortWordIn) — also where the field holds a short word
//    of its own and the name stands in the other language; renaming in a language keeps that language's labels;
//  - a path of assemblies, a grade's source, a variant's parts, a saved picture's name and the key dimensions of a bulk
//    edit are said in the reader's language, through the resolver;
//  - the card shows a reason written only in the other language as set;
//  - the model view's files are an area of the text guard (tests/unit/text-guard/model.json).
import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { app } from '../../scripts/lib/app.mjs'

const { useProjectStore } = await app('renderer/src/store/useProjectStore.ts')
const { setDesignLockedNotice } = await app('renderer/src/store/designLock.ts')
const { shortWordIn, textsRefusal } = await app('renderer/src/store/textActions.ts')
const { textHash, textsOf } = await app('renderer/src/utils/texts.ts')
const { shortNameIn, partLabelsIn } = await app('renderer/src/utils/partLabel.ts')
const { assemblyPath, assemblyPathIn } = await app('renderer/src/utils/assemblyTree.ts')
const { gradeText } = await app('renderer/src/utils/materialGrades.ts')
const { summarizeVariant, compareVariants } = await app('renderer/src/utils/variants.ts')
const { pictureCaption, pictureFileName } = await app('renderer/src/components/views3d/realistic/pictureCaption.ts')
const { fieldIsSet } = await app('renderer/src/utils/cardFields.ts')

const store = () => useProjectStore.getState()
setDesignLockedNotice(() => {})
const inStep = (text, original) => ({ text, of: textHash(original) })
const t = (key, v = {}) => (key === 'modelling.grade.unknown' ? 'unknown' : key === 'look.picture.fileWord' ? 'view' : Object.keys(v).length ? `${key} ${JSON.stringify(v)}` : key)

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

test('a path of assemblies in a language: each name as it stands there, with its tag where it has none', () => {
  const p = store().project
  assert.equal(assemblyPath(p.assemblies, 'a3'), 'Regal links › Sockel unten', 'as the file holds it: a record')
  assert.equal(assemblyPathIn(p.assemblies, 'a3', textsOf(p, 'de')), 'Regal links › Sockel unten')
  assert.equal(assemblyPathIn(p.assemblies, 'a3', textsOf(p, 'en')), 'Shelf left › Sockel unten [DE]')
})

test('a grade\'s source is said in the reader\'s language; without one, as the file holds it', () => {
  const p = store().project
  const g = p.materialGrades.fichte
  assert.equal(gradeText(g, t), 'C24 (Händler, visuell)')
  assert.equal(gradeText(g, t, textsOf(p, 'en')('project', p, 'materialGrades.fichte.source')), 'C24 (Dealer, by eye)')
})

test('the variants compared: labels and names in the window\'s language, a name without it with its tag', () => {
  const p = store().project
  const en = summarizeVariant(p, 0, 'en')
  const left = en.parts.find((x) => x.id === 'b1'), bottom = en.parts.find((x) => x.id === 'b2')
  assert.deepEqual([left.label, left.name, left.shown], ['Shelf 1', 'Left side', 'Left side†'])
  assert.deepEqual([bottom.label, bottom.name, bottom.shown], ['Shelf 2', 'Boden', 'Boden [DE]'])
  // two variants of one project read in one language match part by part
  const cmp = compareVariants(en, summarizeVariant(p, 0, 'en'))
  assert.deepEqual([cmp.onlyA.length, cmp.onlyB.length, cmp.changed.length], [0, 0, 0])
  assert.equal(summarizeVariant(p, 0, 'de').parts.find((x) => x.id === 'b1').label, 'Regal 1')
})

test('a saved picture names the project as a print does, in the picture\'s language; its file without a tag', () => {
  const p = store().project
  assert.equal(pictureCaption(p, t, 'en').name, 'Sample shelf')
  assert.equal(pictureCaption(p, t, 'de').name, 'Musterregal')
  const untranslated = { ...p, translations: undefined }
  assert.equal(pictureCaption(untranslated, t, 'en').name, 'Musterregal [DE]', 'the other language\'s name, tagged')
  assert.match(pictureFileName(untranslated, t, 'en'), /^Musterregal_view/, 'a file\'s name carries no tag')
  assert.match(pictureFileName(p, t, 'en'), /^Sample shelf_view/)
})

test('the card shows a reason written only in the other language as set', () => {
  const facts = (b) => ({ board: b, asked: new Set() })
  const plain = board('x', 'Brett', 1)
  assert.equal(fieldIsSet('materialReason', facts(plain)), false)
  assert.equal(fieldIsSet('materialReason', facts({ ...plain, materialReason: 'Reste' })), true)
  assert.equal(fieldIsSet('materialReason', facts({ ...plain, translations: { en: { materialReason: { text: 'Offcuts', of: '' } } } })), true)
})

test('the model view\'s files are an area of the text guard, part P3b', () => {
  const area = JSON.parse(readFileSync(new URL('./text-guard/model.json', import.meta.url), 'utf8'))
  assert.equal(area.part, 'P3b')
  for (const f of ['components/layout/AssemblyDrawer.tsx', 'components/overlays/FloatingPropertiesCard.tsx', 'components/overlays/ContextHUD.tsx',
    'components/panels/JointDialog.tsx', 'components/ui/ContextMenu.tsx', 'components/views3d/realistic/pictureCaption.ts', 'store/useProjectStore.ts']) {
    assert.ok(area.files.includes(f), f)
  }
})
