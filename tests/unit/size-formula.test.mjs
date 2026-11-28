// A size and its formula never drift apart (decision 0015, utils/boardFormulas.ts):
// a size set by hand replaces its formula, and loading applies the formulas with the file's parameters
// and says which sizes that changed. Invented shelf unit "Regal".
import { test, beforeEach } from 'node:test'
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
const { useProjectStore } = await import('../../src/renderer/src/store/useProjectStore.ts')
const { withSizeRule } = await import('../../src/renderer/src/utils/boardFormulas.ts')

const store = () => useProjectStore.getState()
const side = () => store().project.assemblies[0].boards[0]
const board = (extra = {}) => ({ id: 'seite', name: 'Seite', width: 18, height: 700, depth: 300, position: { x: 0, y: 0, z: 0 }, ...extra })
const regal = (b, parameters = { H: 720 }) => ({ id: 'p', name: 'Regal', parameters, assemblies: [{ id: 'a', name: 'Regal', boards: [b], joints: [] }] })

beforeEach(() => { store().loadProject(regal(board({ height: 700, heightFormula: 'H - 20' }))) })

test('a size set by hand drops its formula; the next parameter change keeps the hand-set size', () => {
  store().updateBoard('a', 'seite', { height: 650 })      // a resize handle, the arrow keys
  assert.equal(side().height, 650)
  assert.equal(side().heightFormula, undefined)
  store().setParameter('H', 800)
  assert.equal(side().height, 650)
})

test('the same update with its own formula (the size field) keeps it; other sizes keep theirs', () => {
  store().updateBoard('a', 'seite', { height: 780, heightFormula: 'H - 20' })
  store().updateBoard('a', 'seite', { width: 19 })
  assert.equal(side().heightFormula, 'H - 20')
  store().setParameter('H', 800)
  assert.equal(side().height, 780)
})

test('undo brings the formula back together with the size, in one step', () => {
  store().updateBoard('a', 'seite', { height: 650 })
  useProjectStore.temporal.getState().undo()
  assert.equal(side().height, 700)
  assert.equal(side().heightFormula, 'H - 20')
})

test('an update that does not change the size leaves the formula', () => {
  assert.deepEqual(withSizeRule(board({ height: 700, heightFormula: 'H - 20' }), { height: 700 }), { height: 700 })
  assert.deepEqual(withSizeRule(board({ height: 700 }), { height: 650 }), { height: 650 })
  assert.deepEqual(withSizeRule(board({ height: 700, heightFormula: 'H - 20' }), { height: 650 }), { height: 650, heightFormula: undefined })
})

const { validateProject } = await import('../../src/renderer/src/utils/validateProject.ts')
const { describeLoadChanges, formatLoadChange } = await import('../../src/renderer/src/utils/loadChanges.ts')
const { isProjectDirty } = await import('../../src/renderer/src/store/useProjectStore.ts')

test('loading applies the formulas with the file\'s parameters and says which size changed and why', () => {
  // a script set H to 720 in the file and left the size at 500
  const raw = regal(board({ height: 500, heightFormula: 'H - 20' }))
  const changes = store().loadProject(structuredClone(raw))
  assert.equal(side().height, 700)
  assert.equal(side().heightFormula, 'H - 20')
  assert.deepEqual(changes.map((c) => formatLoadChange(c, 'de')), ['Seite: Höhe 500 → 700 (Formel „H - 20“)'])
  assert.deepEqual(changes.map((c) => formatLoadChange(c, 'en')), ['Seite: height 500 → 700 (formula "H - 20")'])
  assert.equal(isProjectDirty(store()), true)
})

test('a formula that gives no size (an unknown parameter) leaves the size, and nothing is reported', () => {
  const raw = regal(board({ height: 500, heightFormula: 'X - 20' }))
  const project = validateProject(structuredClone(raw))
  assert.equal(project.assemblies[0].boards[0].height, 500)
  assert.deepEqual(describeLoadChanges(raw, project), [])
})

test('a size that already follows its formula loads without a report', () => {
  const raw = regal(board({ height: 700, heightFormula: 'H - 20' }))
  assert.deepEqual(describeLoadChanges(raw, validateProject(structuredClone(raw))), [])
})
