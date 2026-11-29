// The findings of the modelling tools in the one list of findings (decision 0180): "same function, same material"
// (utils/sameMaterial, decision 0152) and the compensation of a key dimension (utils/compensation, decision 0153). Both
// tools worked their findings out for their own views only; the list of every check did not know them.
// Known answers, on invented data (a kitchen run "Musterzeile", a base cabinet "Musterunterschrank"):
//  - four carcass sides of one size, one of them oak: one warning naming that side with its material, and what most of
//    the group have; it leads to the tool's own view; with a reason recorded on the side it is accepted and no finding;
//  - parts without a role are not compared: said for the record, never counted as something found;
//  - a key dimension whose compensating part is not marked, or compensates in another direction, or can take up less
//    than the model is off: a warning each, in the tool's own words; one whose part takes the deviation up is for the
//    record; a dimension that names no compensating part gives no such finding.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { app, translator } from '../../scripts/lib/app.mjs'

const { validateProject } = await app('renderer/src/utils/validateProject.ts')
const { collectFindings, FINDING_KINDS, ATTENTION } = await app('renderer/src/utils/findings.ts')
const { sameMaterialFindings } = await app('renderer/src/utils/sameMaterial.ts')
const { compensationNotes, compensationNoteText } = await app('renderer/src/utils/compensation.ts')
const de = await translator('de')
const en = await translator('en')

