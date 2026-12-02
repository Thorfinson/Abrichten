// The app's own words in a stored text are written in both languages (spec 13 part P6, decision 0427): known answers on
// an invented shelf unit "Musterregal", its texts written in German, with the window in English or German.
//  - utils/texts withAppText: the field in the owner's language (the project's), the other language beside it in step and
//    marked as the app's (`app`); "the same" where both read alike; the mark of a door's text it is made of kept; no
//    stated language: one text in the window's language, as before; loading keeps `app` and drops a broken one;
//  - a door's run never marks the app's words "not read by a person" (a room element without a name a script adds);
//  - the store: a new assembly, a new step, an assembly with boards in the app's words; a room element and a key
//    dimension written without a name; materials and hardware with both names; a notch's purpose in the language it was
//    typed in; a new project named in the window's language;
//  - a suggested step's title in both languages from the texts as they stand in each (stepsOfOrderIn), counted alike;
//  - the carcass tool's parts, the room's corner, a preset's board and a new assembly from the window's helpers.
import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { app, translator } from '../../scripts/lib/app.mjs'

const { useProjectStore, scratchProjectStore } = await app('renderer/src/store/useProjectStore.ts')
const { useUIStore } = await app('renderer/src/store/useUIStore.ts')
const { setWindowLanguageSource, withTextSource } = await app('renderer/src/store/textSource.ts')
const { runActions } = await app('renderer/src/store/projectActions.ts')
const T = await app('renderer/src/utils/texts.ts')
const { withAppText, appText, textHash, textState, shownText, withDefaultText, unreadAfter, pairNames, NEW_PROJECT_NAME } = T
const { stepsOfOrder, stepsOfOrderIn, stepTitleWith, plainRoleOrder, suggestSteps } = await app('renderer/src/utils/assemblySteps.ts')
const { generateKorpus, korpusNames } = await app('renderer/src/utils/korpus.ts')
const { cornerRoomElements } = await app('renderer/src/utils/roomModel.ts')
const { validateProject } = await app('renderer/src/utils/validateProject.ts')
const { appWords, appNamed, keptAppWords, sayIn } = await app('renderer/src/services/appWords.ts')
const { addPresetBoard } = await app('renderer/src/services/presetBoard.ts')

const de = await translator('de'), en = await translator('en')
const say = (l) => (l === 'de' ? de : en)
const store = () => useProjectStore.getState()
const ui = () => useUIStore.getState()

