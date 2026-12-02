// The assistant and the texts in two languages (spec 13 part P3f, decision 0440). The window without a view, with a bridge
// that stands in for the main process (as tests/unit/assistant-entries.test.mjs): the project store holds an invented
// shelf unit "Sample shelf" whose texts are written in English with German beside them, the design store its entries,
// and the tools are run by name as a conversation runs them. No provider is asked. Known answers:
//  - the assistant is told every text in the window's language, as a print in it says it: German where it is there and
//    current, else the English with its tag "[EN]" (an older German is never told as current), "†" where a script wrote
//    it and no person read it; its rules say how texts are told and written, and that only a person confirms;
//  - a reading finds a part by its name in either language and says where the hit was; part_details gives each text in
//    both languages with how they stand; an acceptance's reason is read in the window's language;
//  - a proposal writes in the window's language: setTexts lands as the translation, read by no person until confirmed,
//    and confirmTexts is refused; a new part says it is written in German; a German text written by updateBoard into an
//    English part is refused, unless the proposal says it writes English; a variant is named in both languages and its
//    copies keep their language; a measured value's source is the app's words in both languages;
//  - entries: translateEntry lands as the assistant's translation, confirmTranslation is refused, and updateEntry may
//    not write German into an English entry;
//  - the reference names every action only a person may do as a person's.
import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'

// the desktop app's window, with its bridge: before anything of the app loads
const written = []
const NAME = 'Musterregal.abrichten.entwurf.json'
globalThis.document = { querySelector: () => null }
globalThis.window = {
  location: { search: '' }, document: globalThis.document, addEventListener() {}, removeEventListener() {},
  electronAPI: { designWrite: async (target, content, expected) => { written.push({ target, content, expected }); return { hash: `h${written.length}`, name: NAME } } }
}

const { translator } = await import('../../scripts/lib/app.mjs')
const { default: i18n } = await import('../../src/renderer/src/i18n/index.ts')
const { useProjectStore } = await import('../../src/renderer/src/store/useProjectStore.ts')
const { useUIStore } = await import('../../src/renderer/src/store/useUIStore.ts')
const { setDesignLockSource } = await import('../../src/renderer/src/store/designLock.ts')
const { PROJECT_ACTIONS, personOnly } = await import('../../src/renderer/src/store/projectActions.ts')
const { useDesignStore, OFF } = await import('../../src/renderer/src/design/useDesignStore.ts')
const model = await import('../../src/renderer/src/design/designModel.ts')
const { runAssistantTool, acceptProposal, pendingProposals } = await import('../../src/renderer/src/assistant/run.ts')
const { useProposals } = await import('../../src/renderer/src/assistant/proposals.ts')
const { assistantContext } = await import('../../src/renderer/src/assistant/context.ts')
const { actionsReference } = await import('../../src/renderer/src/assistant/reference.ts')
const { READERS } = await import('../../src/renderer/src/assistant/readings.ts')
const { entriesRead } = await import('../../src/renderer/src/assistant/entries.ts')
const { words } = await import('../../src/renderer/src/assistant/window.ts')
const { textHash, shownText } = await import('../../src/renderer/src/utils/texts.ts')
const { collectFindings } = await import('../../src/renderer/src/utils/findings.ts')
const { findingsNow } = await import('../../src/renderer/src/utils/findingStates.ts')

