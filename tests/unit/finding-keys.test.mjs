// A finding's key names what the finding is about by id (utils/findings.ts, decision 0233), so that something can point at
// a finding by it: the key stays while the finding is the same, whatever comes or goes around it. Known answers, on an
// invented shelf unit "Regal":
//  - two parts that collide have one key, whatever order the file holds the parts in;
//  - a cut-out, a machining step and an assembly step are named by their own id: the finding keeps its key when a
//    cut-out or a step before it goes, or a step is put in before it;
//  - every key's first word belongs to one check of the list (findingKindOfKey), for every key the source makes;
//  - two findings of one check about the same things share a key but for a count: both say that they are told apart by
//    their place only.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { app, translator } from '../../scripts/lib/app.mjs'
import { srcPath } from './src-paths.mjs'

const { collectFindings, findingKindOfKey, FINDING_KINDS } = await app('renderer/src/utils/findings.ts')
const { validateProject } = await app('renderer/src/utils/validateProject.ts')
const de = await translator('de')

const board = (id, w, h, d, [x, y, z], extra = {}) => ({
  id, name: id, width: w, height: h, depth: d, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 },
  materialId: 'multiplex-birke', color: '#ccbb99', ...extra
})
const carcass = () => [
  board('sl', 18, 700, 300, [0, 0, 0]), board('sr', 18, 700, 300, [582, 0, 0]),
  board('boden', 564, 18, 300, [18, 0, 0]), board('deckel', 564, 18, 300, [18, 682, 0])
]
// a shelf that reaches 8 mm into the left side: a collision
const shelf = () => board('fb', 564, 18, 300, [10, 300, 0])
const project = (boards, extra = {}) => validateProject({
  id: 'regal', name: 'Regal', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  assemblies: [{ id: 'a', name: 'Regal', visible: true, boards, joints: [] }], ...extra
})
const words = { t: de, lang: 'de', unit: 'mm', part: (id) => id }
/** Every check that costs a run named as not there, and the put-in check as asked: the list is whole */
const SOURCES = { statics: null, drillings: null, crossChecks: null, suggested: null }
const KEY = 'collision:fb:sl'
const checks = (p, sources = SOURCES) => collectFindings(p, words, { ...sources, design: null })
const collision = (list) => list.findings.find((f) => f.kind === 'collision')

