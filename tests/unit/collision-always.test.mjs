// Collisions are found whether the overlay is on or not, among the parts that count, and the eye does
// not take a part out of them (decision 0004: the eye only hides). One place finds them
// (utils/collision.ts projectCollisions); the overlay and the light in the HUD only read it.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { readFile } from 'node:fs/promises'
import { srcPath } from './src-paths.mjs'

registerHooks({
  resolve(spec, ctx, next) {
    try { return next(spec, ctx) } catch (e) {
      if (spec.startsWith('.') && !/\.\w+$/.test(spec)) return next(spec + '.ts', ctx)
      throw e
    }
  }
})
const { projectCollisions, overlapDepth } = await import('../../src/renderer/src/utils/collision.ts')

const board = (id, w, h, d, pos) => ({
  id, name: id, width: w, height: h, depth: d,
  position: { x: pos[0], y: pos[1], z: pos[2] }, rotation: { x: 0, y: 0, z: 0 },
  materialId: 'spanplatte', color: '#fff'
})
// a shelf unit "Regal": a side panel and a shelf pushed 5 mm into it; a variant that does not count
const side = board('seite', 18, 720, 300, [0, 0, 0])
const shelf = board('boden', 564, 18, 300, [13, 300, 0])
const variant = board('variante', 564, 18, 300, [10, 300, 0])
const project = {
  assemblies: [
    { id: 'a1', name: 'Regal', visible: true, boards: [side, shelf], joints: [] },
    { id: 'a2', name: 'Variante', visible: false, boards: [variant], joints: [] }
  ]
}

test('the parts that count collide; an unticked assembly does not', () => {
  const found = projectCollisions(project)
  assert.equal(found.length, 1)
  assert.deepEqual([found[0].boardIdA, found[0].boardIdB].sort(), ['boden', 'seite'])
  assert.equal(overlapDepth(found[0].overlapAABB), 5)
})

test('the same parts give the same list (computed once per change of the parts)', () => {
  assert.equal(projectCollisions(project), projectCollisions(project))
  const moved = { assemblies: [{ ...project.assemblies[0], boards: [side, { ...shelf, position: { x: 18, y: 300, z: 0 } }] }, project.assemblies[1]] }
  assert.deepEqual(projectCollisions(moved), [])
})

test('the overlay and the HUD read the one rule, not a copy, and the eye does not filter it', async () => {
  const read = (rel) => readFile(srcPath(`../../src/renderer/src/${rel}`, import.meta.url), 'utf8')
  const overlay = await read('components/overlays/CollisionOverlay3D.tsx')
  const hud = await read('components/overlays/ContextHUD.tsx')
  for (const [name, src] of [['CollisionOverlay3D', overlay], ['ContextHUD', hud]]) {
    assert.match(src, /projectCollisions\(/, `${name} reads projectCollisions`)
    assert.doesNotMatch(src, /detectCollisions(3D)?\(/, `${name} has no collision search of its own`)
    assert.doesNotMatch(src, /useViewHidden|hiddenParts/, `${name}: a part the eye hides still collides`)
  }
  // the overlay computes nothing itself while it is off: the HUD counts without it
  assert.doesNotMatch(overlay, /showCollisionOverlay\)\s*return \[\]/)
})
