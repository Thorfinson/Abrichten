// Guards the checks the window works out in the background (services/checkJobs, decision 0260): one implementation,
// two ways to call it. A job gives what the direct call a script makes gives — the statics as the window runs them, the
// checks of every assembly step as the findings document reads them, the suggested order as suggestSteps names it —
// and survives the copy into a worker and back unchanged; the same job again is the result kept for it; a step's title
// is no part of the job of the step checks. Invented data: the row of cabinets "Musterzeile" (tests/e2e/large-fixture.ts).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { deserialize, serialize } from 'node:v8'
import { readFile } from 'node:fs/promises'
import { app } from '../../scripts/lib/app.mjs'
import { srcPath } from './src-paths.mjs'

const { largeKitchen } = await import('../e2e/large-fixture.ts')
const { validateProject } = await app('renderer/src/utils/validateProject.ts')
const { runCheckJob, stepsProject, clearCheckJobs } = await app('renderer/src/services/checkJobs.ts')
const { sameStepsInput, stepsInputOf } = await app('renderer/src/store/useCheckRuns.ts')
const { staticInputs } = await app('renderer/src/utils/activeParts.ts')
const { simulateStatics } = await app('renderer/src/services/static-sim.ts')
const { gradedMaterials } = await app('renderer/src/utils/materialGrades.ts')
const { buildStates } = await app('renderer/src/utils/buildStates.ts')
const { insertionPaths } = await app('renderer/src/utils/insertionPaths.ts')
const { reachProblems } = await app('renderer/src/utils/drillingReach.ts')
const { insertionBySuggestedOrder } = await app('renderer/src/utils/insertionSuggested.ts')
const { suggestSteps, stepsOfOrder } = await app('renderer/src/utils/assemblySteps.ts')

const canonical = (x) => JSON.stringify(x, (k, v) => {
  if (k === 'durationMs' || k === 'solved') return undefined
  if (v instanceof Map) return { map: [...v] }
  if (v instanceof Set) return { set: [...v] }
  if (ArrayBuffer.isView(v)) return Array.from(v)
  return v
})
/** As the result arrives from a worker: a structured copy */
const copied = (x) => deserialize(serialize(x))
const project = () => validateProject(largeKitchen({ cabinets: 3, wall: 1 }))

test('the statics job gives the statics a direct run gives, and arrives from the worker unchanged', () => {
  clearCheckJobs()
  const p = project()
  const job = { kind: 'statics', assemblies: p.assemblies, customMaterials: gradedMaterials(p), customHardware: p.customHardware, hardwareBridges: p.hardwareBridges, payloadKg: 20 }
  const { boards, options } = staticInputs({ assemblies: p.assemblies, customMaterials: gradedMaterials(p), customHardware: p.customHardware, hardwareBridges: p.hardwareBridges })
  const direct = simulateStatics(boards, { payloadKg: 20, ...options })
  const result = runCheckJob(copied(job))
  assert.equal(canonical(result), canonical(direct))
  assert.equal(canonical(copied(result)), canonical(direct), 'nothing in the result is lost in the copy (no functions, maps and typed arrays as they are)')
  assert.equal(runCheckJob(copied(job)), result, 'the same job again: the result kept for it')
})

test('the steps job gives what the findings document reads; a project without steps asks the suggested order', () => {
  clearCheckJobs()
  const p = project()
  const r = runCheckJob(copied({ kind: 'steps', project: stepsProject(p) }))
  assert.equal(canonical(r), canonical({ steps: { states: buildStates(p), insertion: insertionPaths(p), reach: reachProblems(p) }, suggested: null }))
  // the ways by themselves, for the step's picture: the same as in the long run (decision 0465)
  assert.equal(canonical(runCheckJob(copied({ kind: 'ways', project: stepsProject(p) }))), canonical({ insertion: insertionPaths(p), reach: reachProblems(p) }))
  const bare = { ...p, assemblySteps: [] }
  const r0 = runCheckJob({ kind: 'steps', project: stepsProject(bare) })
  assert.equal(canonical(r0), canonical({ steps: null, suggested: insertionBySuggestedOrder(bare)?.problems ?? null }))
})

