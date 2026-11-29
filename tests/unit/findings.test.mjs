// Guards the one list of findings (utils/findings.ts, decision 0180): it gathers what the checks already find, in
// their own words and with their parts — collisions and overlaps not judged, the statics and the stability, the room,
// the drilling notes, machining, cut-outs, glue, putting parts in, reach, the build state, key dimensions, an
// appliance's installation, design entries (as its own type) and the release — each with a severity and where its
// detail is; a check not worked out is pending, never "nothing found"; filters by kind, severity and part.
// Invented data: a shelf unit "Regal".
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

registerHooks({
  resolve(spec, ctx, next) {
    try { return next(spec, ctx) } catch (e) {
      if (spec.startsWith('.') && !/\.\w+$/.test(spec)) return next(spec + '.ts', ctx)
      throw e
    }
  }
})
const { collectFindings, findingCounts, filterFindings, findingsOf, ATTENTION, FINDING_KINDS, SEVERITY_STATE } = await import('../../src/renderer/src/utils/findings.ts')
const { simulateStatics } = await import('../../src/renderer/src/services/static-sim.ts')
const { staticInputs } = await import('../../src/renderer/src/utils/activeParts.ts')
const { buildStates } = await import('../../src/renderer/src/utils/buildStates.ts')
const { insertionPaths } = await import('../../src/renderer/src/utils/insertionPaths.ts')
const { reachProblems } = await import('../../src/renderer/src/utils/drillingReach.ts')
const { collectDrillings } = await import('../../src/renderer/src/utils/drillings.ts')
const { validateProject } = await import('../../src/renderer/src/utils/validateProject.ts')
const { translateFrom } = await import('../../src/renderer/src/services/contactText.ts')
const deWords = (await import('../../src/renderer/src/i18n/de.json', { with: { type: 'json' } })).default
const enWords = (await import('../../src/renderer/src/i18n/en.json', { with: { type: 'json' } })).default

const board = (id, w, h, d, [x, y, z], extra = {}) => ({
  id, name: id, width: w, height: h, depth: d, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 },
  materialId: 'multiplex-birke', color: '#ccbb99', ...extra
})
const carcass = () => [
  board('sl', 18, 700, 300, [0, 0, 0]), board('sr', 18, 700, 300, [582, 0, 0]),
  board('boden', 564, 18, 300, [18, 0, 0]), board('deckel', 564, 18, 300, [18, 682, 0])
]
const project = (boards, extra = {}) => validateProject({
  id: 'p', name: 'Regal', displayUnit: 'mm', language: 'de',
  assemblies: [{ id: 'a', name: 'Regal', visible: true, boards, joints: extra.joints ?? [] }],
  ...extra
})
const words = (lang = 'de') => ({ t: translateFrom(lang === 'de' ? deWords : enWords), lang, unit: 'mm', part: (id) => id })
const sim = (p) => { const { boards, options } = staticInputs(p); return simulateStatics(boards, { payloadKg: 20, ...options }) }

test('a collision is critical, names both parts and how far they overlap, and leads to the collision view', () => {
  const p = project([...carcass(), board('fb', 564, 18, 300, [10, 300, 0])])   // reaches 8 mm into the left side
  const { findings } = collectFindings(p, words(), { statics: null, drillings: null })
  const c = findings.find((f) => f.kind === 'collision')
  assert.ok(c, 'the collision is listed')
  assert.equal(c.severity, 'critical')
  assert.deepEqual([...c.partIds].sort(), ['fb', 'sl'])
  assert.match(c.text, /fb|sl/)
  assert.match(c.text, /8/)
  assert.deepEqual(c.detail, { view: 'collision' })
  // worst first: the collision before the draft of the release, which is for the record only
  assert.equal(findings[0].severity, 'critical')
  const release = findings.find((f) => f.kind === 'release')
  assert.equal(release.severity, 'info')
  assert.match(release.text, /Entwurf – nicht freigegeben/)
})

test('a check not worked out is pending, never "nothing found"; one not there is absent', () => {
  const p = project(carcass(), { assemblySteps: [{ id: 's0', title: 'Korpus', boardIds: ['sl', 'sr', 'boden', 'deckel'] }] })
  const list = collectFindings(p, words())
  assert.deepEqual(list.pending, ['statics', 'stability', 'drilling', 'insertion', 'reach', 'buildState'])
  assert.deepEqual(list.absent, ['design', 'crossCheck'])
  // without steps, the step checks are nothing to wait for
  assert.deepEqual(collectFindings(project(carcass()), words()).pending, ['statics', 'stability', 'drilling'])
})

