// Every text in German and English, as the files hold it (decision 0418; utils/validateProject, utils/loadChanges,
// design/designModel readDesign). Known answers:
//  - old files load byte for byte as before: the published example's project file and entries file, read and written
//    again, are the same bytes, and nothing is reported;
//  - a project file with translations on every kind of object loads with them, each last in its object, and writes
//    the same bytes again; nothing is reported;
//  - a record that does not read is dropped and reported (the project counts as unsaved); a text is cleaned by its
//    field's rule; a language that is the object's own is dropped and reported;
//  - kept as they are and named once (they change nothing): a language this build does not know, a path that is no
//    text, a path whose text is gone, translations in a project that states no language for its texts;
//  - an older build keeps `textLanguage` and `translations` as fields it does not know: kept on every kind of object
//    and named, as every unknown field (decision 0017);
//  - the words loading fills in stand in both languages where the project states the language of its texts;
//  - the entries file: translations of an entry and a bundle read and written back; a record that does not read is a
//    problem of the file; a language or path this build does not know, or a text that is gone, is an unknown field.
// Invented data: "Musterküche".
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { app } from '../../scripts/lib/app.mjs'

const { useProjectStore } = await app('renderer/src/store/useProjectStore.ts')
const { validateProject } = await app('renderer/src/utils/validateProject.ts')
const { describeLoadChanges, formatLoadChange, isLoadChange, isStandingNote } = await app('renderer/src/utils/loadChanges.ts')
const { projectFileContent } = await app('shared/projectFile.ts')
const { readDesign } = await app('renderer/src/design/designModel.ts')
const { designFileContent } = await app('shared/designFile.ts')
const { textHash, textState, textSides, shownText, listTexts, TEXT_OWNERS } = await app('renderer/src/utils/texts.ts')

const EXAMPLE = new URL('../../projects/example-kitchen/example-kitchen.abrichten.json', import.meta.url)
const EXAMPLE_ENTRIES = new URL('../../projects/example-kitchen/example-kitchen.abrichten.entwurf.json', import.meta.url)

const rec = (text, original) => ({ text, of: textHash(original) })
const board = (id, name, extra = {}) => ({ id, name, width: 600, height: 19, depth: 560, position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 },
  materialId: 'spanplatte', color: '#d2b48c', ...extra })
/** An invented kitchen in English, with German beside every kind of text it holds */
const kitchen = () => ({
  formatVersion: 2, id: 'mk', name: 'Sample kitchen', displayUnit: 'mm', language: 'en', textLanguage: 'en',
  createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  roleFinishes: { worktop: { kind: 'oiled', note: 'hard wax oil' } },
  customHardware: [{ id: 'h', name: 'Musterauszug', nameEn: 'Sample runner', category: 'slides', unitPrice: 0, accessories: [{ name: 'Coupling', quantity: 1 }],
    translations: { de: { 'accessories[0].name': rec('Kupplung', 'Coupling') } } }],
  assemblies: [{ id: 'a', name: 'Base cabinet', shortName: 'Base', visible: true, boards: [
    board('b1', 'Bottom', { cutouts: [{ id: 'c1', x: 40, z: 300, width: 80, depth: 80, purpose: 'Socket' }], materialReason: 'Visible end',
      translations: { de: { name: rec('Boden', 'Bottom'), 'cutouts[id:c1].purpose': { ...rec('Steckdose', 'Socket'), unread: 'script' } } } }),
    board('b2', 'Blende', { translations: { base: 'de' } })
  ], joints: [{ id: 'j', type: 'screw', boardA: 'b1', boardB: 'b2', position: { x: 0, y: 0, z: 0 }, fasteners: [], note: 'pre-drill',
    translations: { de: { note: { text: 'vorbohren, 3 mm', of: textHash('pre-drill'), ahead: true } } } }],
  translations: { de: { name: rec('Unterschrank', 'Base cabinet'), shortName: rec('Unterbau', 'Base') } } }],
  assemblySteps: [{ id: 's', title: 'Carcass', boardIds: ['b1'], translations: { de: { title: rec('Korpus', 'Carcass') } } }],
  room: { elements: [{ id: 'w', kind: 'wall', name: 'Back wall', facing: '+z', note: 'tiled',
    position: { x: { value: 0, status: 'measured', source: 'site sheet' }, y: { value: 0, status: 'measured' }, z: { value: -100, status: 'measured' } },
    width: { value: 3000, status: 'measured' }, height: { value: 2500, status: 'measured' }, depth: { value: 100, status: 'assumed' },
    translations: { de: { name: rec('Rückwand', 'Back wall'), 'position.x.source': { of: textHash('site sheet'), same: true } } } }] },
  keyDimensions: [{ id: 'k', name: 'Clear height', a: { boardId: 'b1', face: '+y' }, b: { boardId: 'b2', face: '-y' }, target: 720, source: 'data sheet',
    translations: { de: { name: rec('Lichte Höhe', 'Clear height') } } }],
  translations: { de: { name: rec('Musterküche', 'Sample kitchen'), 'roleFinishes.worktop.note': rec('Hartwachsöl', 'hard wax oil') } }
})

