// The project store's actions on texts in two languages (spec 13 part P1, decision 0422; store/textActions): known answers
// on an invented shelf unit "Musterregal", its texts written in German, as a person in the window writes them:
//  - setTextLanguage states the language of the texts, in its place after the window's language, one undo step; it is
//    refused while a translation reads by it, and allowed in the assembly workspace (it is about the file);
//  - setTexts writes the window's language: the other language beside the field (in step, read), the field itself
//    (the translation then the older side), "the same in both languages"; a name stays a name, a short word one per
//    assembly in each language, renaming keeps the part labels; every write one undo step, `translations` last;
//  - setTextBase and confirmTexts, the latter a person's only;
//  - an object made while the window is in the other language than the project's texts says so (`base`); a copy — a
//    duplicate, a split's pieces, a variant — carries the translations, its added word in both languages;
//  - a translation follows the design lock of its text: a step's in the assembly workspace, a part's not, the project's
//    name's yes, a finish note's no; the store and textLockedIn agree;
//  - a room element and a key dimension read their translations when they are written, and keep them when written
//    again without.
import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { app } from '../../scripts/lib/app.mjs'

const { useProjectStore } = await app('renderer/src/store/useProjectStore.ts')
const { useUIStore } = await app('renderer/src/store/useUIStore.ts')
const { setDesignLockSource, setDesignLockedNotice, textLockedIn } = await app('renderer/src/store/designLock.ts')
const { setWindowLanguageSource, withTextSource } = await app('renderer/src/store/textSource.ts')
const { COPY_WORD, textsHangOnLanguage } = await app('renderer/src/store/textActions.ts')
const { textHash, textState, shownText } = await app('renderer/src/utils/texts.ts')
const { variantCopy } = await app('renderer/src/utils/variantCopy.ts')
const { projectFileContent } = await app('shared/projectFile.ts')
const { validateProject } = await app('renderer/src/utils/validateProject.ts')

const store = () => useProjectStore.getState()
const ui = () => useUIStore.getState()
const past = () => useProjectStore.temporal.getState().pastStates.length
const told = []
setDesignLockedNotice((kind) => told.push(kind))