const v = (value) => ({ value, status: 'measured' })
const board = (id, name, extra = {}) => ({ id, name, width: 600, height: 720, depth: 18, position: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', ...extra })
const wall = (id, name) => ({ id, kind: 'wall', name, position: { x: v(0), y: v(0), z: v(-100) }, width: v(3000), height: v(2500), depth: v(100), facing: '+z' })
/** An invented shelf unit, its texts in German; `stated`: the project says so (textLanguage) */
const musterregal = (stated = true, more = {}) => ({
  id: 'mr7k2p', name: 'Musterregal', displayUnit: 'mm', language: 'de', ...(stated ? { textLanguage: 'de' } : {}),
  createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  assemblies: [
    { id: 'regal', name: 'Regal', visible: true, boards: [
      board('seite-l', 'Seite links', { partNo: 1, role: 'carcass' }),
      board('seite-r', 'Seite rechts', { partNo: 2, role: 'carcass', position: { x: 582, y: 0, z: 0 } }),
      board('boden', 'Boden', { partNo: 3, role: 'carcass', width: 564, height: 18, depth: 300, position: { x: 18, y: 0, z: 0 } })
    ], joints: [] }
  ],
  room: { elements: [wall('w1', 'Rückwand')] },
  ...more
})
const load = (stated = true, more = {}) => store().loadProject(musterregal(stated, more))
const part = (id, p = store().project) => p.assemblies.flatMap((a) => a.boards).find((b) => b.id === id)
const appRecord = (text, of) => ({ text, of: textHash(of), app: true })

beforeEach(() => {
  setWindowLanguageSource(() => 'en')
  ui().deselectAll?.()
})

test('withAppText: the field in the project\'s language, the other beside it in step and marked as the app\'s', () => {
  const words = { de: 'Neuer Schritt', en: 'New step' }
  const step = withAppText('step', { id: 's', title: '', boardIds: [] }, 'title', words, 'de', 'en')
  assert.equal(step.title, 'Neuer Schritt', 'the field in the project\'s text language, whatever the window\'s')
  assert.deepEqual(step.translations, { en: { title: appRecord('New step', 'Neuer Schritt') } })
  assert.equal(textState('step', step, 'title', 'de'), 'inStep')
  assert.equal(shownText('step', step, 'title', 'en', 'de').text, 'New step')
  assert.equal(shownText('step', step, 'title', 'en', 'de').unread, undefined, 'no "not read by a person" mark: the app wrote both')
  // an object written in English (its base) takes the app's words in its own language as the field
  const english = withAppText('step', { id: 's', title: '', boardIds: [], translations: { base: 'en' } }, 'title', words, 'de', 'de')
  assert.equal(english.title, 'New step')
  assert.deepEqual(english.translations.de.title, appRecord('Neuer Schritt', 'New step'))
  // alike in both: the same; a door's text it is made of keeps the door's mark
  assert.deepEqual(withAppText('step', { id: 's', title: '', boardIds: [] }, 'title', { de: 'MDF', en: 'MDF' }, 'de', 'en').translations.en.title,
    { of: textHash('MDF'), same: true, app: true })
  assert.equal(withAppText('step', { id: 's', title: '', boardIds: [] }, 'title', { de: 'Korpus: Regal', en: { text: 'Carcass: Shelf', unread: 'script' } }, 'de', 'en')
    .translations.en.title.unread, 'script')
  // a record of the text there was is replaced
  const renamed = withAppText('step', { id: 's', title: 'Alt', boardIds: [], translations: { en: { title: { text: 'Old', of: textHash('Alt') } } } }, 'title', words, 'de', 'en')
  assert.deepEqual(renamed.translations.en.title, appRecord('New step', 'Neuer Schritt'))
  // no stated language: one text, in the window's language, nothing beside it — as before
  const plain = withAppText('step', { id: 's', title: '', boardIds: [] }, 'title', words, undefined, 'en')
  assert.equal(plain.title, 'New step')
  assert.equal(plain.translations, undefined)
  assert.throws(() => withAppText('step', { id: 's', title: '', boardIds: [] }, 'nope', words, 'de', 'en'), /no-text/)
})

test('the loader\'s words are the app\'s; loading keeps the mark and drops a broken one', () => {
  const filled = withDefaultText('board', board('b', 'Brett'), 'en')
  assert.equal(filled.name, 'Board')
  assert.deepEqual(filled.translations.de.name, appRecord('Brett', 'Board'))
  const marked = validateProject(musterregal(true, { assemblies: [{ id: 'regal', name: 'Regal', visible: true, joints: [],
    boards: [board('a', 'Boden', { translations: { en: { name: appRecord('Bottom', 'Boden') } } }), board('b', 'Deckel', { translations: { en: { name: { ...appRecord('Top', 'Deckel'), app: 'yes' } } } })] }] }))
  assert.deepEqual(marked.assemblies[0].boards[0].translations.en.name, appRecord('Bottom', 'Boden'), 'kept as it is')
  assert.equal(marked.assemblies[0].boards[1].translations?.en?.name, undefined, 'a record whose mark does not read is dropped (and reported)')
})

test('a door\'s run never marks the app\'s words as not read by a person', () => {
  const marked = unreadAfter(undefined, { translations: { en: { name: appRecord('Room element', 'Raumelement'), note: { text: 'x', of: '' } } } }, 'script')
  assert.equal(marked.translations.en.name.unread, undefined, 'the app\'s words: no door wrote them')
  assert.equal(marked.translations.en.note.unread, 'script', 'what the run wrote itself is marked')
  // a script adds a key dimension without a name, and copies a part named in the app's words: the app's words in both
  // languages, not marked
  const p = musterregal()
  p.assemblies[0].boards[2] = withDefaultText('board', { ...p.assemblies[0].boards[2], name: 'Brett' }, 'de')
  const s = scratchProjectStore(validateProject(p))
  runActions(s, [{ action: 'duplicateBoard', args: ['regal', 'boden'] },
    { action: 'setKeyDimension', args: [{ id: 'k', a: { boardId: 'seite-l', face: '+x' }, b: { boardId: 'seite-r', face: '-x' }, target: 564 }] }],
  { t: de, lang: 'de', door: 'script', mac: false })
  const k = s.getState().project.keyDimensions.find((d) => d.id === 'k')
  assert.equal(k.name, 'Maß')
  assert.deepEqual(k.translations.en.name, appRecord('Dimension', 'Maß'))
  const copy = s.getState().project.assemblies[0].boards.at(-1)
  assert.equal(copy.name, 'Brett (Kopie)')
  assert.deepEqual(copy.translations.en.name, appRecord('Board (copy)', 'Brett (Kopie)'))
})

test('the store writes a new assembly, a new step and an assembly with boards in the app\'s words in both languages', () => {
  load()
  const words = { de: 'Baugruppe 2', en: 'Assembly 2' }
  const id = store().addAssembly('Assembly 2', undefined, words)
  const a = store().project.assemblies.find((x) => x.id === id)
  assert.equal(a.name, 'Baugruppe 2', 'in the project\'s text language, though the window is English')
  assert.deepEqual(a.translations, { en: { name: appRecord('Assembly 2', 'Baugruppe 2') } }, 'no `base`: the field is the project\'s language')
  const stepId = store().addAssemblyStep('New step', 0, { de: 'Neuer Schritt', en: 'New step' })
  const step = store().project.assemblySteps.find((x) => x.id === stepId)
  assert.equal(step.title, 'Neuer Schritt')
  assert.deepEqual(step.translations.en.title, appRecord('New step', 'Neuer Schritt'))
  const boxId = store().addAssemblyWithBoards('Drawer', [board(undefined, 'Front')], { de: 'Schubkasten', en: 'Drawer' })
  const withBoards = store().project.assemblies.find((x) => x.id === boxId)
  assert.equal(withBoards.name, 'Schubkasten')
  // a name of a person's own, as before: written in the window's language, which the object says (madeIn)
  const ownId = store().addAssembly('Top unit')
  assert.deepEqual(store().project.assemblies.find((x) => x.id === ownId).translations, { base: 'en' })
  // a project that states no language: one text, in the window's language
  load(false)
  const plainId = store().addAssembly('Assembly 2', undefined, words)
  const plain = store().project.assemblies.find((x) => x.id === plainId)
  assert.equal(plain.name, 'Assembly 2')
  assert.equal(plain.translations, undefined)
})

test('a room element and a key dimension written without a name get the app\'s word in both languages', () => {
  load()
  store().setRoomElement({ id: 'dose', kind: 'socket', position: { x: v(10), y: v(10), z: v(0) }, width: v(80), height: v(80), depth: v(40) })
  const dose = store().project.room.elements.find((e) => e.id === 'dose')
  assert.equal(dose.name, 'Room element', 'made while the window writes English: its fields are English (madeIn), its name too')
  assert.deepEqual(dose.translations, { base: 'en', de: { name: appRecord('Raumelement', 'Room element') } })
  store().setKeyDimension({ id: 'k', a: { boardId: 'seite-l', face: '+x' }, b: { boardId: 'seite-r', face: '-x' }, target: 564 })
  const k = store().project.keyDimensions.find((d) => d.id === 'k')
  assert.equal(k.name, 'Dimension')
  assert.deepEqual(k.translations.de.name, appRecord('Maß', 'Dimension'))
  // a description with a name of its own: no app words
  store().setKeyDimension({ id: 'k2', name: 'Clear width', a: { boardId: 'seite-l', face: '+x' }, b: { boardId: 'seite-r', face: '-x' }, target: 564 })
  assert.deepEqual(store().project.keyDimensions.find((d) => d.id === 'k2').translations, { base: 'en' })
  // setRoom too; and no stated language: the German word as loading gives it, one text
  store().setRoom({ elements: [...store().project.room.elements, { id: 'f', kind: 'floor', position: { x: v(0), y: v(0), z: v(0) }, width: v(1), height: v(1), depth: v(1) }] })
  assert.deepEqual(store().project.room.elements.find((e) => e.id === 'f').translations.de.name, appRecord('Raumelement', 'Room element'))
  load(false)
  store().setRoomElement({ id: 'dose', kind: 'socket', position: { x: v(10), y: v(10), z: v(0) }, width: v(80), height: v(80), depth: v(40) })
  const plain = store().project.room.elements.find((e) => e.id === 'dose')
  assert.equal(plain.name, 'Raumelement')
  assert.equal(plain.translations, undefined)
})

test('a material and a hardware item the store adds have both names', () => {
  load()
  assert.deepEqual(pairNames(' Eiche ', '', 'x'), { name: 'Eiche', nameEn: 'Eiche' })
  const mId = store().addCustomMaterial({ name: 'Musterplatte', category: 'panel', density: 600, eModul: 3000, bendingStrength: 20, compressiveStrength: 20, defaultThickness: [18], color: '#ccc', grain: false })
  const m = store().project.customMaterials.find((x) => x.id === mId)
  assert.equal(m.nameEn, 'Musterplatte', 'the English name, where none is given, the German one (as loading reads it)')
  store().updateCustomMaterial(m.id, { nameEn: '' })
  assert.equal(store().project.customMaterials.find((x) => x.id === m.id).nameEn, 'Musterplatte')
  const hId = store().addCustomHardware({ name: 'Musterbeschlag', category: 'hinges', unitPrice: 1 })
  const h = store().project.customHardware.find((x) => x.id === hId)
  assert.equal(h.nameEn, 'Musterbeschlag')
  store().updateCustomHardware(h.id, { name: 'Musterscharnier', nameEn: 'Sample hinge' })
  assert.deepEqual(['name', 'nameEn'].map((k) => store().project.customHardware.find((x) => x.id === h.id)[k]), ['Musterscharnier', 'Sample hinge'])
})

test('every built-in material and hardware item has both names', async () => {
  const { materials } = await app('renderer/src/data/materials.ts')
  const { hardwareItems, ownCopyOf } = await app('renderer/src/data/hardware.ts')
  for (const item of [...materials, ...hardwareItems]) {
    assert.ok(typeof item.name === 'string' && item.name.trim(), `${item.id}: name`)
    assert.ok(typeof item.nameEn === 'string' && item.nameEn.trim(), `${item.id}: nameEn`)
  }
  // a catalogue item copied as the project's own keeps both
  const copy = ownCopyOf(hardwareItems[0])
  assert.deepEqual([copy.name, copy.nameEn], [hardwareItems[0].name, hardwareItems[0].nameEn])
})

test('a notch\'s purpose stands in the language it was typed in', () => {
  // a shelf with a post through it (x 100–140, z 60–100)
  const shelfUnit = () => load(true, { assemblies: [{ id: 'regal', name: 'Regal', visible: true, joints: [], boards: [
    board('fach', 'Fachboden', { partNo: 1, width: 564, height: 18, depth: 300, position: { x: 18, y: 300, z: 0 } }),
    board('pfosten', 'Pfosten', { partNo: 2, width: 40, height: 700, depth: 40, position: { x: 100, y: 0, z: 60 } })] }] })
  shelfUnit()
  const id = store().notchAround('regal', 'fach', 'pfosten', { clearance: 2, openTo: 'e1', purpose: 'Post' })
  assert.ok(id, 'the notch is made')
  const fach = part('fach')
  assert.equal(fach.cutouts.find((c) => c.id === id).purpose, undefined, 'the part\'s texts are German: its field waits for German')
  assert.deepEqual(fach.translations.en[`cutouts[id:${id}].purpose`], { text: 'Post', of: '' })
  assert.equal(shownText('board', fach, `cutouts[id:${id}].purpose`, 'en', 'de').text, 'Post')
  // typed in the part's own language: the field, as before
  setWindowLanguageSource(() => 'de')
  shelfUnit()
  const id2 = store().notchAround('regal', 'fach', 'pfosten', { clearance: 2, openTo: 'e1', purpose: 'Pfosten' })
  assert.equal(part('fach').cutouts.find((c) => c.id === id2).purpose, 'Pfosten')
  assert.equal(part('fach').translations, undefined)
})

test('a new project is named in the window\'s language', () => {
  setWindowLanguageSource(() => 'en')
  store().resetProject()
  assert.equal(store().project.name, NEW_PROJECT_NAME.en)
  assert.equal(store().project.name, 'New project')
  setWindowLanguageSource(() => 'de')
  store().resetProject()
  assert.equal(store().project.name, 'Neues Projekt')
  assert.equal(store().project.textLanguage, undefined, 'one text: a new project states no language for its texts')
})

test('a suggested step\'s title is written in both languages from the texts as they stand in each', () => {
  load()
  store().setTexts({ assembly: 'regal' }, 'en', { name: 'Shelf' })
  const project = store().project
  const drafts = plainRoleOrder(project)
  assert.deepEqual(drafts[0].of, { path: 'regal' }, 'a draft says which assembly its path names')
  const [step] = stepsOfOrderIn(drafts, project, say, () => 's1', 'en')
  assert.equal(step.title, 'Korpus: Regal')
  assert.deepEqual(step.translations.en.title, appRecord('Carcass: Shelf', 'Korpus: Regal'))
  // what tells a step of a group apart, in each language: a part's label and name
  const which = [{ kind: 'carcass', path: 'Regal', joining: [], which: 'Regal 3 Boden', boardIds: ['boden'], of: { path: 'regal', which: { parts: ['boden'] } } },
    { kind: 'carcass', path: 'Regal', joining: [], which: 'Seite', boardIds: ['seite-l', 'seite-r'], of: { path: 'regal', which: { parts: ['seite-l', 'seite-r'] } } }]
  store().setTexts({ board: 'boden' }, 'en', { name: 'Bottom' })
  store().setTexts({ board: 'seite-l' }, 'en', { name: 'Side left' })
  store().setTexts({ board: 'seite-r' }, 'en', { name: 'Side right' })
  store().markTextsUnread('script', [{ target: { board: 'boden' }, lang: 'en', path: 'name' }])
  let n = 0
  const named = stepsOfOrderIn(which, store().project, say, () => `w${++n}`, 'en')
  assert.equal(named[0].title, de('montage.titleWhichIn', { what: de('montage.s_carcass', { path: 'Regal' }), which: 'Regal 3 Boden' }))
  assert.equal(named[0].translations.en.title.text, en('montage.titleWhichIn', { what: en('montage.s_carcass', { path: 'Shelf' }), which: 'Shelf 3 Bottom' }))
  assert.equal(named[0].translations.en.title.unread, 'script', 'a name a script translated and no person read leaves the title so marked')
  assert.ok(named[1].translations.en.title.text.includes('Side'), 'what the names share, in English')
  // a title another step has already: counted, in both languages
  const twice = stepsOfOrderIn([drafts[0], drafts[0]], project, say, () => 'x', 'en')
  assert.equal(twice[1].title, 'Korpus: Regal (2)')
  assert.equal(twice[1].translations.en.title.text, 'Carcass: Shelf (2)')
  // a project that states no language: one title in the window's language, as stepsOfOrder names it
  load(false)
  const p = store().project
  const plain = stepsOfOrderIn(plainRoleOrder(p), p, say, () => 's', 'en')
  assert.deepEqual(plain, stepsOfOrder(plainRoleOrder(p), stepTitleWith(en), () => 's'))
  assert.equal(plain[0].title, 'Carcass: Regal')
})

test('the suggestion\'s drafts name what their words name (suggestSteps keeps its titles)', () => {
  load()
  const titled = suggestSteps(store().project, (kind, path) => `${kind} ${path ?? ''}`.trim(), () => 'id')
  assert.ok(titled.length > 0 && titled.every((s) => s.translations === undefined), 'a script\'s titles are its own, one text')
})

test('the carcass tool names its parts in both languages', () => {
  const cfg = { assemblyName: 'Korpus', outerWidth: 600, outerHeight: 720, outerDepth: 570, panelThickness: 18, backType: 'groove', withTop: true, withBottom: true, shelves: 2, materialId: 'spanplatte' }
  const { boards } = generateKorpus(cfg, korpusNames(say), 'de', 'en')
  const names = boards.map((b) => [b.name, b.translations?.en?.name?.text])
  assert.deepEqual(names[0], [de('korpus.sideLeft'), en('korpus.sideLeft')])
  assert.ok(names.some(([d, e]) => d === `${de('dlg.shelf')} 2` && e === `${en('dlg.shelf')} 2`), 'a shelf counted in both')
  assert.ok(boards.every((b) => b.translations.en.name.app === true))
  // no stated language: the window's words, one text
  const plain = generateKorpus(cfg, korpusNames(say), undefined, 'en').boards
  assert.deepEqual(plain.map((b) => b.name).slice(0, 2), [en('korpus.sideLeft'), en('korpus.sideRight')])
  assert.ok(plain.every((b) => b.translations === undefined))
})

test('the room\'s corner is named in both languages, its source too', () => {
  const words = (k) => ({ de: de(k), en: en(k) })
  const corner = cornerRoomElements({ back: words('room.corner.back'), left: words('room.corner.left'), floor: words('room.corner.floor') },
    words('room.corner.source'), new Set(), { textLanguage: 'de', writing: 'en' })
  assert.equal(corner[0].name, de('room.corner.back'))
  assert.deepEqual(corner[0].translations.en.name, appRecord(en('room.corner.back'), de('room.corner.back')))
  assert.equal(corner[2].position.x.source, de('room.corner.source'))
  assert.deepEqual(corner[2].translations.en['position.x.source'], appRecord(en('room.corner.source'), de('room.corner.source')))
  // as before, with words of one language
  assert.equal(cornerRoomElements({ back: 'a', left: 'b', floor: 'c' }, 's')[0].translations, undefined)
})

test('the window\'s helpers: a preset\'s board and a new assembly, a name filled in advance', () => {
  load()
  assert.deepEqual(appWords('montage.newStep'), { de: 'Neuer Schritt', en: 'New step' })
  assert.equal(sayIn('en')('montage.newStep'), 'New step')
  assert.equal(keptAppWords('Cabinet', appWords('korpus.defaultName'))?.de, 'Korpus', 'the word filled in, in either language')
  assert.equal(keptAppWords('Hochschrank', appWords('korpus.defaultName')), undefined, 'a name of the person\'s own')
  const named = appNamed('board', board(undefined, ''), appWords('presets.brett'))
  assert.equal(named.name, de('presets.brett'))
  assert.equal(named.translations.en.name.text, en('presets.brett'))
  // the command palette's preset into a project without assemblies: a new assembly and the board, both in both languages
  store().loadProject({ ...musterregal(), assemblies: [] })
  const id = addPresetBoard('brett')
  assert.ok(id)
  const a = store().project.assemblies[0]
  assert.equal(a.name, `${de('sidebar.newAssemblyName')} 1`)
  assert.equal(a.translations.en.name.text, `${en('sidebar.newAssemblyName')} 1`)
  assert.equal(a.boards[0].translations.en.name.text, en('presets.brett'))
})