test('old files load byte for byte as before: the published example, its project file and its entries', async () => {
  const text = await readFile(EXAMPLE, 'utf8')
  const changes = useProjectStore.getState().loadProject(JSON.parse(text))
  assert.deepEqual(changes, [])
  assert.equal(projectFileContent(useProjectStore.getState().project), text, 'saved again: the same bytes')
  assert.equal(projectFileContent(validateProject(JSON.parse(text))), text)
  const entries = await readFile(EXAMPLE_ENTRIES, 'utf8')
  const reading = readDesign(JSON.parse(entries))
  assert.deepEqual([reading.problems, reading.unknown], [[], []])
  assert.equal(designFileContent(reading.design), entries, 'written again: the same bytes')
})

test('a file with translations on every kind of object loads with them, last in each object, and writes the same bytes', () => {
  const raw = kitchen()
  const p = validateProject(structuredClone(raw))
  assert.deepEqual(describeLoadChanges(raw, p), [])
  assert.equal(p.textLanguage, 'en')
  const [bottom, blende] = p.assemblies[0].boards
  const owners = [p, p.assemblies[0], bottom, blende, p.assemblies[0].joints[0], p.assemblySteps[0], p.room.elements[0], p.keyDimensions[0], p.customHardware[0]]
  for (const o of owners) assert.equal(Object.keys(o).at(-1), 'translations', o.name ?? o.id)
  assert.deepEqual(new Set(['project', 'assembly', 'board', 'joint', 'step', 'roomElement', 'keyDimension', 'hardware']), new Set(TEXT_OWNERS.filter((k) => k !== 'entry' && k !== 'bundle')))
  assert.equal(bottom.translations.de['cutouts[id:c1].purpose'].unread, 'script')
  assert.equal(textState('joint', p.assemblies[0].joints[0], 'note', 'en'), 'originalOlder')
  const saved = projectFileContent(p)
  const again = validateProject(JSON.parse(saved))
  assert.deepEqual(describeLoadChanges(JSON.parse(saved), again), [])
  assert.equal(projectFileContent(again), saved)
  // every text there is, with its German beside it
  const rows = listTexts(p)
  assert.equal(rows.find((r) => r.kind === 'roomElement' && r.path === 'position.x.source').state, 'same')
  assert.equal(rows.find((r) => r.kind === 'project' && r.path === 'roleFinishes.worktop.note').texts.de, 'Hartwachsöl')
})

test('a field an edit adds after the translations is written before them: the saved file loads and saves again byte for byte', () => {
  const store = useProjectStore.getState()
  assert.deepEqual(store.loadProject(kitchen()), [])
  // each adds a field the project did not have, after its translations in memory
  store.setMaterialStock('spanplatte', [{ kind: 'sheet', lengthMm: 1250, widthMm: 1000 }])
  store.setWorkshopSettings({ sheetKerfMm: 4 })
  store.setTolerances({ cutMm: 1 })
  store.updateBoard('a', 'b1', { weightKg: 3 })
  const project = useProjectStore.getState().project
  assert.notEqual(Object.keys(project).at(-1), 'translations', 'the case: in memory a field stands after them')
  const saved = projectFileContent(project)
  const file = JSON.parse(saved)
  for (const o of [file, file.assemblies[0], file.assemblies[0].boards[0]]) assert.equal(Object.keys(o).at(-1), 'translations', o.name)
  assert.deepEqual(file.materialStock.spanplatte, [{ kind: 'sheet', lengthMm: 1250, widthMm: 1000 }])
  assert.equal(file.assemblies[0].boards[0].weightKg, 3)
  assert.deepEqual(useProjectStore.getState().loadProject(JSON.parse(saved)), [])
  assert.equal(projectFileContent(useProjectStore.getState().project), saved, 'saved again: the same bytes')
})

