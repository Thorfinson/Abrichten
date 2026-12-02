// The joins of spec 13 (decision 0446): what one output says of another builder's texts is said through the output's
// own resolver — in its language, with its tags and "†", counted once in its head line — and the rules two parts
// had twice are one. Known answers on an invented shelf "Musterregal" whose texts are written in German, each with its
// English beside it but the back panel's name; the batten's English a script wrote that no person has read.
//  - the binder says the bar plan's pieces, the compensation's note in a step's checks, a fastener's note and a key
//    dimension under a drawing in its language, and counts them;
//  - the exported set counts its findings and its instruction through their own resolvers;
//  - a key dimension's name is said as a sentence says a text: in the window with its tag, on paper counted;
//  - a cut-out's purpose is one rule (cutoutPurposeText), a cut-out no path can name keeps its purpose as written;
//  - a table's row is one rule for both files (takeTextRow): a field that moved on since lands as older;
//  - a row of a list finds its parts by the labels of the list's language;
//  - each finding notes what it said, so a print of some of them counts theirs only;
//  - a cross-check's finding is keyed by the difference's own key, which no language changes.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { app, translator } from '../../scripts/lib/app.mjs'

const { writeText, textsOf, textHash, takeTextRow } = await app('renderer/src/utils/texts.ts')
const { printTextsOf } = await app('renderer/src/utils/textMarks.ts')
const { validateProject } = await app('renderer/src/utils/validateProject.ts')
const { binderHtml } = await app('renderer/src/utils/binder.ts')
const { workshopOutput } = await app('renderer/src/utils/machiningOutput.ts')
const { releaseMarkOf } = await app('renderer/src/utils/releaseText.ts')
const { DEFAULT_BAR_SETTINGS } = await app('renderer/src/utils/barCutting.ts')
const { planSetSpecs } = await app('renderer/src/utils/planSet.ts')
const { documentSet, defaultDocumentSettings } = await app('renderer/src/utils/documentSet.ts')
const { keyDimensionChecks, keyDimName } = await app('renderer/src/utils/keyDims.ts')
const { cutoutPurposeText } = await app('renderer/src/utils/roomText.ts')
const { partIdsByRow } = await app('renderer/src/components/manufacturing/partRows.ts')
const { partLabelsIn } = await app('renderer/src/utils/partLabel.ts')
const { collectFindings } = await app('renderer/src/utils/findings.ts')
const { findingWords } = await app('renderer/src/utils/findingsDocument.ts')
const { recordingTexts } = await app('renderer/src/utils/cutListDocument.ts')
const { crossCheckFindings } = await app('renderer/src/components/findings/crossCheckSource.ts')

const T = { de: await translator('de'), en: await translator('en') }
const DATE = new Date('2026-02-03T12:00:00')

const board = (id, name, size, pos, extra = {}) => ({
  id, name, width: size[0], height: size[1], depth: size[2], position: { x: pos[0], y: pos[1], z: pos[2] }, rotation: { x: 0, y: 0, z: 0 },
  materialId: 'spanplatte', color: '#d2b48c', ...extra
})
const screw = (id) => ({ id, type: 'wood_screw', diameter: 4, length: 40, quantity: 2, headType: 'countersunk', material: 'steel' })
const en = (kind, owner, path, text, by = 'person') => writeText(kind, owner, path, 'en', text, by === 'person' ? { by } : { by: 'script' }, 'de')

