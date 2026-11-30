// The load path goes on through a part its joints lift (decision 0301): a part that is pulled up by more than it carries
// hands the pull to what holds it down, and the path follows it there, whether the part is rated or not checked (its
// strength not known). Before, the path followed only what presses, and stopped at such a part: "has a support, but
// nothing on from it reaches the floor". Invented frame "Musterregal": a lever on a trestle whose short end is screwed to a
// post, which it lifts; the post is screwed to the sill the trestle stands on; a small bracket hangs on the post.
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
globalThis.performance ??= { now: () => Date.now() }
const sim = await import('../../src/renderer/src/services/static-sim.ts')
const { getMaterialById } = await import('../../src/renderer/src/data/materials.ts')

const bd = (id, x0, x1, y0, y1, z0, z1, extra = {}) => ({ id, name: id, width: x1 - x0, height: y1 - y0, depth: z1 - z0,
  position: { x: x0, y: y0, z: z0 }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex-birke', color: '#fff', ...extra })
const SCREW = [{ id: 's', type: 'wood_screw', diameter: 5, length: 80, quantity: 2, headType: 'countersunk', material: 'steel' }]
const j = (a, b) => ({ id: `${a}-${b}`, type: 'screw', boardA: a, boardB: b, position: { x: 0, y: 0, z: 0 }, fasteners: SCREW })
/** An old timber whose strength is not known (as a grade "unknown" gives it): its parts are not checked */
const OLD = { ...getMaterialById('fichte'), id: 'altholz', name: 'Altholz', nameEn: 'Old timber', bendingStrength: 0 }

/** `post`: the post's material; `sillY`: where the sill lies (0: on the floor) */
function frame({ post = 'altholz', sillY = 0 } = {}) {
  const boards = [
    bd('schwelle', -50, 450, sillY, sillY + 40, 0, 100, { materialId: 'fichte', role: 'substructure' }),
    bd('pfosten', 0, 50, sillY + 40, 300, 0, 100, { materialId: post, role: 'substructure' }),
    bd('bock', 300, 400, sillY + 40, 300, 0, 100, { role: 'substructure' }),
    // the lever: on the trestle, its short end screwed onto the post; its payload lies mostly beyond the trestle
    bd('hebel', 0, 1000, 300, 340, 0, 100, { role: 'shelf' }),
    bd('konsole', 50, 150, 200, 220, 0, 100, { role: 'substructure' })
  ]
  sim.clearStaticCache()
  return sim.simulateStatics(boards, { payloadKg: 20, joints: [j('pfosten', 'schwelle'), j('hebel', 'pfosten'), j('konsole', 'pfosten')], customMaterials: [OLD] })
}

test('a post the lever lifts hands the pull to the sill, and the bracket on it reaches the floor through it', () => {
  for (const post of ['altholz', 'fichte']) {
    const s = frame({ post })
    const p = s.results.get('pfosten')
    // the post is pulled up by more than it carries, and hands that to the sill it is screwed to
    assert.ok(p.totalLoadN < 0, `${post}: ${p.totalLoadN}`)
    assert.ok(p.reactions.some((r) => r.to === 'schwelle' && r.F < 0))
    // before, the bracket's path stopped at the post: "has a support, but nothing on from it reaches the floor"
    assert.equal(s.results.get('konsole').loadPath, undefined, post)
    assert.equal(s.pathBroken, 0, post)
  }
  // a post of old timber stays what the model can say of it: not checked, its strength not known
  const p = frame().results.get('pfosten')
  assert.deepEqual([p.status, p.notChecked], ['notChecked', { reason: 'materialValues', missing: ['bendingStrength'] }])
})

test('the path still ends where what holds the post down is held by nothing', () => {
  // the sill 10 mm above the floor, on nothing: the bracket's load goes via the post to the sill, and ends there
  const s = frame({ sillY: 10 })
  assert.equal(s.results.get('schwelle').status, 'unsupported')
  assert.deepEqual(s.results.get('konsole').loadPath, { endsIn: ['schwelle'], chain: ['pfosten', 'schwelle'], why: 'nothing' })
})