test('a record that does not read is dropped and reported; a text is cleaned by its field\'s rule; the own language is dropped', () => {
  const raw = kitchen()
  const t = raw.assemblies[0].boards[0].translations.de
  t.name = { text: 'Boden', of: 'not hex' }
  t['cutouts[id:c1].purpose'] = { text: 'Steckdose', of: '', unread: 'person' }
  raw.assemblySteps[0].translations.de.title = { text: '  Korpus\nzuerst ', of: textHash('Carcass') }
  raw.keyDimensions[0].translations.de.name = { of: textHash('Clear height'), same: true, text: 'Lichte Höhe' }
  raw.room.elements[0].translations.en = { name: rec('Back wall', 'Back wall') }
  raw.assemblies[0].boards[1].translations.de = { name: rec('Blende', 'Blende') }
  const p = validateProject(structuredClone(raw))
  const said = describeLoadChanges(raw, p)
  const lines = said.map((c) => [c.kind, c.where, c.field])
  assert.deepEqual(lines.sort(), [
    ['changed', 'Projekt', 'assemblySteps[0].translations.de.title.text'],
    ['removed', 'Back wall', 'translations.en'],
    ['removed', 'Blende', 'translations.de'],
    ['removed', 'Bottom', 'translations.de.cutouts[id:c1].purpose'],
    ['removed', 'Bottom', 'translations.de.name'],
    ['removed', 'Clear height', 'translations.de.name']
  ].sort())
  assert.equal(p.assemblySteps[0].translations.de.title.text, 'Korpus zuerst')
  assert.ok(said.every(isLoadChange), 'each makes the project unsaved')
  assert.match(formatLoadChange(said.find((c) => c.where === 'Bottom' && c.field.endsWith('name')), 'de'), /^Bottom: Übersetzung, Deutsch, Name entfernt/)
})

test('kept as they are and named once: an unknown language, a path that is no text, a text that is gone, no stated language', () => {
  const raw = kitchen()
  const t = raw.assemblies[0].boards[0].translations
  t.fr = { name: { text: 'Fond', of: textHash('Bottom') } }
  t.de.colour = { text: 'braun', of: '' }
  t.de['cutouts[id:c9].purpose'] = rec('Kabel', 'Cable')
  t.de['edges.e1.note'] = { future: true }
  const p = validateProject(structuredClone(raw))
  const said = describeLoadChanges(raw, p)
  assert.deepEqual(said.map((c) => [c.kind, c.where, c.field, c.why]), [
    ['unknown', 'Bottom', 'translations.fr', undefined],
    ['unknown', 'Bottom', 'translations.de.colour', 'path'],
    ['unknown', 'Bottom', 'translations.de.cutouts[id:c9].purpose', 'gone'],
    ['unknown', 'Bottom', 'translations.de.edges.e1.note', 'path']
  ])
  assert.ok(said.every((c) => !isLoadChange(c) && isStandingNote(c)), 'nothing changed: said once per project, never unsaved')
  // kept as they were, written back
  assert.deepEqual(p.assemblies[0].boards[0].translations.fr, t.fr)
  assert.deepEqual(p.assemblies[0].boards[0].translations.de['edges.e1.note'], { future: true })
  assert.match(formatLoadChange(said[2], 'de'), /nicht mehr da/)
  assert.match(formatLoadChange(said[2], 'en'), /is gone – it is kept as it is and not shown/)
  // never shown: the list of texts has no row for a text that is gone
  assert.equal(listTexts(p).some((r) => r.path.includes('c9')), false)
  // a project that states no language for its texts: kept, not read, one line
  const silent = kitchen()
  delete silent.textLanguage
  const q = validateProject(structuredClone(silent))
  assert.deepEqual(q.translations, silent.translations)
  const told = describeLoadChanges(silent, q)
  assert.deepEqual(told.map((c) => [c.kind, c.field, c.why, c.before]), [['unknown', 'textLanguage', 'unstated', 8]])
  assert.match(formatLoadChange(told[0], 'en'), /^Projekt: 8 objects hold translations, but the project does not state the language/)
  assert.equal(listTexts(q).find((r) => r.kind === 'board' && r.path === 'name').state, 'unstated')
  // a language that is not one of the two is dropped and said; no text is read then
  const odd = { ...kitchen(), textLanguage: 'fr' }
  assert.deepEqual(describeLoadChanges(odd, validateProject(structuredClone(odd))).filter(isLoadChange).map((c) => c.field), ['textLanguage'])
})

