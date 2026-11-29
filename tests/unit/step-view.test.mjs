// Guards a step's own picture view (AssemblyStep.view, utils/stepView, decision 0184): the file keeps it and loading
// reports one that does not read; the store sets and clears it in the assembly workspace too (part of the plan); the
// line pictures of the instruction and the binder look from it, and a step without one is drawn as before, byte for
// byte. Invented data: a shelf unit "Regal".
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
const mem = new Map([['abrichten-welcomed', '1']])
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) }
})
const { cleanStepView, stepViewDirection, stepViewPreset, STEP_VIEW_PRESETS } = await import('../../src/renderer/src/utils/stepView.ts')
const { validateProject } = await import('../../src/renderer/src/utils/validateProject.ts')
const { describeLoadChanges, formatLoadChange } = await import('../../src/renderer/src/utils/loadChanges.ts')
const { assemblyLinePictureSvgs } = await import('../../src/renderer/src/utils/assemblyLinePictures.ts')
const { planAssembly } = await import('../../src/renderer/src/utils/assemblySteps.ts')
const { useProjectStore } = await import('../../src/renderer/src/store/useProjectStore.ts')
const { useUIStore } = await import('../../src/renderer/src/store/useUIStore.ts')

const board = (id, w, h, d, [x, y, z]) => ({ id, name: id, width: w, height: h, depth: d, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex-birke', color: '#ccbb99' })
const raw = (view) => ({
  id: 'p', name: 'Regal', assemblies: [{ id: 'a', name: 'Regal', visible: true, joints: [], boards: [
    board('sl', 18, 700, 300, [0, 0, 0]), board('sr', 18, 700, 300, [582, 0, 0]), board('boden', 564, 18, 300, [18, 0, 0])
  ] }],
  assemblySteps: [{ id: 's0', title: 'Seiten', boardIds: ['sl', 'sr'] }, { id: 's1', title: 'Boden', boardIds: ['boden'], ...(view === undefined ? {} : { view }) }]
})

test('a view is a direction that is not zero and a framing it knows', () => {
  assert.deepEqual(cleanStepView({ from: { x: 0, y: 1, z: 0 }, frame: 'step' }), { from: { x: 0, y: 1, z: 0 }, frame: 'step' })
  assert.deepEqual(cleanStepView({ from: { x: -1, y: 0.8, z: 1.35 }, frame: 'odd' }), { from: { x: -1, y: 0.8, z: 1.35 } })
  for (const bad of [null, 3, { from: { x: 0, y: 0, z: 0 } }, { from: { x: 'a', y: 0, z: 1 } }, { from: { x: 1e9, y: 0, z: 0 } }, {}]) assert.equal(cleanStepView(bad), undefined, JSON.stringify(bad))
  const d = stepViewDirection(undefined)
  assert.ok(Math.abs(Math.hypot(...d) - 1) < 1e-12)
  assert.equal(stepViewPreset(undefined), 'fixed')
  assert.equal(stepViewPreset({ from: STEP_VIEW_PRESETS.backLeft }), 'backLeft')
  assert.equal(stepViewPreset({ from: { x: 2, y: 1.6, z: -2.7 } }), 'backRight', 'its length does not matter')
  assert.equal(stepViewPreset({ from: { x: 0.1, y: 0.2, z: 0.3 } }), 'custom')
})

test('the file keeps a view; one that does not read is left out and the load report says so', () => {
  const kept = validateProject(raw({ from: { x: -1, y: 0.8, z: 1.35 }, frame: 'step' }))
  assert.deepEqual(kept.assemblySteps[1].view, { from: { x: -1, y: 0.8, z: 1.35 }, frame: 'step' })
  assert.equal('view' in kept.assemblySteps[0], false, 'a step without one gets none')
  assert.deepEqual(describeLoadChanges(raw({ from: { x: -1, y: 0.8, z: 1.35 }, frame: 'step' }), kept), [])
  const bad = raw({ from: { x: 0, y: 0, z: 0 } })
  const changes = describeLoadChanges(bad, validateProject(bad))
  assert.equal(changes.length, 1)
  assert.equal(changes[0].kind, 'removed')
  assert.match(formatLoadChange(changes[0], 'de'), /Montageschritt 2, Bildansicht/)
  assert.match(formatLoadChange(changes[0], 'en'), /assembly step 2, picture view/)
})

test('the store sets and clears a step view, also in the assembly workspace; one undo step each', () => {
  const store = () => useProjectStore.getState()
  store().loadProject(raw(undefined))
  useUIStore.getState().setWorkspace('assembly')
  try {
    const past = () => useProjectStore.temporal.getState().pastStates.length
    const before = past()
    store().setAssemblyStepView('s1', { from: { x: 0, y: 1, z: 0 } })
    assert.deepEqual(store().project.assemblySteps[1].view, { from: { x: 0, y: 1, z: 0 } })
    assert.equal(past(), before + 1)
    const same = store().project
    store().setAssemblyStepView('s1', { from: { x: 0, y: 0, z: 0 } })   // does not read: nothing changes
    store().setAssemblyStepView('s1', { from: { x: 0, y: 1, z: 0 } })   // the same: nothing changes
    assert.equal(store().project, same)
    store().setAssemblyStepView('s1', null)
    assert.equal('view' in store().project.assemblySteps[1], false)
  } finally {
    useUIStore.getState().setWorkspace('design')
  }
})

test('the line pictures look from a step\'s own view; a step without one is drawn as before', () => {
  const plain = validateProject(raw(undefined))
  const viewed = validateProject(raw({ from: { x: 0, y: 0.25, z: -1 }, frame: 'step' }))
  const a = assemblyLinePictureSvgs(plain, planAssembly(plain), 'Linienbild')
  const b = assemblyLinePictureSvgs(viewed, planAssembly(viewed), 'Linienbild')
  assert.equal(b.overview, a.overview, 'the overview keeps the fixed view')
  assert.equal(b.steps[0], a.steps[0], 'a step without a view of its own is the same picture')
  assert.notEqual(b.steps[1], a.steps[1], 'the step with its own view is seen from there')
  // from the back, the right side panel is on the left of the picture: the x of its faces is smaller
  assert.match(b.steps[1], /<polygon/)
})
