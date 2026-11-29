// Levelling and compensation (decision 0153, utils/compensation) and design variants (decision 0157, utils/variants).
// Before: a levelling foot was a loose part at a fixed place, and a key dimension could name a part to take up its
// deviation that nothing knew to be one; variants were assemblies to tick, compared by ticking back and forth.
// Known answers on an invented base cabinet "Musterunterschrank" on adjustable feet:
//  - a foot marked as taking up −10 / +15 mm in height; a key dimension 2 mm too low that names it: within its range;
//    19 mm too high: beyond; a key dimension naming a part not marked: "not marked"; one along another axis: said;
//  - the step that installs the foot says where compensation is planned, with the key dimension;
//  - a compensation that takes up nothing, or along no axis, is dropped on loading, reported;
//  - two variants of the shelf (one chipboard, one oak, kept as two assemblies): parts, materials, weight, the statics
//    and the open findings side by side; the part only in one variant is named; choosing B ticks exactly B, one undo step.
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
const { compensationNotes, compensationAtStep, cleanCompensation, takesUp } = await import('../../src/renderer/src/utils/compensation.ts')
const { summarizeVariant, compareVariants, withCounting, countingIds } = await import('../../src/renderer/src/utils/variants.ts')
const { validateProject } = await import('../../src/renderer/src/utils/validateProject.ts')
const { describeLoadChanges } = await import('../../src/renderer/src/utils/loadChanges.ts')
const { useProjectStore } = await import('../../src/renderer/src/store/useProjectStore.ts')