test('an older build keeps them as fields it does not know, on every kind of object, and names them', () => {
  // what a build before the fields does with them is what this build does with any field it does not know: the same
  // fields under a name this build does not know stand in for them
  const raw = JSON.parse(JSON.stringify(kitchen()).replaceAll('"translations"', '"translationsLater"').replace('"textLanguage"', '"textLanguageLater"'))
  const p = validateProject(structuredClone(raw))
  const said = describeLoadChanges(raw, p)
  assert.deepEqual(said.map((c) => [c.kind, c.where, c.field]).sort(), [
    ['unknown', 'Back wall', 'translationsLater'],
    ['unknown', 'Base cabinet', 'joints[0].translationsLater'],
    ['unknown', 'Base cabinet', 'translationsLater'],
    ['unknown', 'Blende', 'translationsLater'],
    ['unknown', 'Bottom', 'translationsLater'],
    ['unknown', 'Clear height', 'translationsLater'],
    ['unknown', 'Musterauszug', 'translationsLater'],
    ['unknown', 'Projekt', 'assemblySteps[0].translationsLater'],
    ['unknown', 'Projekt', 'textLanguageLater'],
    ['unknown', 'Projekt', 'translationsLater']
  ].sort())
  assert.ok(said.every((c) => !isLoadChange(c)))
  // kept and written back as they were
  const saved = JSON.parse(projectFileContent(p))
  assert.deepEqual(saved.assemblies[0].boards[0].translationsLater, raw.assemblies[0].boards[0].translationsLater)
  assert.equal(saved.textLanguageLater, 'en')
})

test('the words loading fills in stand in both languages where the project states the language of its texts', () => {
  const raw = (textLanguage) => ({ id: 'mk', ...(textLanguage ? { textLanguage } : {}),
    assemblies: [{ id: 'a', visible: true, boards: [board('b1', '  ')], joints: [] }],
    assemblySteps: ['not a step', { id: 's', boardIds: [] }],
    room: { elements: [{ id: 'w', kind: 'wall' }] },
    keyDimensions: [{ id: 'k', a: { boardId: 'b1', face: '+y' }, b: { boardId: 'b1', face: '-y' }, target: 19 }] })
  const english = validateProject(raw('en'))
  assert.equal(english.name, 'Project')
  // the app's own words, marked so (decision 0427)
  assert.deepEqual(english.translations, { de: { name: { ...rec('Projekt', 'Project'), app: true } } })
  assert.equal(english.assemblies[0].name, 'Assembly')
  assert.equal(english.assemblies[0].boards[0].name, 'Board')
  assert.equal(english.assemblies[0].boards[0].translations.de.name.text, 'Brett')
  assert.equal(english.assemblySteps[0].title, 'Step 2', 'counted from its place in the file')
  assert.equal(english.assemblySteps[0].translations.de.title.text, 'Schritt 2')
  assert.equal(english.room.elements[0].name, 'Room element')
  assert.equal(english.room.elements[0].translations.de.name.text, 'Raumelement')
  assert.equal(english.keyDimensions[0].name, 'Dimension')
  assert.equal(english.keyDimensions[0].translations.de.name.text, 'Maß')
  const german = validateProject(raw('de'))
  assert.equal(german.assemblies[0].boards[0].name, 'Brett')
  assert.equal(german.assemblies[0].boards[0].translations.en.name.text, 'Board')
  // nothing stated: the German words, nothing beside them, as before
  const before = validateProject(raw())
  assert.equal(before.assemblies[0].boards[0].name, 'Brett')
  assert.equal(JSON.stringify(before).includes('"translations"'), false)
})