function musterregal() {
  let p = {
    id: 'musterregal', name: 'Musterregal', displayUnit: 'mm', language: 'de', textLanguage: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-02-03T10:00:00.000Z',
    assemblies: [{ id: 'regal', name: 'Regal', visible: true, boards: [
      board('seite-l', 'Seite links', [18, 720, 300], [0, 0, 0], { partNo: 1 }),
      board('boden', 'Boden', [564, 18, 300], [18, 0, 0], { partNo: 2, compensation: { kind: 'shim', axis: 'y', minusMm: 5, plusMm: 5, note: 'Keil' } }),
      board('fach', 'Fachboden', [564, 18, 280], [18, 360, 0], { partNo: 3 }),
      board('rueckwand', 'Rückwand', [600, 720, 8], [0, 0, -8], { partNo: 4, materialId: 'hdf' }),
      board('leiste', 'Leiste', [564, 40, 40], [18, 680, 0], { partNo: 5, materialId: 'fichte' })
    ], joints: [
      { id: 'j1', type: 'screw', boardA: 'boden', boardB: 'seite-l', position: { x: 0, y: 0, z: 0 }, fasteners: [screw('f1')], note: 'vorbohren' }
    ] }],
    assemblySteps: [{ id: 's1', title: 'Korpus', boardIds: ['seite-l', 'boden', 'fach', 'rueckwand', 'leiste'] }],
    keyDimensions: [{ id: 'k1', name: 'Lichte Höhe', a: { boardId: 'boden', face: '+y' }, b: { boardId: 'fach', face: '-y' }, target: 342, minus: 0, plus: 1, checkStepId: 's1' }]
  }
  p = en('project', p, 'name', 'Sample shelf')
  const names = { 'seite-l': 'Side left', boden: 'Bottom', fach: 'Shelf board', leiste: 'Batten' }
  const a = p.assemblies[0]
  const boards = a.boards.map((b) => {
    let x = names[b.id] ? en('board', b, 'name', names[b.id], b.id === 'leiste' ? 'script' : 'person') : b
    if (b.id === 'boden') x = en('board', x, 'compensation.note', 'wedge')
    return x
  })
  const joints = a.joints.map((j) => en('joint', j, 'note', 'pre-drill'))
  p = { ...p, assemblies: [{ ...en('assembly', a, 'name', 'Shelf'), boards, joints }] }
  p.assemblySteps = p.assemblySteps.map((s) => en('step', s, 'title', 'Carcass'))
  p.keyDimensions = p.keyDimensions.map((k) => en('keyDimension', k, 'name', 'Clear height'))
  return validateProject(p)
}

const binderOf = (p, lang, sections, tx) => binderHtml(p, {
  sections, date: DATE, sheet: { widthMm: 2800, heightMm: 2070, kerfMm: 3 }, bars: DEFAULT_BAR_SETTINGS,
  workshop: workshopOutput(p, T[lang], lang), planSheets: planSetSpecs([]), planRevision: 'Rev. 1'
}, { t: T[lang], lang, release: releaseMarkOf(p, T[lang], lang), ...(tx ? { tx } : {}) })

test('the binder says what other builders make in its language and counts it once', () => {
  const p = musterregal()
  const tx = printTextsOf(p, 'en')
  const html = binderOf(p, 'en', ['bars', 'drawings', 'assembly'], tx)
  // the bar plan's piece: the batten in English, with "†" (a script's, not read by a person)
  assert.match(html, /<small>[^<]*Batten†[^<]*<\/small>/, 'the bar plan names its piece in the binder\'s language')
  assert.doesNotMatch(html, /Leiste/)
  // the fastener's note, the compensation's note in the step's checks, the key dimension under a drawing
  assert.match(html, /, pre-drill</)
  assert.doesNotMatch(html, /vorbohren/)
  assert.match(html, /wedge/)
  assert.doesNotMatch(html, /Keil/)
  assert.match(html, /K1 Clear height/)
  assert.doesNotMatch(html, /Lichte Höhe/)
  // counted once for the whole binder: the back panel in German, the batten not read
  assert.deepEqual(tx.tally(), { lang: 'en', stated: true, tagged: 1, unread: 1 })
  // in German: the texts as written
  const de = binderOf(p, 'de', ['bars', 'assembly'])
  assert.match(de, /Leiste/)
  assert.match(de, /, vorbohren</)
  assert.match(de, /Keil/)
})

test('the exported set counts its findings and its instruction through their own resolvers', () => {
  const p = musterregal()
  const set = documentSet(p, { ...defaultDocumentSettings(p), pictures: 'lines' }, { t: T.en, lang: 'en' }, ['findings', 'instruction'])
  for (const document of ['findings', 'instruction']) {
    const f = set.files.find((x) => x.document === document)
    assert.ok(f, document)
    assert.ok(f.texts, `${document}: counted, not "not counted"`)
  }
  const instruction = set.files.find((x) => x.document === 'instruction')
  assert.deepEqual(instruction.texts, { tagged: 1, unread: 1 }, 'the back panel in German, the batten not read')
  assert.match(instruction.content, /wedge/)
})

test('a key dimension\'s name: in the window with its tag, on paper counted', () => {
  const p = musterregal()
  const [c] = keyDimensionChecks(p)
  assert.equal(keyDimName(c, textsOf(p, 'en')), 'Clear height')
  assert.equal(keyDimName(c, textsOf(p, 'de')), 'Lichte Höhe')
  assert.equal(keyDimName(c, 'en'), 'Lichte Höhe', 'only a language: as the file holds it')
  const untranslated = { ...c, dim: { ...c.dim, translations: undefined } }
  assert.equal(keyDimName(untranslated, textsOf(p, 'en')), 'Lichte Höhe [DE]')
  const print = printTextsOf(p, 'en')
  assert.equal(keyDimName(untranslated, print), 'Lichte Höhe [DE]')
  assert.equal(print.tally().tagged, 1, 'a print counts it')
})