const de = await translator('de')
const TARGET = '/Werkstatt/Projekte/Musterregal.abrichten.json'
const of = (s) => textHash(s)
const m = (value) => ({ value, status: 'measured' })
const board = (id, name, [x, y, z], [w, h, d], partNo, extra = {}) => ({
  id, name, width: w, height: h, depth: d, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex', color: '#d2b48c', role: 'carcass', partNo, ...extra
})
const german = (path, text, was, extra = {}) => ({ de: { [path]: { text, of: of(was), ...extra } } })
/** An invented shelf unit, its texts written in English, German beside most of them */
const sampleShelf = (more = {}) => ({
  id: 'musterregal', name: 'Sample shelf', displayUnit: 'mm', language: 'de', textLanguage: 'en', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  translations: german('name', 'Musterregal', 'Sample shelf'),
  assemblies: [{ id: 'regal', name: 'Shelf', visible: true, joints: [], translations: german('name', 'Regal', 'Shelf'), boards: [
    board('sl', 'Side left', [0, 0, 0], [18, 700, 300], 1, { translations: german('name', 'Seite links', 'Side left') }),
    // no German yet
    board('sr', 'Side right', [582, 0, 0], [18, 700, 300], 2),
    // a script wrote the German, and no person has read it
    board('fb', 'Shelf board', [18, 350, 0], [564, 19, 280], 3, { translations: german('name', 'Fachboden', 'Shelf board', { unread: 'script' }) }),
    // the German was made to an English name that has changed since: it is the older side
    board('rw', 'Back panel', [18, 0, 0], [564, 700, 8], 4, { translations: german('name', 'Rückwand alt', 'Back') })
  ] }],
  room: { elements: [{ id: 'wand', kind: 'wall', name: 'Back wall', position: { x: m(-100), y: m(0), z: m(-120) }, width: m(4000), height: m(2500), depth: m(100), facing: '+z', translations: german('name', 'Rückwand des Raums', 'Back wall') }] },
  ...more
})
const project = () => useProjectStore.getState().project
const part = (id) => project().assemblies.flatMap((a) => a.boards).find((b) => b.id === id)
const person = { at: '2026-03-01', agent: 'person', by: 'Planerin', via: 'window' }

/** The entries: a decision a person made and translated, and a question a person wrote, not yet translated */
function entries(p) {
  const ctx = { ...person, project: p }
  let d = model.emptyDesign(p.id)
  d = model.applyDesignAction(d, 'addEntry', [{ kind: 'decision', statement: 'Shelf board 19 mm', reason: 'Books are heavy.', status: 'decided', links: [{ kind: 'part', id: 'fb' }] }], ctx).design
  d = model.applyDesignAction(d, 'translateEntry', ['E1', 'de', { statement: 'Fachboden 19 mm', reason: 'Bücher sind schwer.' }], ctx).design
  d = model.applyDesignAction(d, 'addEntry', [{ kind: 'question', statement: 'Which wood for the sides?' }], ctx).design
  return d
}

beforeEach(async () => {
  written.length = 0
  await i18n.changeLanguage('de')
  setDesignLockSource(() => useUIStore.getState().workspace)
  useUIStore.getState().setWorkspace('design')
  for (const p of pendingProposals()) useProposals.getState().settle(p.id, 'discarded')
  useProjectStore.getState().loadProject(sampleShelf())
  useUIStore.setState({ projectFile: { path: TARGET, target: TARGET, hash: 'p' }, exportStatus: '' })
  useDesignStore.setState({ ...OFF, status: 'loaded', name: NAME, hash: 'e', projectTarget: TARGET, design: entries(project()), findings: null })
})