test('the entries file: translations read and written back; strict where they do not read; unknown ones named', () => {
  const file = () => ({ format: 'abrichten-entwurf', version: 1, entries: [
    { id: 'E1', kind: 'decision', status: 'decided', statement: 'Worktop in 30 mm granite', reason: 'Takes heat from pots', wording: 'Granit, sonst nichts',
      variants: [{ text: 'Oak', rejected: true }],
      translations: { de: { statement: rec('Arbeitsplatte aus 30 mm Granit', 'Worktop in 30 mm granite'), reason: { ...rec('Verträgt heiße Töpfe', 'Takes heat from pots'), unread: 'assistant' },
        'variants[0].text': rec('Eiche', 'Oak') }, en: { wording: rec('Granite, nothing else', 'Granit, sonst nichts') }, base: 'en' } }
  ], bundles: [{ id: 'B1', title: 'Worktop', entries: ['E1'], translations: { de: { title: rec('Arbeitsplatte', 'Worktop') } } }] })
  // an entry written in English whose wording was said in German: the quote stays as said, its English stands beside it
  const ok = readDesign(file())
  assert.deepEqual([ok.problems, ok.unknown], [[], []])
  assert.equal(designFileContent(ok.design), designFileContent(file()), 'written back as it is')
  const [entry] = ok.design.entries
  assert.deepEqual(textSides('entry', entry, 'wording', 'en'), { base: 'de', other: 'en', record: rec('Granite, nothing else', 'Granit, sonst nichts') })
  assert.equal(textState('entry', entry, 'wording', 'en'), 'inStep')
  assert.deepEqual(shownText('entry', entry, 'wording', 'en', 'en'), { text: 'Granite, nothing else', lang: 'en', own: true, state: 'inStep', older: false, quote: true })
  assert.equal(textState('entry', entry, 'statement', 'en'), 'inStep')
  assert.equal(shownText('entry', entry, 'reason', 'de', 'en').unread, 'assistant')
  assert.equal(textState('bundle', ok.design.bundles[0], 'title', 'en'), 'inStep')
  // in the entry's own language only a quote said in the other language has its translation
  const own = file()
  own.entries[0].translations.en.statement = rec('Worktop in granite', 'Worktop in 30 mm granite')
  assert.deepEqual(readDesign(own).problems.map((p) => [p.where, p.field]), [['E1.translations', 'en.statement']])
  // and a quote whose translation stands in the other language is in the entry's own language: one in its own is a problem
  const both = file()
  both.entries[0].translations.de.wording = rec('Granit, sonst nichts', 'Granit, sonst nichts')
  assert.deepEqual(readDesign(both).problems.map((p) => [p.where, p.field]), [['E1.translations', 'en.wording']])
})

test('the entries file: a bad record is a problem, an unknown language or path or a gone text is an unknown field', () => {
  const file = (translations, extra = {}) => ({ format: 'abrichten-entwurf', version: 1, entries: [
    { id: 'E1', kind: 'decision', status: 'decided', statement: 'Worktop in 30 mm granite', variants: [{ text: 'Oak' }], ...extra, translations }] })
  const good = { de: { statement: rec('Arbeitsplatte aus Granit', 'Worktop in 30 mm granite') } }
  const read = readDesign(file(good))
  assert.deepEqual([read.problems, read.unknown], [[], []])
  assert.equal(designFileContent(read.design), designFileContent(file(good)), 'written back as it is')
  assert.equal(readDesign(file({ de: { statement: { text: 'Arbeitsplatte', of: 'zz' } } })).design, null)
  assert.deepEqual(readDesign(file({ de: { statement: { text: '', of: '' } } })).problems.map((p) => [p.code, p.where, p.field]), [['value', 'E1.translations', 'de.statement']])
  assert.deepEqual(readDesign(file({ base: 'de', de: good.de })).problems.map((p) => p.field), ['de.statement'], 'its own language')
  assert.deepEqual(readDesign(file({ base: 'fr' })).problems.map((p) => p.field), ['base'])
  assert.deepEqual(readDesign(file('Arbeitsplatte')).problems.map((p) => [p.where, p.field]), [['E1.translations', undefined]])
  const unknown = readDesign(file({ fr: { statement: { text: 'Plan', of: '' } }, de: { ...good.de, colour: { anything: 1 }, 'variants[3].text': rec('Buche', 'Beech'), 'variants[0].text': { ...rec('Eiche', 'Oak'), note: 'x' } } }))
  assert.deepEqual(unknown.problems, [])
  assert.deepEqual(unknown.unknown, ['E1.translations.fr', 'E1.translations.de.colour', 'E1.translations.de.variants[3].text', 'E1.translations.de.variants[0].text.note'])
  assert.ok(unknown.design, 'kept, the file reads')
})