test('a step\'s title, note or view is no part of the job of the step checks', () => {
  const p = project()
  const renamed = { ...p, assemblySteps: p.assemblySteps.map((s, i) => (i === 2 ? { ...s, title: 'Anders', note: 'Notiz', view: { from: 'left' } } : s)) }
  assert.equal(JSON.stringify(stepsProject(renamed)), JSON.stringify(stepsProject(p)))
  const moved = { ...p, assemblySteps: p.assemblySteps.map((s, i) => (i === 2 ? { ...s, boardIds: s.boardIds.slice(1) } : s)) }
  assert.notEqual(JSON.stringify(stepsProject(moved)), JSON.stringify(stepsProject(p)), 'the parts of a step are')
  // built on the bench (decision 0457): the checks in the worker judge its parts as one piece, so the job must say so
  const bench = { ...p, assemblySteps: p.assemblySteps.map((s, i) => (i === 2 ? { ...s, bench: true } : s)) }
  assert.deepEqual(stepsProject(bench).assemblySteps.map((s) => s.bench === true), p.assemblySteps.map((_, i) => i === 2))
  assert.equal(sameStepsInput(stepsInputOf(p), stepsInputOf(bench)), false, 'ticking it asks the checks again')
})

test('how the materials are bought is part of the job: it says which plates are one part', () => {
  clearCheckJobs()
  // two plates of one piece with a joint between them, of a material that comes as sheets, and then as bars: cut from a
  // sheet they are put together, bought as an angle they are one part (utils/supplyUnits onePartOf, decision 0472)
  const plate = (id, x, width, height, extra = {}) => ({ id, name: `Musterplatte ${id}`, width, height, depth: 600, position: { x, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex-birke', color: '#ccbb99', ...extra })
  const sheets = {
    ...project(), assemblies: [{ id: 'a', name: 'Musterregal', visible: true, boards: [plate('steg', 0, 18, 200), plate('fuss', 18, 100, 18, { pieceOf: 'steg' })],
      joints: [{ id: 'j', type: 'glued', boardA: 'steg', boardB: 'fuss', position: { x: 18, y: 9, z: 300 }, fasteners: [] }] }],
    assemblySteps: [{ id: 's1', title: 'Musterschritt', boardIds: ['steg', 'fuss'] }]
  }
  const bars = { ...sheets, materialStock: { 'multiplex-birke': [{ kind: 'bar', lengthMm: 2000 }] } }
  assert.equal(sameStepsInput(stepsInputOf(sheets), stepsInputOf(bars)), false, 'another way of buying asks the checks again')
  const inWorker = (p) => canonical(runCheckJob(copied({ kind: 'ways', project: stepsProject(p) })))
  for (const p of [sheets, bars]) assert.equal(inWorker(p), canonical({ insertion: insertionPaths(p), reach: reachProblems(p) }))
  assert.notEqual(inWorker(sheets), inWorker(bars), 'and gives another answer')
})

test('the suggested order from the job, named in the window, is the order suggestSteps gives', () => {
  clearCheckJobs()
  const p = project()
  const title = (kind, path, bay, joining) => [kind, path ?? '', bay ?? '', (joining ?? []).join('+')].join('/')
  for (const keep of [0, 3]) {
    let n = 0, m = 0
    const direct = suggestSteps(p, title, () => `s${++n}`, { keep })
    // the job gives the order with the numbers it was chosen by (decision 0337): the window names its steps
    const chosen = copied(runCheckJob(copied({ kind: 'suggest', project: stepsProject(p), keep })))
    const kept = p.assemblySteps.slice(0, keep)
    assert.deepEqual([...kept, ...stepsOfOrder(chosen.order, title, () => `s${++m}`)], direct, `keep ${keep}`)
    assert.deepEqual(Object.keys(chosen).sort(), ['afterLoad', 'chosen', 'held', 'kindChanges', 'order', 'reach', 'shutOut', 'wishes', 'withSupport'], `keep ${keep}`)
    assert.equal(chosen.chosen, true)
  }
})

test('the worker runs the jobs and nothing else; the window asks for them in one place', async () => {
  const worker = await readFile(srcPath('../../src/renderer/src/services/checks.worker.ts', import.meta.url), 'utf8')
  assert.match(worker, /import \{ runCheckJob, type CheckJob \} from '\.\/checkJobs'/)
  assert.equal((worker.match(/^import /gm) ?? []).length, 1, 'the worker imports the jobs only')
  const client = await readFile(srcPath('../../src/renderer/src/services/checkWorker.ts', import.meta.url), 'utf8')
  // bundled by Vite from this form only, from the page's own origin (worker-src 'self')
  assert.match(client, /new Worker\(new URL\('\.\/checks\.worker\.ts', import\.meta\.url\), \{ type: 'module'/)
  const page = await readFile(srcPath('../../src/renderer/index.html', import.meta.url), 'utf8')
  assert.match(page, /worker-src 'self';/)
})