const words = (t, lang) => ({ t, lang, unit: 'mm', part: (id) => id })
const sources = { statics: null, drillings: null, crossChecks: null }
const side = (id, x, extra = {}) => ({ id, name: id, width: 19, height: 720, depth: 560, position: { x, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', color: '#ddd', role: 'carcass', ...extra })
const run = (boards) => validateProject({ id: 'p', name: 'Musterzeile', displayUnit: 'mm', language: 'de', assemblies: [{ id: 'a', name: 'Zeile', visible: true, joints: [], boards }] })
const sides = (extra = {}) => [side('s1', 0), side('s2', 600), side('s3', 1200), side('s4', 1800, { materialId: 'eiche', ...extra })]

test('a side in another material than the others of its group is a warning, with what most of them have', () => {
  const p = run(sides())
  const { findings } = collectFindings(p, words(de, 'de'), sources)
  const same = findings.filter((f) => f.kind === 'sameMaterial')
  assert.equal(same.length, 1)
  const f = same[0]
  assert.equal(f.severity, 'warning')
  assert.deepEqual(f.partIds, ['s4'])
  assert.deepEqual(f.detail, { view: 'sameMaterial' })
  assert.equal(f.text, 'Korpus, gleiche Größe (4 Teile): s4 (Eiche 19 mm) – Die meisten: Spanplatte 19 mm')
  assert.equal(collectFindings(p, words(en, 'en'), sources).findings.find((x) => x.kind === 'sameMaterial').text,
    'Carcass, same size (4 parts): s4 (Oak 19 mm) – Most of them: Chipboard 19 mm')
  // the same finding as the tool's own view counts
  assert.equal(sameMaterialFindings(p).findings.length, 1)
  assert.ok(ATTENTION.includes(f.severity), 'counted by the light')
})

test('a reason recorded on the part accepts the finding: it leaves the list', () => {
  const p = run(sides({ materialReason: 'Sichtseite am Ende der Zeile' }))
  assert.equal(sameMaterialFindings(p).findings[0].state, 'accepted')
  assert.deepEqual(collectFindings(p, words(de, 'de'), sources).findings.filter((f) => f.kind === 'sameMaterial'), [])
})

test('parts without a role are not compared: for the record, not counted as found', () => {
  const p = run([side('s1', 0, { role: undefined }), side('s2', 600, { role: undefined, materialId: 'eiche' }), side('s3', 1200)])
  const same = collectFindings(p, words(de, 'de'), sources).findings.filter((f) => f.kind === 'sameMaterial')
  assert.deepEqual(same.map((f) => [f.severity, f.text, f.partIds]), [['info', '2 Teile ohne Bauteilart werden nicht verglichen', []]])
  // every part has its role: nothing to say
  assert.deepEqual(collectFindings(run(sides().slice(0, 3)), words(de, 'de'), sources).findings.filter((f) => f.kind === 'sameMaterial'), [])
})

const part = (id, w, h, d, x, y, z, extra = {}) => ({ id, name: id, width: w, height: h, depth: d, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', color: '#ddd', ...extra })
const foot = { kind: 'foot', axis: 'y', minusMm: 10, plusMm: 15, note: 'Stellfuß 100–125' }
/** The model gives 849 mm from the floor to the top of the worktop */
const cabinet = (target) => validateProject({
  id: 'p', name: 'Musterunterschrank', displayUnit: 'mm', language: 'de',
  assemblies: [{ id: 'u', name: 'Unterschrank', visible: true, joints: [], boards: [
    part('fuss', 40, 100, 40, 0, 0, 0, { compensation: foot }),
    part('boden', 600, 19, 560, 0, 100, 0),
    part('seite', 19, 700, 560, 0, 119, 0),
    part('platte', 600, 30, 600, 0, 819, 0)
  ] }],
  keyDimensions: [
    { id: 'k1', name: 'Arbeitshöhe', a: { boardId: 'fuss', face: '-y' }, b: { boardId: 'platte', face: '+y' }, target, minus: 0, plus: 1, compensatedBy: 'fuss' },
    { id: 'k2', name: 'Seite', a: { boardId: 'boden', face: '+y' }, b: { boardId: 'platte', face: '-y' }, target: 700, minus: 0, plus: 0, compensatedBy: 'seite' },
    { id: 'k3', name: 'Breite', a: { boardId: 'seite', face: '-x' }, b: { boardId: 'platte', face: '+x' }, target: 600, minus: 0, plus: 0, compensatedBy: 'fuss' },
    { id: 'k4', name: 'Tiefe', a: { boardId: 'platte', face: '-z' }, b: { boardId: 'platte', face: '+z' }, target: 600, minus: 0, plus: 0 }
  ]
})

test('compensation: not marked, another direction and too small are warnings; taken up is for the record', () => {
  const p = cabinet(851)   // 2 mm too low: the foot can give 15 more
  const w = words(de, 'de')
  const found = collectFindings(p, w, sources).findings.filter((f) => f.kind === 'compensation')
  const by = Object.fromEntries(found.map((f) => [f.key, f]))
  assert.deepEqual(Object.keys(by).sort(), ['compensation:k1', 'compensation:k2', 'compensation:k3'], 'k4 names no compensating part')
  assert.deepEqual([by['compensation:k1'].severity, by['compensation:k2'].severity, by['compensation:k3'].severity], ['info', 'warning', 'warning'])
  assert.deepEqual(by['compensation:k2'].partIds, ['seite'])
  assert.deepEqual(by['compensation:k2'].detail, { view: 'keyDimensions' })
  // the tool's own sentences
  const notes = compensationNotes(p)
  for (const n of notes) assert.equal(by[`compensation:${n.check.dim.id}`].text, compensationNoteText(n, de, 'de', w.part))
  assert.match(by['compensation:k2'].text, /^K2 Seite: seite soll die Abweichung aufnehmen/)
  // the key dimension itself stays what it is: out of its limits, critical, beside the note that the foot takes it up
  assert.equal(collectFindings(p, w, sources).findings.find((f) => f.key === 'keyDimension:k1').severity, 'critical')

  // 19 mm too high: more than the foot can give
  const beyond = collectFindings(cabinet(830), w, sources).findings.find((f) => f.key === 'compensation:k1')
  assert.equal(beyond.severity, 'warning')
  assert.match(beyond.text, /mehr, als fuss aufnehmen kann/)
})

test('both kinds are kinds of the list, with their words in both languages', () => {
  for (const kind of ['sameMaterial', 'compensation']) {
    assert.ok(FINDING_KINDS.includes(kind))
    for (const t of [de, en]) assert.notEqual(t(`findings.kind.${kind}`), `findings.kind.${kind}`)
  }
  for (const t of [de, en]) assert.notEqual(t('findings.detail.sameMaterial'), 'findings.detail.sameMaterial')
})