test('a key names what the finding is about by id: it stays when a part, a cut-out, a machining step or an assembly step comes or goes', async () => {
  // two parts that collide: the same key whatever order the file holds them in
  const p = project([...carcass(), shelf()])
  const turned = { ...p, assemblies: p.assemblies.map((a) => ({ ...a, boards: [...a.boards].reverse() })) }
  assert.equal(collision(checks(turned)).key, KEY)

  // a cut-out off its part, after one that is fine: the first goes, the second keeps its key
  const cut = (id, x) => ({ id, shape: 'rect', x, z: 50, width: 40, depth: 40 })
  const withCuts = (cutouts) => project([...carcass(), board('rw', 564, 700, 6, [18, 0, 294], { cutouts })])
  const cutKey = (q) => checks(q).findings.filter((f) => f.kind === 'cutout').map((f) => f.key)
  assert.deepEqual(cutKey(withCuts([cut('c-gut', 100), cut('c-daneben', 5000)])), ['cutout:rw:c-daneben:outside'])
  assert.deepEqual(cutKey(withCuts([cut('c-daneben', 5000)])), ['cutout:rw:c-daneben:outside'])

  // a groove deeper than its part, after a step that is fine
  const step = (id, depth) => ({ id, kind: 'groove', edge: 'e1', face: 'max', offset: 20, width: 8, depth })
  const withSteps = (machining) => project([...carcass().filter((b) => b.id !== 'boden'), board('boden', 564, 18, 300, [18, 0, 0], { machining })])
  const stepKey = (q) => checks(q).findings.filter((f) => f.key.startsWith('machining:')).map((f) => f.key)
  assert.deepEqual(stepKey(withSteps([step('m-gut', 6), step('m-zu-tief', 30)])), ['machining:boden:m-zu-tief'])
  assert.deepEqual(stepKey(withSteps([step('m-zu-tief', 30)])), ['machining:boden:m-zu-tief'])

  // a part that needs a prop after a step: the step by its id, not by its place in the order
  const states = (at) => ({ states: [{ step: at, needSupport: [{ id: 'deckel' }], pathBroken: [], tips: [{ ids: ['sr', 'sl'], dirs: [] }], held: [], notChecked: [] }], insertion: [], reach: [] })
  const planned = (steps) => project(carcass(), { assemblySteps: steps })
  const korpus = { id: 'st-korpus', title: 'Korpus', boardIds: ['sl', 'sr', 'deckel'] }
  const buildKeys = (q, at) => collectFindings(q, words, { ...SOURCES, steps: states(at), design: null }).findings.filter((f) => f.kind === 'buildState').map((f) => f.key).sort()
  const first = buildKeys(planned([korpus, { id: 'st-boden', title: 'Boden', boardIds: ['boden'] }]), 0)
  assert.deepEqual(first, ['build:st-korpus:support:deckel', 'build:st-korpus:tips:sl,sr'])
  assert.deepEqual(buildKeys(planned([{ id: 'st-boden', title: 'Boden', boardIds: ['boden'] }, korpus]), 1), first)

  // every key's first word belongs to a check of the list, and to the finding's own
  const made = [...checks(p).findings, ...checks(withCuts([cut('c', 5000)])).findings, ...checks(withSteps([step('m', 30)])).findings,
    ...collectFindings(planned([korpus]), words, { ...SOURCES, steps: states(0), design: [{ entryId: 'E1', kinds: ['unchecked'], partIds: [], text: 'E1' }] }).findings]
  assert.ok(new Set(made.map((f) => f.kind)).size >= 6, 'the fixtures give findings of several checks')
  for (const f of made) assert.equal(findingKindOfKey(f.key), f.kind, f.key)
  // and in the source: no key is made whose first word the list cannot place (a key added later must say its check)
  const source = await readFile(srcPath('../../src/renderer/src/utils/findings.ts', import.meta.url), 'utf8')
  const heads = [...source.matchAll(/\bkey(?: =|:) [`']([A-Za-z?-]+)(?=[:`'$])/g)].map((m) => m[1])
  assert.ok(heads.length >= 30, `the keys are found in the source (${heads.length})`)
  for (const head of heads) assert.ok(FINDING_KINDS.includes(findingKindOfKey(`${head}:x`)), `a key that starts with "${head}" belongs to no check`)
  assert.equal(findingKindOfKey('crossCheck:same-parts'), 'crossCheck')
})

test('two findings of one check about the same things are told apart by a count, and say that it is by their place', () => {
  const p = project(carcass())
  const differs = (text) => ({ key: 'cut-list:size:boden', state: 'differs', partIds: ['boden'], text })
  const list = collectFindings(p, words, { ...SOURCES, crossChecks: [differs('Zuschnittliste 564, Zeichnung 560'), differs('Zuschnittliste 300, Zeichnung 298')], design: null })
  const cross = list.findings.filter((f) => f.kind === 'crossCheck')
  assert.deepEqual(cross.map((f) => f.key).sort(), ['crossCheck:cut-list:size:boden', 'crossCheck:cut-list:size:boden#2'])
  assert.ok(cross.every((f) => f.byPlace === true), 'both say that they are told apart by their place')
  // every other finding of the list has a key of its own
  assert.ok(list.findings.filter((f) => f.kind !== 'crossCheck').every((f) => !f.byPlace))
  assert.equal(new Set(list.findings.map((f) => f.key)).size, list.findings.length, 'every key once')
})