const part = (id, w, h, d, x, y, z, extra = {}) => ({ id, name: id, width: w, height: h, depth: d, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', color: '#ddd', ...extra })
const foot = { kind: 'foot', axis: 'y', minusMm: 10, plusMm: 15, note: 'Stellfuß 100–125' }

function cabinet(target) {
  return {
    id: 'p', name: 'Musterunterschrank', displayUnit: 'mm', language: 'de', createdAt: 'x', updatedAt: 'x',
    assemblies: [{ id: 'u', name: 'Unterschrank', visible: true, joints: [], boards: [
      part('fuss', 40, 100, 40, 0, 0, 0, { compensation: foot }),
      part('boden', 600, 19, 560, 0, 100, 0),
      part('seite', 19, 700, 560, 0, 119, 0),
      part('platte', 600, 30, 600, 0, 819, 0)
    ] }],
    assemblySteps: [{ id: 's1', title: 'Füße', boardIds: ['fuss'] }, { id: 's2', title: 'Korpus', boardIds: ['boden', 'seite', 'platte'] }],
    keyDimensions: [
      { id: 'k1', name: 'Arbeitshöhe', a: { boardId: 'fuss', face: '-y' }, b: { boardId: 'platte', face: '+y' }, target, minus: 0, plus: 1, compensatedBy: 'fuss', checkStepId: 's2' },
      { id: 'k2', name: 'Seite', a: { boardId: 'boden', face: '+y' }, b: { boardId: 'platte', face: '-y' }, target: 700, minus: 0, plus: 0, compensatedBy: 'seite' },
      { id: 'k3', name: 'Breite', a: { boardId: 'seite', face: '-x' }, b: { boardId: 'platte', face: '+x' }, target: 600, minus: 0, plus: 0, compensatedBy: 'fuss' }
    ]
  }
}

test('a key dimension out by 2 mm lies within the foot\'s range, by 7 too much beyond it; not marked and another axis are said', () => {
  // the model gives 849 from the floor to the top of the worktop
  const low = Object.fromEntries(compensationNotes(cabinet(851)).map((n) => [n.check.dim.id, n.state]))
  assert.deepEqual(low, { k1: 'within', k2: 'notMarked', k3: 'otherAxis' })
  assert.equal(compensationNotes(cabinet(842))[0].state, 'within', '7 mm too high: the foot can give 10 less')
  assert.equal(compensationNotes(cabinet(830))[0].state, 'beyond', '19 mm too high: more than the foot can give')
})

test('the range: too large asks the part to give less, too small more', () => {
  assert.equal(takesUp(foot, 7), true)
  assert.equal(takesUp(foot, 11), false)
  assert.equal(takesUp(foot, -15), true)
  assert.equal(takesUp(foot, -16), false)
})

test('where compensation is planned: the step that installs the foot, with what names it', () => {
  const at = compensationAtStep(cabinet(851), 's1')
  assert.deepEqual(at.parts.map((p) => [p.board.id, p.notes.map((n) => [n.check.dim.id, n.state])]), [['fuss', [['k1', 'within'], ['k3', 'otherAxis']]]])
  assert.deepEqual(at.warnings.map((n) => n.check.dim.id), ['k3'])
  assert.deepEqual(compensationAtStep(cabinet(851), 's2').parts, [])
})

test('loading: a compensation that takes up nothing or along no axis is dropped, reported; a good one is kept unchanged', () => {
  assert.equal(cleanCompensation({ kind: 'shim', axis: 'y' }), undefined)
  assert.equal(cleanCompensation({ kind: 'shim', axis: 'w', plusMm: 3 }), undefined)
  assert.deepEqual(cleanCompensation({ kind: 'strip', axis: 'x', plusMm: 20, minusMm: 2000 }), { kind: 'strip', axis: 'x', plusMm: 20 })
  const raw = cabinet(851)
  raw.assemblies[0].boards[1].compensation = { kind: 'shim', axis: 'y' }
  const changes = describeLoadChanges(raw, validateProject(structuredClone(raw)))
  assert.deepEqual(changes.map((c) => [c.kind, c.where, c.field]), [['removed', 'boden', 'compensation']])
  const store = () => useProjectStore.getState()
  store().loadProject(cabinet(851))
  store().setCompensation('u', 'boden', { kind: 'shim', axis: 'y', plusMm: 5 })
  assert.deepEqual(store().project.assemblies[0].boards[1].compensation, { kind: 'shim', axis: 'y', plusMm: 5 })
  store().setCompensation('u', 'boden', { kind: 'shim', axis: 'y' })
  assert.deepEqual(store().project.assemblies[0].boards[1].compensation, { kind: 'shim', axis: 'y', plusMm: 5 }, 'one that takes up nothing changes nothing')
  store().setCompensation('u', 'boden', null)
  assert.equal(store().project.assemblies[0].boards[1].compensation, undefined)
})

// two variants of a shelf as two assemblies, one ticked
function variants() {
  return {
    id: 'v', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: 'x', updatedAt: 'x',
    assemblies: [
      { id: 'A', name: 'Spanplatte', shortName: 'Regal', visible: true, joints: [], boards: [
        part('a1', 19, 720, 300, 0, 0, 0, { role: 'carcass' }), part('a2', 19, 720, 300, 581, 0, 0, { role: 'carcass' }), part('a3', 600, 19, 300, 0, 720, 0, { role: 'carcass' })] },
      { id: 'B', name: 'Eiche', shortName: 'Eiche', visible: false, joints: [], boards: [
        part('b1', 19, 720, 300, 0, 0, 0, { role: 'carcass', materialId: 'eiche' }), part('b2', 19, 720, 300, 581, 0, 0, { role: 'carcass', materialId: 'eiche' }),
        part('b3', 600, 19, 300, 0, 720, 0, { role: 'carcass', materialId: 'eiche' }), part('b4', 562, 19, 300, 19, 300, 0, { role: 'carcass', materialId: 'spanplatte' })] }
    ]
  }
}

test('two variants side by side: parts, materials, weight, statics and findings; the part only in B is named', () => {
  const p = variants()
  const a = summarizeVariant(withCounting(p, ['A']), 20, 'de')
  const b = summarizeVariant(withCounting(p, ['B']), 20, 'de')
  assert.equal(a.parts.length, 3)
  assert.equal(b.parts.length, 4)
  assert.deepEqual(a.materials.map((m) => [m.name, m.thickness, m.count]), [['Spanplatte', 19, 3]])
  assert.deepEqual(b.materials.map((m) => [m.name, m.count]), [['Eiche', 3], ['Spanplatte', 1]])
  assert.ok(b.weightKg > a.weightKg, 'oak is heavier, and there is a shelf more')
  assert.equal(b.sameMaterial, 1, 'the chipboard shelf beside the oak top of about its size is a finding')
  assert.equal(a.sameMaterial, 0)
  const sum = (s) => Object.values(s.statics).reduce((x, y) => x + y, 0)
  assert.ok(sum(a) > 0 && sum(b) > 0)
  const cmp = compareVariants(a, b)
  assert.equal(cmp.onlyB.length + cmp.changed.length + cmp.onlyA.length > 0, true)
  assert.deepEqual(countingIds(p), ['A'])
})

test('choosing a variant ticks exactly its assemblies, one undo step; an unknown id alone changes nothing', () => {
  const store = () => useProjectStore.getState()
  store().loadProject(variants())
  const before = store().project
  store().setCountingAssemblies(['B'])
  assert.deepEqual(store().project.assemblies.map((a) => [a.id, a.visible]), [['A', false], ['B', true]])
  useProjectStore.temporal.getState().undo()
  assert.equal(store().project, before)
  store().setCountingAssemblies(['gibtsnicht'])
  assert.equal(store().project, before)
})
