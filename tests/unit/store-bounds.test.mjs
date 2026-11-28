// The store never makes a part the file check would refuse (E14): a size or position beyond 100 m,
// from a drag, a nudge, a resize or any other change, is refused and said, so the file and the
// auto-save always open again. The rule is the file check's own (utils/validateProject boardProblem).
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
const { setDesignLockedNotice } = await import('../../src/renderer/src/store/designLock.ts')
const { validateProject } = await import('../../src/renderer/src/utils/validateProject.ts')

const store = () => useProjectStore.getState()
const shelf = () => store().project.assemblies[0].boards[0]
const said = []
setDesignLockedNotice((kind) => said.push(kind))

beforeEach(() => {
  said.length = 0
  store().loadProject({ id: 'p', name: 'Regal', assemblies: [{ id: 'a', name: 'Regal', boards: [
    { id: 'boden', name: 'Boden', width: 600, height: 18, depth: 300, position: { x: 99_990, y: 0, z: 0 } }
  ], joints: [] }] })
})

test('a nudge or drag past 100 m is refused and said; the project still opens again', () => {
  store().nudgeBoards('a', ['boden'], { x: 20, y: 0, z: 0 })
  assert.equal(shelf().position.x, 99_990)
  assert.deepEqual(said, ['outOfRange'])
  store().updateBoard('a', 'boden', { position: { x: -100_001, y: 0, z: 0 } })
  assert.equal(shelf().position.x, 99_990)
  assert.doesNotThrow(() => validateProject(JSON.parse(JSON.stringify(store().project))))
})

test('a size beyond 100 m, or not above 0, is refused too; a move within bounds goes through', () => {
  store().updateBoard('a', 'boden', { width: 100_001 })
  store().updateBoard('a', 'boden', { height: 0 })
  assert.equal(shelf().width, 600)
  assert.equal(shelf().height, 18)
  store().nudgeBoards('a', ['boden'], { x: 10, y: 0, z: 0 })
  assert.equal(shelf().position.x, 100_000)
  assert.deepEqual(said, ['outOfRange', 'outOfRange'])
})

test('a refused change adds no undo step', () => {
  const steps = useProjectStore.temporal.getState().pastStates.length
  store().nudgeBoards('a', ['boden'], { x: 20, y: 0, z: 0 })
  assert.equal(useProjectStore.temporal.getState().pastStates.length, steps)
})