test('the assistant is told every text in the window\'s language, as a print in it says it, and its rules say how texts are written', async () => {
  const told = (language) => assistantContext({ project: project(), language, selection: ['sl', 'sr', 'fb', 'rw'], findings: '', entries: '' })
  const { stable, changing } = told('de')
  assert.match(changing, /project: "Musterregal"/)
  assert.match(changing, /texts: told in German, the window's language \(the project's texts are written in English\); a text tagged \[EN\] has no current German/)
  assert.match(changing, /\n- Regal \[id regal\]: 4 parts\n/)
  assert.match(changing, /- Regal 1 Seite links \[id sl\] · assembly Regal ·/)
  assert.match(changing, /- Regal 2 Side right \[EN\] \[id sr\]/, 'no German: the English with its tag')
  assert.match(changing, /- Regal 3 Fachboden† \[id fb\]/, 'a script wrote it and no person read it')
  assert.match(changing, /- Regal 4 Back panel \[EN\] \[id rw\]/, 'the German is older: the newer English with its tag')
  assert.doesNotMatch(changing, /Rückwand alt/, 'an older translation is never told as current')
  // the rules: how texts are told, in which language the assistant writes, and that only a person confirms
  assert.match(stable, /You are told every text in German, the language of this window/)
  assert.match(stable, /Write every text you propose in German/)
  assert.match(stable, /setTexts in the language you write it in/)
  assert.match(stable, /translateEntry/)
  assert.match(stable, /Never translate a person's wording, a quote/)
  assert.match(stable, /you cannot confirm one \(confirmTexts, confirmTranslation are the person's\)/)
  // in the English window: the English, no tags
  const en = told('en')
  assert.match(en.changing, /project: "Sample shelf"/)
  assert.match(en.changing, /- Shelf 1 Side left \[id sl\]/)
  assert.match(en.changing, /- Shelf 2 Side right \[id sr\]/)
  assert.match(en.stable, /Write every text you propose in English/)
  // a project that states no language for its texts: told as written, and the rules say so
  useProjectStore.getState().loadProject(sampleShelf({ textLanguage: undefined }))
  const plain = told('de')
  assert.match(plain.changing, /texts: as written \(the project states no language for its texts\)/)
  assert.match(plain.changing, /- Shelf 1 Side left \[id sl\]/)
  assert.match(plain.stable, /The project states no language for its texts/)
})

test('a reading finds a part in either language and says where; part_details gives each text in both languages', async () => {
  const side = await READERS.find_parts({ name: 'side' })
  assert.match(side.text, /- Regal 1 Seite links \(the name matched in English\) \[id sl\]/)
  assert.match(side.text, /- Regal 2 Side right \[EN\] \[id sr\]/)
  assert.doesNotMatch(side.text, /Side right \[EN\] \(the name matched/, 'a hit in the text told needs no remark')
  const seite = await READERS.find_parts({ name: 'seite' })
  assert.match(seite.text, /- Regal 1 Seite links \[id sl\]/)
  const details = await READERS.part_details({ ids: ['fb', 'rw'] })
  assert.match(details.text, /Regal 3 Fachboden† \[id fb\] · assembly Regal \[id regal\]/)
  assert.match(details.text, /- name: EN "Shelf board" · DE "Fachboden" \(in step; the German written by a script and read by no person \(†\)\)/)
  assert.match(details.text, /- name: EN "Back panel" · DE "Rückwand alt" \(the translation is older than its text\)/)
  // the room: an element by its name in the window's language
  const room = await READERS.room()
  assert.match(room.text, /- Rückwand des Raums \[id wand\]/)
})

test('an entry is read in the window\'s language, and an acceptance\'s reason too', async () => {
  const told = await READERS.entries({ with_texts: true })
  assert.match(told.text, /Fachboden 19 mm/)
  assert.match(told.text, /texts of these entries in both languages/)
  assert.match(told.text, /- statement: EN "Shelf board 19 mm" · DE "Fachboden 19 mm" \(in step\)/)
  // an entry that accepts a finding gives its reason in the window's language (components/findings/designFindingList):
  // the shelf board reaches into the back panel, a collision the person accepts
  const list = collectFindings(project(), { t: de, lang: 'de', unit: 'mm', part: (id) => id }, { statics: null, drillings: null, crossChecks: null, suggested: null, design: null })
  const key = list.findings.find((f) => f.kind === 'collision').key
  const ctx = { ...person, project: project(), findings: findingsNow(list, project()) }
  let d = useDesignStore.getState().design
  d = model.applyDesignAction(d, 'addEntry', [{ kind: 'decision', status: 'decided', statement: 'The overlap stays', reason: 'Wanted for air.', links: [{ kind: 'finding', id: key }] }], ctx).design
  d = model.applyDesignAction(d, 'translateEntry', ['E3', 'de', { reason: 'Gewollt für Luft.' }], ctx).design
  useDesignStore.setState({ design: d })
  assert.deepEqual(entriesRead(project(), null, words()).acceptances.map((a) => [a.entryId, a.reason]), [['E3', 'Gewollt für Luft.']])
  await i18n.changeLanguage('en')
  assert.deepEqual(entriesRead(project(), null, words()).acceptances.map((a) => [a.entryId, a.reason]), [['E3', 'Wanted for air.']])
})

test('a translation the assistant proposes lands beside the text, read by no person until a person confirms it; confirming is refused', async () => {
  const told = await runAssistantTool('propose_changes', { title: 'Seite rechts auf Deutsch', actions: [{ action: 'setTexts', args: [{ board: 'sr' }, 'de', { name: 'Seite rechts' }] }] })
  assert.equal(told.ok, true, told.text)
  const [p] = pendingProposals()
  assert.equal(p.writtenIn, 'de')
  assert.ok(p.notes.includes(de('texts.door.unread', { count: 1 })), p.notes.join(' | '))
  assert.equal(part('sr').name, 'Side right', 'a proposal changes nothing')
  assert.equal((await acceptProposal(p.id)).ok, true)
  assert.equal(part('sr').name, 'Side right', 'the English text stays as it is')
  assert.deepEqual(part('sr').translations.de.name, { text: 'Seite rechts', of: of('Side right'), unread: 'assistant' })
  assert.equal(shownText('board', part('sr'), 'name', 'de', 'en').unread, 'assistant')
  // only a person confirms, in the window
  const refused = await runAssistantTool('propose_changes', { title: 'Bestätigen', actions: [{ action: 'confirmTexts', args: [{ board: 'sr' }, 'de'] }] })
  assert.equal(refused.ok, false)
  assert.ok(refused.text.includes(de('texts.door.confirmByPerson')), refused.text)
  assert.equal(part('sr').translations.de.name.unread, 'assistant')
})

test('what a proposal adds is written in the window\'s language; a German text is never written into an English field', async () => {
  // a new part, in the German window: its texts are German, and it says so
  const added = await runAssistantTool('propose_changes', { title: 'Fachboden oben', actions: [{ action: 'addBoard', args: ['regal', { id: 'fo', name: 'Fachboden oben', width: 564, height: 19, depth: 280, position: { x: 18, y: 600, z: 0 }, materialId: 'multiplex' }] }] })
  assert.equal(added.ok, true, added.text)
  assert.equal((await acceptProposal(pendingProposals()[0].id)).ok, true)
  assert.equal(part('fo').name, 'Fachboden oben')
  assert.equal(part('fo').translations?.base, 'de')
  // renaming an English part with German words by updateBoard: refused, with the way that works
  const stray = await runAssistantTool('propose_changes', { title: 'Umbenennen', actions: [{ action: 'updateBoard', args: ['regal', 'sr', { name: 'Seite rechts' }] }] })
  assert.equal(stray.ok, false)
  assert.ok(stray.text.includes(de('texts.assistant.stray', { lang: de('texts.entries.lang.de') })), stray.text)
  assert.match(stray.text, /board sr: name "Seite rechts"/)
  assert.equal(pendingProposals().length, 0)
  // a proposal that says it writes English writes the English field
  const english = await runAssistantTool('propose_changes', { title: 'Rename', written_in: 'en', actions: [{ action: 'updateBoard', args: ['regal', 'sr', { name: 'Right side' }] }] })
  assert.equal(english.ok, true, english.text)
})

test('a variant is named in both languages and its copies keep the language of their texts', async () => {
  const told = await runAssistantTool('propose_variant', { assembly_id: 'regal', changes: [{ action: 'updateBoard', args: ['regal', 'fb', { height: 22 }] }] })
  assert.equal(told.ok, true, told.text)
  const [p] = pendingProposals()
  const [add, other] = p.actions
  assert.equal(add.action, 'addAssemblyWithBoards')
  assert.equal(add.args[0], 'Regal (Variante)', 'the app\'s word and the original\'s name in the window\'s language')
  assert.deepEqual([other.action, other.args[1], other.args[2]], ['setTexts', 'en', { name: 'Shelf (variant)' }])
  // a copy without translations of its own says that its texts are English, as the original's
  const copies = add.args[1]
  assert.deepEqual(copies.find((b) => b.name === 'Side right').translations, { base: 'en' })
  assert.equal(copies.find((b) => b.name === 'Side left').translations.de.name.text, 'Seite links')
  assert.equal((await acceptProposal(p.id)).ok, true)
  const variant = project().assemblies.find((a) => a.id === add.id)
  assert.equal(variant.name, 'Regal (Variante)')
  assert.equal(variant.translations.base, 'de')
  assert.deepEqual(variant.translations.en.name, { text: 'Shelf (variant)', of: of('Regal (Variante)'), unread: 'assistant' })
  assert.equal(variant.boards.find((b) => b.name === 'Side right').translations.base, 'en')
  // a copy of a translation a script wrote is the assistant's run's now, and still read by no person
  assert.equal(variant.boards.find((b) => b.name === 'Shelf board').translations.de.name.unread, 'assistant')
})

test('a measured value\'s source is the app\'s words in both languages, the field in the language of the element\'s texts', async () => {
  const told = await runAssistantTool('propose_measurement', { wording: 'Die Wand ist 4010 lang', mm: 4010, room: { element_id: 'wand', value: 'width' } })
  assert.equal(told.ok, true, told.text)
  const [p] = pendingProposals()
  assert.equal(p.title, de('measurement.roomTitle', { element: 'Rückwand des Raums' }))
  const [set, texts] = p.actions
  assert.equal(set.action, 'setRoomElement')
  assert.match(set.args[0].width.source, /^given by the person in the conversation with the assistant on \d{4}-\d\d-\d\d: "Die Wand ist 4010 lang"$/)
  assert.equal(texts.action, 'setTexts')
  assert.deepEqual(texts.args.slice(0, 2), [{ roomElement: 'wand' }, 'de'])
  assert.match(texts.args[2]['width.source'], /^von der Person im Gespräch mit dem Assistenten genannt am \d{4}-\d\d-\d\d: „Die Wand ist 4010 lang“$/)
})

test('entries: a translation lands as the assistant\'s, only a person confirms it, and updateEntry writes no German into an English entry', async () => {
  const told = await runAssistantTool('propose_entries', { title: 'Frage übersetzen', actions: [{ action: 'translateEntry', args: ['E2', 'de', { statement: 'Welches Holz für die Seiten?' }] }] })
  assert.equal(told.ok, true, told.text)
  const [p] = pendingProposals()
  assert.deepEqual(p.entries[0].translations, [{ lang: 'de', path: 'statement', label: de('texts.entries.field.statement'), text: 'Welches Holz für die Seiten?', quote: false }])
  assert.match(told.text, /translations it writes: DE statement: "Welches Holz für die Seiten\?"/)
  assert.match(told.text, new RegExp(`a translation reads "${de('texts.entries.unread.assistant')}"`))
  assert.equal((await acceptProposal(p.id)).ok, true)
  const e2 = JSON.parse(written[0].content).entries.find((e) => e.id === 'E2')
  assert.equal(e2.statement, 'Which wood for the sides?', 'what the entry says is not changed')
  assert.equal(e2.translations.de.statement.unread, 'assistant')
  // only a person confirms a translation, in the window
  const confirm = await runAssistantTool('propose_entries', { title: 'Bestätigen', actions: [{ action: 'confirmTranslation', args: ['E1', 'de'] }] })
  assert.equal(confirm.ok, false)
  // German written by updateEntry into an English entry: refused, with translateEntry named
  useDesignStore.setState({ hash: 'e' })
  const stray = await runAssistantTool('propose_entries', { title: 'Frage ändern', actions: [{ action: 'updateEntry', args: ['E2', { statement: 'Welches Holz?' }] }] })
  assert.equal(stray.ok, false)
  assert.match(stray.text, /translateEntry/)
  assert.match(stray.text, /E2/)
})

test('the reference names every action only a person may do as a person\'s', () => {
  const t = de
  const design = actionsReference({ about: 'design' }).text
  const personLine = design.split('\n').find((l) => l.startsWith('Only a person:'))
  // every action of the door the assistant is refused because only a person does it (store/projectActions personOnly)
  const asked = { setAssemblyOrderState: ['confirmed'], setFindingNote: ['k', { state: 'accepted' }] }
  const only = Object.keys(PROJECT_ACTIONS).filter((name) => personOnly(name, asked[name] ?? [], t, 'assistant') !== null)
  assert.ok(only.includes('confirmTexts') && only.length >= 6, only.join(', '))
  for (const name of only) assert.ok(personLine.includes(name), `${name} is named as a person's`)
  // and on the entries: confirming a translation
  const entriesText = actionsReference({ about: 'entries' }).text
  assert.match(entriesText.split('\n').find((l) => l.startsWith('Only a person:')), /confirmTranslation/)
  assert.match(entriesText, /translateEntry\(entry \| \{ bundle: id \}, lang/)
  assert.match(design, /setTexts\(target, lang/)
})

test('a key dimension\'s own line is told in the window\'s language: its readings, its finding explained, a proposal\'s effect', async () => {
  // E80: a stated key dimension named and sourced in English with German beside, out of its limits (562 inside, 600 asked)
  const kd = { id: 'k1', name: 'Clear width', a: { boardId: 'sl', face: '+x' }, b: { boardId: 'sr', face: '-x' }, target: 600, minus: 0, plus: 1, source: 'Data sheet',
    translations: { de: { name: { text: 'Lichte Breite', of: of('Clear width') }, source: { text: 'Datenblatt', of: of('Data sheet') } } } }
  useProjectStore.getState().loadProject(sampleShelf({ keyDimensions: [kd] }))
  const listed = await READERS.key_dimensions()
  assert.match(listed.text, /- K1 Lichte Breite: 600 /, listed.text)
  assert.match(listed.text, /Datenblatt/)
  assert.doesNotMatch(listed.text, /Clear width|Data sheet/, 'the stored English is not told as German')
  const details = await READERS.part_details({ ids: ['sl'] })
  assert.match(details.text, /key dimensions that name it:\n {2}- K1 Lichte Breite: /)
  const explained = await runAssistantTool('explain_finding', { key: 'keyDimension:k1' })
  assert.equal(explained.ok, true, explained.text)
  assert.match(explained.text, /key dimension K1 \[id k1\]: K1 Lichte Breite: /)
  const { checkEffect } = await import('../../src/renderer/src/assistant/propose.ts')
  const before = project()
  const after = { ...before, assemblies: before.assemblies.map((a) => ({ ...a, boards: a.boards.map((b) => (b.id === 'sr' ? { ...b, position: { ...b.position, x: 600 } } : b)) })) }
  const effect = await checkEffect(before, after, words())
  const [line] = effect.keyDimensions
  assert.equal(line.name, 'Lichte Breite')
  assert.match(line.before, /^K1 Lichte Breite: /)
  assert.match(line.after, /^K1 Lichte Breite: .*Datenblatt/)
  // in the English window, the English
  await i18n.changeLanguage('en')
  assert.match((await READERS.key_dimensions()).text, /- K1 Clear width: 600 /)
})

test('the impact report names a key dimension by the print rule, as it names the parts: an older side never as current', async () => {
  // E80: the German name was made to an English name that has changed since
  const { impactReport } = await import('../../src/renderer/src/utils/impactReport.ts')
  const kd = { id: 'k1', name: 'Clear width', a: { boardId: 'sl', face: '+x' }, b: { boardId: 'sr', face: '-x' }, target: 600, minus: 0, plus: 1,
    translations: { de: { name: { text: 'Lichte Breite alt', of: of('Width') } } } }
  useProjectStore.getState().loadProject(sampleShelf({ keyDimensions: [kd] }))
  const before = project()
  const after = { ...before, assemblies: before.assemblies.map((a) => ({ ...a, boards: a.boards.map((b) => (b.id === 'sr' ? { ...b, position: { ...b.position, x: 600 } } : b)) })) }
  const report = impactReport(before, after, de, 'de')
  const keys = report.checks.find((c) => c.check === 'keyDimensions')
  assert.deepEqual(keys.items.map((i) => i.name), ['K1 Clear width [EN]'])
  assert.doesNotMatch(JSON.stringify(report), /Lichte Breite alt|Rückwand alt/, 'an older translation is never said as current')
})