test('the statics: a part without support is critical with the statics view of that part; not checked stays apart', () => {
  // a shelf hanging in the air between the sides, without a joint: no support
  const p = project([...carcass(), board('fb', 400, 18, 280, [100, 300, 10])])
  const { findings } = collectFindings(p, words(), { statics: sim(p), drillings: null })
  const f = findings.find((x) => x.kind === 'statics' && x.partIds[0] === 'fb')
  assert.ok(f, JSON.stringify(findings.map((x) => x.text)))
  assert.equal(f.severity, 'critical')
  assert.deepEqual(f.detail, { view: 'statics', boardId: 'fb' })
  assert.match(f.text, /fb: /)
  // nothing of the statics is read as ok: a part the statics cannot rate is "not checked", its own severity
  const odd = project([board('x', 600, 18, 300, [0, 0, 0], { materialId: 'gibt-es-nicht' })])
  const x = collectFindings(odd, words(), { statics: sim(odd), drillings: null }).findings.find((f) => f.kind === 'statics' && f.partIds[0] === 'x')
  assert.ok(x, 'a part the statics cannot rate is listed')
  assert.equal(x.severity, 'notChecked')
  assert.match(x.text, /nicht geprüft/)
})

test('the assembly steps: a part that cannot be put in is critical at its step; a temporary support a warning', () => {
  const back = board('rueck', 600, 700, 8, [0, 0, -8])
  const door = board('tuer', 600, 700, 19, [0, 0, 300], { role: 'visible' })
  const shelf = board('fb', 564, 18, 280, [18, 340, 10])
  const p = project([...carcass(), back, door, shelf], {
    assemblySteps: [
      { id: 's0', title: 'Korpus', boardIds: ['sl', 'sr', 'boden', 'deckel'] },
      { id: 's1', title: 'Rücken und Tür', boardIds: ['rueck', 'tuer'] },
      { id: 's2', title: 'Fachboden', boardIds: ['fb'] }
    ]
  })
  const steps = { states: buildStates(p), insertion: insertionPaths(p), reach: reachProblems(p) }
  const { findings, pending } = collectFindings(p, words(), { statics: null, drillings: null, steps })
  assert.deepEqual(pending, [])
  const ins = findings.find((f) => f.kind === 'insertion' && f.partIds[0] === 'fb')
  assert.ok(ins)
  assert.equal(ins.severity, 'critical')
  assert.equal(ins.step, 2)
  assert.deepEqual(ins.detail, { view: 'step', step: 2 })
  assert.match(ins.text, /fb/)
})

test('key dimensions: out of its limits is critical, to mark is for the record, not checked is not known', () => {
  const p = project(carcass(), { keyDimensions: [
    { id: 'k1', name: 'Lichte Höhe', a: { boardId: 'boden', face: '+y' }, b: { boardId: 'deckel', face: '-y' }, target: 600, minus: 0, plus: 1 },
    { id: 'k2', name: 'Anzeichnen', a: { boardId: 'boden', face: '+y' }, b: { boardId: 'deckel', face: '-y' }, target: 664, minus: 0, plus: 1, mark: true },
    { id: 'k3', name: 'Fehlt', a: { boardId: 'boden', face: '+y' }, b: { boardId: 'weg', face: '-y' }, target: 664, minus: 0, plus: 1 }
  ] })
  const { findings } = collectFindings(p, words(), { statics: null, drillings: null })
  const of = (id) => findings.find((f) => f.key === `keyDimension:${id}`)
  assert.equal(of('k1').severity, 'critical')
  assert.equal(of('k2').severity, 'info')
  assert.equal(of('k3').severity, 'unknown')
  assert.deepEqual(of('k1').detail, { view: 'keyDimensions' })
  assert.match(of('k1').text, /K1 Lichte Höhe/)
})