const v = (value) => ({ value, status: 'measured' })
const board = (id, name, extra = {}) => ({ id, name, width: 600, height: 720, depth: 18, position: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', ...extra })
const wall = (id, name, extra = {}) => ({ id, kind: 'wall', name, position: { x: v(0), y: v(0), z: v(-100) }, width: v(3000), height: v(2500), depth: v(100), facing: '+z', ...extra })
const keyDim = (id, name, extra = {}) => ({ id, name, a: { boardId: 'seite-l', face: '+x' }, b: { boardId: 'seite-r', face: '-x' }, target: 564, ...extra })
/** An invented shelf unit, its texts in German, as the app saves it */
const musterregal = (more = {}) => ({
  id: 'mr7k2p', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  assemblies: [
    { id: 'regal', name: 'Regal links', visible: true, boards: [
      board('seite-l', 'Seite links', { partNo: 1 }),
      board('seite-r', 'Seite rechts', { partNo: 2, position: { x: 582, y: 0, z: 0 } }),
      board('boden', 'Boden', { partNo: 3, width: 564, height: 18, depth: 300, position: { x: 18, y: 0, z: 0 },
        cutouts: [{ id: 'c1', x: 50, z: 50, width: 80, depth: 80, purpose: 'Kabel' }, { id: 'c2', x: 400, z: 50, width: 80, depth: 80, purpose: 'Lüftung' }] })
    ], joints: [{ id: 'j1', type: 'screw', boardA: 'seite-l', boardB: 'boden', position: { x: 0, y: 0, z: 0 }, fasteners: [], note: 'vorbohren' }] },
    { id: 'aufsatz', name: 'Aufsatz oben', visible: true, boards: [board('deckel', 'Deckel', { partNo: 1, height: 18, depth: 300, position: { x: 0, y: 720, z: 0 } })], joints: [] }
  ],
  assemblySteps: [{ id: 's1', title: 'Seiten stellen', boardIds: ['seite-l', 'seite-r'] }],
  room: { elements: [wall('w1', 'Rückwand')] },
  keyDimensions: [keyDim('k1', 'Lichte Weite')],
  roleFinishes: { visible: { kind: 'lacquered', note: 'zweimal lackiert' } },
  ...more
})
const load = (more) => { store().loadProject(musterregal(more)); told.length = 0 }
const asm = (id, p = store().project) => p.assemblies.find((a) => a.id === id)
const part = (id, p = store().project) => p.assemblies.flatMap((a) => a.boards).find((b) => b.id === id)

beforeEach(() => {
  setDesignLockSource(() => useUIStore.getState().workspace)
  ui().setWorkspace('design')
  setWindowLanguageSource(null)
  load()
})

test('the language of the texts is stated in its place, one undo step, and not changed while a translation reads by it', () => {
  const steps = past()
  assert.equal(store().setTextLanguage('de'), true)
  assert.equal(store().project.textLanguage, 'de')
  assert.equal(past(), steps + 1, 'one undo step')
  const keys = Object.keys(JSON.parse(projectFileContent(store().project)))
  assert.equal(keys[keys.indexOf('language') + 1], 'textLanguage', 'it follows the window\'s language in the file')
  // nothing reads by it yet: it may change, and be taken back
  assert.equal(store().setTextLanguage('en'), true)
  assert.equal(store().setTextLanguage(null), true)
  assert.equal(store().project.textLanguage, undefined)
  store().setTextLanguage('de')
  // a translation reads by it now: changing it would swap which side is the written one
  assert.equal(store().setTexts({ board: 'seite-l' }, 'en', { name: 'Left side' }), true)
  assert.equal(textsHangOnLanguage(store().project), true)
  const held = store().project
  assert.equal(store().setTextLanguage('en'), false)
  assert.equal(store().setTextLanguage(null), false)
  assert.equal(store().project, held)
  assert.equal(store().setTextLanguage('de'), true, 'saying it again is no change and no refusal')
  assert.equal(store().project, held)
  // an object whose own language is stated does not hang on it
  load({ textLanguage: 'de', assemblies: musterregal().assemblies.map((a) => a.id === 'aufsatz'
    ? { ...a, translations: { base: 'en', de: { name: { text: 'Aufsatz oben', of: textHash('Top unit') } } }, name: 'Top unit' } : a) })
  assert.equal(textsHangOnLanguage(store().project), false)
  assert.equal(store().setTextLanguage('en'), true)
})

test('a person writes the window\'s language: the other language beside the field, read and in step; the field makes the other older', () => {
  // without a stated language no translation is taken
  assert.equal(store().setTexts({ board: 'seite-l' }, 'en', { name: 'Left side' }), false)
  assert.equal(store().project.assemblies[0].boards[0].translations, undefined)
  store().setTextLanguage('de')
  const steps = past()
  assert.equal(store().setTexts({ board: 'seite-l' }, 'en', { name: 'Left side', 'cutouts[id:c1].purpose': 'x' }), false, 'a path the part does not hold refuses the whole write')
  assert.equal(store().setTexts({ board: 'boden' }, 'en', { name: 'Bottom', 'cutouts[id:c1].purpose': ' Cable ' }), true)
  assert.equal(past(), steps + 1, 'one undo step for the texts of one object')
  const boden = part('boden')
  assert.deepEqual(boden.translations, { en: { name: { text: 'Bottom', of: textHash('Boden') }, 'cutouts[id:c1].purpose': { text: 'Cable', of: textHash('Kabel') } } })
  assert.equal(Object.keys(boden).at(-1), 'translations', 'translations stand last')
  assert.equal(textState('board', boden, 'name', 'de'), 'inStep')
  // the field written in German: the English is the older side now
  store().setTexts({ board: 'boden' }, 'de', { name: 'Boden unten' })
  assert.equal(part('boden').name, 'Boden unten')
  assert.equal(textState('board', part('boden'), 'name', 'de'), 'translationOlder')
  // writing the older side brings both in step again
  store().setTexts({ board: 'boden' }, 'en', { name: 'Bottom shelf' })
  assert.equal(textState('board', part('boden'), 'name', 'de'), 'inStep')
  // the same in both languages; null takes a translation away
  store().setTexts({ board: 'boden' }, 'en', { 'cutouts[id:c2].purpose': { same: true } })
  assert.equal(shownText('board', part('boden'), 'cutouts[id:c2].purpose', 'en', 'de').text, 'Lüftung')
  assert.equal(textState('board', part('boden'), 'cutouts[id:c2].purpose', 'de'), 'same')
  store().setTexts({ board: 'boden' }, 'en', { 'cutouts[id:c1].purpose': null })
  assert.equal(part('boden').translations.en['cutouts[id:c1].purpose'], undefined)
  // a name is never empty in the language it is written in; its translation may go
  assert.equal(store().setTexts({ board: 'boden' }, 'de', { name: '  ' }), false)
  assert.equal(store().setTexts({ step: 's1' }, 'de', { title: null }), false)
  assert.equal(store().setTexts({ project: true }, 'en', { name: 'Sample shelf' }), true)
  assert.equal(store().project.translations.en.name.text, 'Sample shelf')
  assert.equal(Object.keys(store().project).at(-1), 'translations')
  // the file reads back as it was written
  const written = JSON.parse(projectFileContent(store().project))
  assert.equal(projectFileContent(validateProject(structuredClone(written))), projectFileContent(store().project))
})

test('the short word of the part labels stays one assembly\'s in each language, and renaming keeps it in each', () => {
  store().setTextLanguage('de')
  assert.equal(store().setTexts({ assembly: 'aufsatz' }, 'en', { shortName: 'Shelf' }), true)
  // "Shelf" is the English word of the top unit now: the shelf may not take it in English, though it may in German
  assert.equal(store().setTexts({ assembly: 'regal' }, 'en', { shortName: 'shelf' }), false)
  assert.equal(store().setTexts({ assembly: 'regal' }, 'en', { shortName: 'Rack' }), true)
  assert.equal(store().setTexts({ assembly: 'regal' }, 'de', { shortName: 'Aufsatz' }), false, 'the German word of the top unit, from its name')
  // renaming in German keeps the German word of the labels ("Regal 2" stays), as renameAssembly does
  store().setTexts({ assembly: 'regal' }, 'de', { name: 'Bücherregal links' })
  assert.equal(asm('regal').name, 'Bücherregal links')
  assert.equal(asm('regal').shortName, 'Regal')
  // in English the same: the name's first word was the word, it stays
  store().setTexts({ assembly: 'aufsatz' }, 'en', { shortName: '' })
  store().setTexts({ assembly: 'aufsatz' }, 'en', { name: 'Top unit' })
  store().setTexts({ assembly: 'aufsatz' }, 'en', { name: 'Upper unit' })
  assert.equal(shownText('assembly', asm('aufsatz'), 'shortName', 'en', 'de').text, 'Top')
})

test('an object\'s own language is stated and taken back; one that holds translations in it is refused', () => {
  store().setTextLanguage('de')
  assert.equal(store().setTextBase({ board: 'deckel' }, 'en'), true)
  assert.deepEqual(part('deckel').translations, { base: 'en' })
  // its field is English now: writing German writes the translation
  store().setTexts({ board: 'deckel' }, 'de', { name: 'Deckel' })
  assert.equal(part('deckel').translations.de.name.text, 'Deckel')
  assert.equal(store().setTextBase({ board: 'deckel' }, null), false, 'it holds German, which would be its own language')
  assert.equal(store().setTextBase({ board: 'seite-l' }, 'en'), true)
  assert.equal(store().setTextBase({ board: 'seite-l' }, null), true)
  assert.equal(part('seite-l').translations, undefined)
  assert.equal(store().setTextBase({ board: 'nirgends' }, 'en'), false)
})

test('a person confirms what a script wrote: read and in step; the store takes it from no door', () => {
  load({ textLanguage: 'de', assemblies: musterregal().assemblies.map((a) => a.id === 'regal'
    ? { ...a, joints: [{ ...a.joints[0], translations: { en: { note: { text: 'drill first', of: textHash('vorher bohren'), unread: 'script' } } } }] } : a) })
  assert.equal(textState('joint', asm('regal').joints[0], 'note', 'de'), 'translationOlder')
  // through a door the store confirms nothing, whoever asks
  for (const door of ['script', 'assistant']) {
    withTextSource({ writer: door }, () => assert.equal(store().confirmTexts({ joint: 'j1' }, 'en'), false))
  }
  assert.equal(asm('regal').joints[0].translations.en.note.unread, 'script')
  const steps = past()
  assert.equal(store().confirmTexts({ joint: 'j1' }, 'en', ['note']), true)
  assert.deepEqual(asm('regal').joints[0].translations.en.note, { text: 'drill first', of: textHash('vorbohren') })
  assert.equal(past(), steps + 1)
  assert.equal(store().confirmTexts({ joint: 'j1' }, 'en', ['nichts.da']), false, 'a path that is no text')
})

test('an object made while the window is in the other language than the texts says so; one made in it says nothing', () => {
  store().setTextLanguage('de')
  setWindowLanguageSource(() => 'en')
  const made = [
    () => part(store().addBoard('regal', board(undefined, 'Shelf'))),
    () => asm(store().addAssembly('Plinth')),
    () => { const id = store().addJoint('regal', { type: 'glued', boardA: 'seite-r', boardB: 'boden', position: { x: 0, y: 0, z: 0 }, fasteners: [] }); return asm('regal').joints.find((j) => j.id === id) },
    () => { const id = store().addAssemblyStep('Put the bottom in'); return store().project.assemblySteps.find((s) => s.id === id) },
    () => { const id = store().setRoomElement(wall('w2', 'Side wall')); return store().project.room.elements.find((e) => e.id === id) },
    () => { const id = store().setKeyDimension(keyDim('k2', 'Inner height')); return store().project.keyDimensions.find((k) => k.id === id) },
    () => { const id = store().addCustomHardware({ name: 'Knopf', nameEn: 'Knob', category: 'handle', unitPrice: 1 }); return store().project.customHardware.find((h) => h.id === id) }
  ]
  for (const make of made) assert.deepEqual(make().translations, { base: 'en' })
  const id = store().addAssemblyWithBoards('Drawer', [board(undefined, 'Front')])
  assert.deepEqual([asm(id).translations, asm(id).boards[0].translations], [{ base: 'en' }, { base: 'en' }])
  // made in the texts' language, or in a project that states none: nothing added
  setWindowLanguageSource(() => 'de')
  assert.equal(part(store().addBoard('regal', board(undefined, 'Fachboden'))).translations, undefined)
  load()
  setWindowLanguageSource(() => 'en')
  assert.equal(part(store().addBoard('regal', board(undefined, 'Shelf'))).translations, undefined)
  // what a step brings is as it is: an existing step keeps its texts as they are
  load({ textLanguage: 'de' })
  store().setAssemblySteps([...store().project.assemblySteps, { id: 's9', title: 'Fit the top', boardIds: ['deckel'] }])
  assert.deepEqual(store().project.assemblySteps.map((s) => s.translations), [undefined, { base: 'en' }])
})

test('a copy carries its translations, and the word added to its name stands in both languages', () => {
  const translated = (name, en) => ({ translations: { en: { name: { text: en, of: textHash(name) }, 'cutouts[id:c1].purpose': { text: 'Cable', of: textHash('Kabel'), unread: 'script' } } } })
  load({ textLanguage: 'de', assemblies: musterregal().assemblies.map((a) => a.id === 'regal'
    ? { ...a, boards: a.boards.map((b) => (b.id === 'boden' ? { ...b, ...translated('Boden', 'Bottom') } : b)) } : a) })
  const copy = part(store().duplicateBoard('regal', 'boden'))
  assert.equal(copy.name, `Boden${COPY_WORD.de}`)
  assert.deepEqual(copy.translations.en.name, { text: `Bottom${COPY_WORD.en}`, of: textHash(`Boden${COPY_WORD.de}`) })
  assert.equal(textState('board', copy, 'name', 'de'), 'inStep')
  assert.deepEqual(copy.translations.en['cutouts[id:c1].purpose'], { text: 'Cable', of: textHash('Kabel'), unread: 'script' }, 'a mark goes along')
  const [many] = store().duplicateBoards('regal', ['boden'])
  assert.equal(part(many).translations.en.name.text, `Bottom${COPY_WORD.en}`)
  // in a project written in English the copy's word is English
  load({ textLanguage: 'en' })
  assert.equal(part(store().duplicateBoard('regal', 'seite-l')).name, `Seite links${COPY_WORD.en}`)
  // without a stated language as before
  load()
  assert.equal(part(store().duplicateBoard('regal', 'seite-l')).name, 'Seite links (Kopie)')

  // a split: the new piece's name with " (2)" in both languages, a cut-out cut in two under its new id there
  load({ textLanguage: 'de', assemblies: musterregal().assemblies.map((a) => a.id === 'regal'
    ? { ...a, boards: a.boards.map((b) => (b.id === 'boden' ? { ...b, ...translated('Boden', 'Bottom'),
      cutouts: [{ id: 'c1', x: 250, z: 50, width: 80, depth: 80, purpose: 'Kabel' }] } : b)) } : a) })
  const second = store().splitBoard('regal', 'boden', { axis: 'x', at: 300 })
  assert.ok(second)
  const piece = part(second)
  assert.equal(piece.name, 'Boden (2)')
  assert.deepEqual(piece.translations.en.name, { text: 'Bottom (2)', of: textHash('Boden (2)') })
  assert.deepEqual(piece.cutouts.map((c) => c.id), ['c1-2'])
  assert.equal(piece.translations.en['cutouts[id:c1-2].purpose'].text, 'Cable')
  assert.equal(part('boden').translations.en['cutouts[id:c1].purpose'].text, 'Cable', 'the piece that stays keeps its own')

  // a variant: every part's translations, a cut-out's under its id in the copy
  const copied = variantCopy(asm('regal'), 'v1', () => 'x')
  const bottom = copied.boards.find((b) => b.id === 'v1-boden')
  assert.deepEqual(Object.keys(bottom.translations.en), ['name', 'cutouts[id:v1-c1].purpose'])
})

test('a translation follows the design lock of its text, and the window greys by the same rule', () => {
  store().setTextLanguage('de')
  ui().setWorkspace('assembly')
  const steps = past()
  assert.equal(store().setTextLanguage('en'), true, 'the language of the texts is about the file')
  assert.equal(store().setTextLanguage('de'), true)
  assert.equal(store().setTexts({ step: 's1' }, 'en', { title: 'Stand the sides' }), true, 'a step\'s title in the other language is the plan')
  assert.equal(store().setTexts({ project: true }, 'en', { name: 'Sample shelf' }), true, 'the project\'s name too')
  assert.deepEqual(told, [])
  assert.equal(past(), steps + 4)
  // a part's name and a finish's note belong to the design
  for (const [target, path] of [[{ board: 'boden' }, 'name'], [{ project: true }, 'roleFinishes.visible.note'], [{ roomElement: 'w1' }, 'name'], [{ keyDimension: 'k1' }, 'name']]) {
    told.length = 0
    const before = store().project
    assert.equal(store().setTexts(target, 'en', { [path]: 'English' }), false, JSON.stringify(target))
    assert.equal(store().project, before)
    assert.deepEqual(told, ['change'])
  }
  for (const [kind, path, locked] of [['step', 'title', false], ['project', 'name', false], ['project', 'roleFinishes.visible.note', true], ['board', 'name', true],
    ['assembly', 'name', true], ['joint', 'note', true], ['roomElement', 'name', true], ['keyDimension', 'source', true], ['hardware', 'accessories[0].name', true]]) {
    assert.equal(textLockedIn('assembly', kind, path), locked, `${kind} ${path}`)
    assert.equal(textLockedIn('design', kind, path), false)
  }
  assert.equal(textLockedIn('manufacturing', 'step', 'note'), false)
})

test('a room element and a key dimension read their translations when written, and keep them when written again without', () => {
  store().setTextLanguage('de')
  const translations = { de: { name: { text: 'Wand', of: textHash('Wall') } }, en: { name: { text: 'Back wall', of: textHash('Rückwand') }, note: { of: 'zz' } } }
  store().setRoomElement({ ...wall('w1', 'Rückwand'), translations })
  const w1 = store().project.room.elements[0]
  assert.deepEqual(w1.translations, { en: { name: { text: 'Back wall', of: textHash('Rückwand') } } }, 'a record in the element\'s own language and one that does not read are not taken')
  assert.equal(Object.keys(w1).at(-1), 'translations')
  // written again whole without translations: they stay, and the name changed since reads as older
  store().setRoomElement(wall('w1', 'Rückwand hinten'))
  assert.equal(store().project.room.elements[0].translations.en.name.text, 'Back wall')
  assert.equal(textState('roomElement', store().project.room.elements[0], 'name', 'de'), 'translationOlder')
  store().setRoom({ elements: [wall('w1', 'Rückwand hinten')] })
  assert.equal(store().project.room.elements[0].translations.en.name.text, 'Back wall', 'the whole room written again too')
  store().setKeyDimension({ ...keyDim('k1', 'Lichte Weite'), translations: { en: { name: { text: 'Clear width', of: textHash('Lichte Weite') } }, xx: 1 } })
  assert.deepEqual(store().project.keyDimensions[0].translations, { en: { name: { text: 'Clear width', of: textHash('Lichte Weite') } }, xx: 1 }, 'a language this build does not know is kept')
  store().setKeyDimension(keyDim('k1', 'Lichte Weite', { target: 560 }))
  assert.equal(store().project.keyDimensions[0].translations.en.name.text, 'Clear width')
})