test('a cut-out\'s purpose: one rule, in the output\'s language; a cut-out no path names keeps its purpose', () => {
  let b = board('fach', 'Fachboden', [564, 18, 280], [0, 0, 0], { cutouts: [{ id: 'kabel', x: 1, z: 1, width: 10, depth: 10, purpose: 'Kabel' }, { id: 'a.b', x: 30, z: 1, width: 10, depth: 10, purpose: 'Rohr' }] })
  b = en('board', b, 'cutouts[id:kabel].purpose', 'Cable')
  const p = { textLanguage: 'de', assemblies: [] }
  const t = (k, v) => T.en(k, v)
  assert.equal(cutoutPurposeText(b.cutouts[0], undefined, t, { tx: textsOf(p, 'en'), board: b }), T.en('room.purpose.print', { what: 'Cable' }))
  assert.equal(cutoutPurposeText(b.cutouts[1], undefined, t, { tx: textsOf(p, 'en'), board: b }), T.en('room.purpose.print', { what: 'Rohr' }), 'known defect E55: as written')
  assert.equal(cutoutPurposeText(b.cutouts[0], undefined, t), T.en('room.purpose.print', { what: 'Kabel' }), 'without the output\'s texts: as written')
})

test('a table\'s row is one rule for both files: a field that moved on since lands as older', () => {
  const owner = { id: 'b1', name: 'Bottom' }
  const row = { old: 'Boden', new: 'Floor' }
  const moved = takeTextRow('board', owner, 'name', row, 'de', 'script', 'en')
  assert.equal(moved.did, 'older')
  assert.deepEqual(moved.owner.translations, { de: { name: { text: 'Boden', of: textHash('Floor'), unread: 'script' } } })
  const inStep = takeTextRow('board', { id: 'b1', name: 'Floor' }, 'name', row, 'de', 'person', 'en')
  assert.equal(inStep.did, 'taken')
  assert.equal(inStep.owner.translations.de.name.unread, undefined, 'a person\'s table is read')
  assert.equal(takeTextRow('board', owner, 'name', { old: 'Bottom', new: 'Bottom' }, 'de', 'script', 'en').did, 'same')
  assert.equal(takeTextRow('board', owner, 'name', { old: 'Bottom', new: 'Bottom' }, 'en', 'script', 'en').did, 'skipped')
  // an entry, by the same rule
  const entry = { id: 'E1', kind: 'decision', status: 'decided', statement: 'Worktop in granite' }
  assert.equal(takeTextRow('entry', entry, 'statement', { old: 'Arbeitsplatte aus Granit', new: 'Worktop in granite' }, 'de', 'script', 'en').did, 'taken')
})

test('a row of a list finds its parts by the labels of the list\'s language', () => {
  const p = musterregal()
  const tx = textsOf(p, 'en')
  const labels = partLabelsIn(p.assemblies, tx)
  const ids = partIdsByRow(p.assemblies, tx)
  assert.equal(ids({ labels: [labels.get('boden')] }), 'boden')
  assert.match(labels.get('boden'), /^Shelf /, 'the English label')
})

test('each finding notes what it said: a print of some of them counts theirs only', () => {
  const p = musterregal()
  const rec = recordingTexts(printTextsOf(p, 'en'))
  const heard = { take: rec.take, by: new Map() }
  const list = collectFindings(p, findingWords(p, T.en, 'en', rec.say, heard), { statics: null, steps: null, drillings: null, design: null, crossChecks: null, suggested: null })
  assert.ok(list.findings.length > 0)
  for (const f of list.findings) assert.ok(heard.by.has(f.key), `${f.key}: noted`)
  // what the findings about the back panel said names the back panel, and no other finding's texts
  const named = (f) => (heard.by.get(f.key) ?? []).filter((s) => s.owner?.id === 'rueckwand')
  const about = list.findings.filter((f) => f.partIds.includes('rueckwand'))
  for (const f of about) assert.ok(named(f).length > 0, `${f.key} said the back panel's name`)
})

test('a cross-check\'s finding is keyed by the difference\'s own key, the same in both languages', () => {
  const p = musterregal()
  const report = (part) => ({ checks: [{ id: 'sheets', a: 'nesting', b: 'orderList', compared: 1, differences: [{ what: 'count', part, key: 'sheet:spanplatte:18', expected: '2', found: '1' }] }], differences: 1 })
  const de = crossCheckFindings(report('Spanplatte 18 mm'), p, T.de)
  const enF = crossCheckFindings(report('Chipboard 18 mm'), p, T.en)
  assert.equal(de[0].key, 'sheets:count:sheet:spanplatte:18')
  assert.equal(de[0].key, enF[0].key)
})