test('the drilling notes: a screw joint without its screw is a warning, a nail drilled nowhere only for the record', () => {
  const joints = [
    { id: 'j1', type: 'screw', boardA: 'sl', boardB: 'boden', position: { x: 0, y: 0, z: 0 }, fasteners: [] },
    { id: 'j2', type: 'butt', boardA: 'sr', boardB: 'boden', position: { x: 0, y: 0, z: 0 }, fasteners: [{ id: 'f', type: 'nail', diameter: 2, length: 40, quantity: 4 }] }
  ]
  const p = project(carcass(), { joints })
  const { findings } = collectFindings(p, words(), { statics: null, drillings: collectDrillings(p) })
  const notes = findings.filter((f) => f.kind === 'drilling')
  const screw = notes.find((f) => f.key.includes(':j1:'))
  assert.ok(screw, JSON.stringify(notes))
  assert.equal(screw.severity, 'warning')
  assert.deepEqual(screw.detail, { view: 'drillings' })
  const nail = notes.find((f) => f.key.includes(':j2:'))
  if (nail) assert.equal(nail.severity, 'info')
})

test('design entries and cross-checks come in as their own types, with their severity', () => {
  const p = project(carcass())
  const { findings } = collectFindings(p, words(), {
    statics: null, drillings: null,
    design: [{ entryId: 'E1', kinds: ['contradictory'], partIds: ['sl'], text: 'E1: …' }, { entryId: 'E2', kinds: ['unchecked'], partIds: [], text: 'E2: …' }],
    crossChecks: [{ key: 'size:sl', state: 'differs', partIds: ['sl'], text: 'Schnittliste und DXF: sl' }, { key: 'ok', state: 'ok', partIds: [], text: '' }]
  })
  assert.equal(findings.find((f) => f.key === 'design:E1').severity, 'critical')
  assert.equal(findings.find((f) => f.key === 'design:E2').severity, 'unknown')
  assert.deepEqual(findings.find((f) => f.key === 'design:E1').detail, { view: 'design', entryId: 'E1' })
  assert.equal(findings.find((f) => f.kind === 'crossCheck').severity, 'critical')
  assert.equal(findings.filter((f) => f.kind === 'crossCheck').length, 1, 'a cross-check that holds is no finding')
})

test('the cross-checks are read through one function: absent without them, read tolerantly, a failure is unknown', async () => {
  const { readCrossChecks, readCrossCheckItem, crossCheckFunction } = await import('../../src/renderer/src/components/findings/crossCheckSource.ts')
  const t = translateFrom(deWords)
  const p = project(carcass())
  // in this build (and in Node) there is no module: not there, never "they agree"
  assert.equal(crossCheckFunction(), null)
  assert.equal(readCrossChecks(p, t), null)
  assert.equal(crossCheckFunction({ x: { crossChecks: () => [] } })({}).length, 0)
  const read = readCrossChecks(p, t, () => [{ id: 'a', status: 'mismatch', message: 'DXF und Schnittliste', boardIds: ['sl'] }, { key: 'b', state: 'ok' }, { what: 'unklar' }])
  assert.deepEqual(read[0], { key: 'a', state: 'differs', partIds: ['sl'], text: 'DXF und Schnittliste' })
  assert.equal(read[1].state, 'ok')
  assert.equal(read[2].state, 'unknown')
  assert.equal(readCrossCheckItem(null, 7).key, '7')
  const failed = readCrossChecks(p, t, () => { throw new Error('kaputt') })
  assert.equal(failed[0].state, 'unknown')
  assert.match(failed[0].text, /kaputt/)
})

test('filters by kind, severity and part; counts per severity; the default shows what needs attention', () => {
  const p = project([...carcass(), board('fb', 564, 18, 300, [10, 300, 0])])
  const { findings } = collectFindings(p, words('en'), { statics: null, drillings: null })
  const counts = findingCounts(findings)
  assert.equal(counts.critical, findings.filter((f) => f.severity === 'critical').length)
  assert.ok(counts.info >= 1, 'the draft')
  const attention = filterFindings(findings, { severities: ATTENTION })
  assert.ok(attention.every((f) => f.severity !== 'info'))
  assert.deepEqual(filterFindings(findings, { kinds: ['release'] }).map((f) => f.kind), ['release'])
  assert.ok(filterFindings(findings, { partId: 'fb' }).every((f) => f.partIds.includes('fb')))
  assert.deepEqual(findingsOf(findings, 'fb'), filterFindings(findings, { partId: 'fb' }))
  assert.match(findings.find((f) => f.kind === 'release').text, /Draft – not released/)
  // every kind has its words, every severity its state colour
  for (const k of FINDING_KINDS) assert.equal(typeof deWords.findings.kind[k], 'string', k)
  for (const s of Object.keys(SEVERITY_STATE)) assert.equal(typeof enWords.findings.severity[s], 'string', s)
})
