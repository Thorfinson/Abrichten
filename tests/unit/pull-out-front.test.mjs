// A drawer pulls out toward its front (decision 0302): the part that carries the runner pulls out toward the front it
// or its assembly states (Board.front, Assembly.front), whichever way its parts were drawn; only without a front along
// its own depth axis, as before (decision 0051). One rule (utils/pullOut) for the statics' runner pair and the pulled-out
// check. Before, a drawer in a run along a side wall, its box sides drawn with their length along the travel, ran across
// itself: "runner: no part stands beside the drawer", and the box was without support. Invented cabinet "Musterküche".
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
const { staticInputs } = await import('../../src/renderer/src/utils/activeParts.ts')
const { pullOutAxis } = await import('../../src/renderer/src/utils/pullOut.ts')
const { drawerMotion } = await import('../../src/renderer/src/utils/drawerTravel.ts')

const bd = (id, x0, x1, y0, y1, z0, z1, extra = {}) => ({ id, name: id, width: x1 - x0, height: y1 - y0, depth: z1 - z0,
  position: { x: x0, y: y0, z: z0 }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex-birke', color: '#fff', ...extra })
const SCREW = [{ id: 's', type: 'wood_screw', diameter: 4, length: 40, quantity: 2, headType: 'countersunk', material: 'steel' }]
const j = (a, b) => ({ id: `${a}-${b}`, type: 'screw', boardA: a, boardB: b, position: { x: 0, y: 0, z: 0 }, fasteners: SCREW })
/** An invented runner pair: 12.5–13 mm beside the box, 450 long, 30 kg per pair */
const RUNNER = { id: 'musterauszug', name: 'Musterauszug 450', nameEn: 'Sample runner 450', category: 'slides', unitPrice: 20, bridgesMm: [12.5, 13], nominalLengthMm: 450, loadCapacityKg: 30 }

/**
 * A base cabinet in a run along the left wall, its front toward +x: sides standing across z, bottom and top screwed
 * between them. In it a drawer box 12.7 mm from each side, drawn by hand: its sides with their length along x (the
 * travel), 16 mm thick along z; the pair is entered once, on the left box side. The drawer is a child assembly that
 * states no front of its own. `front`: the cabinet's front (missing: none stated).
 */
function kitchen(front = '+x') {
  const t = 18, W = 600, H = 720, D = 560, s = 16, gap = 12.7, y0 = 200, h = 150, a0 = 20, a1 = 470, c0 = t + gap, c1 = W - t - gap
  const carcass = [bd('seite-a', 0, D, 0, H, 0, t), bd('seite-b', 0, D, 0, H, W - t, W), bd('boden', 0, D, 0, t, t, W - t), bd('deckel', 0, D, H - t, H, t, W - t)]
  const DR = { role: 'drawer' }
  const box = [
    bd('kasten-l', a0, a1, y0, y0 + h, c0, c0 + s, { ...DR, hardware: [{ hardwareId: RUNNER.id, quantity: 1 }] }), bd('kasten-r', a0, a1, y0, y0 + h, c1 - s, c1, DR),
    bd('kasten-vorn', a1 - s, a1, y0, y0 + h, c0 + s, c1 - s, DR), bd('kasten-hinten', a0, a0 + s, y0, y0 + h, c0 + s, c1 - s, DR),
    bd('kasten-boden', a0 + s, a1 - s, y0, y0 + 16, c0 + s, c1 - s, DR)
  ]
  return {
    id: 'p', name: 'Musterküche', customHardware: [RUNNER],
    assemblies: [
      { id: 'unterschrank', name: 'Unterschrank', visible: true, ...(front ? { front } : {}), boards: carcass,
        joints: [j('boden', 'seite-a'), j('boden', 'seite-b'), j('deckel', 'seite-a'), j('deckel', 'seite-b')] },
      { id: 'auszug', name: 'Auszug', visible: true, parentId: 'unterschrank', boards: box,
        joints: ['kasten-boden', 'kasten-vorn', 'kasten-hinten'].flatMap((id) => [j(id, 'kasten-l'), j(id, 'kasten-r')]) }
    ]
  }
}
const run = (project) => {
  const { boards, options } = staticInputs(project)
  sim.clearStaticCache()
  return sim.simulateStatics(boards, { payloadKg: 10, ...options })
}
const BOX = ['kasten-l', 'kasten-r', 'kasten-vorn', 'kasten-hinten', 'kasten-boden']

test('the way out is the stated front; without one the part\'s own depth axis, turned with it', () => {
  assert.equal(pullOutAxis({ rotation: { x: 0, y: 0, z: 0 } }), '+z')
  assert.equal(pullOutAxis({ rotation: { x: 0, y: 90, z: 0 } }), '+x')
  assert.equal(pullOutAxis({ rotation: { x: 0, y: -90, z: 0 } }), '-x')
  assert.equal(pullOutAxis({ rotation: { x: 90, y: 0, z: 0 } }), null, 'its depth stands upright')
  assert.equal(pullOutAxis({ rotation: { x: 0, y: 0, z: 0 }, front: '+x' }), '+x')
  assert.equal(pullOutAxis({ rotation: { x: 0, y: 90, z: 0 }, front: '-z' }), '-z')
  // turned at an angle: no level axis to run along, whatever the front says
  assert.equal(pullOutAxis({ rotation: { x: 0, y: 30, z: 0 }, front: '+x' }), null)
})

test('a drawer in a cabinet facing +x runs along x and is carried by the cabinet\'s sides', () => {
  const s = run(kitchen())
  const r = s.results.get('kasten-l').runner
  assert.deepEqual([r.state, r.axis, r.sides, r.gapsMm], ['carried', 'x', [['seite-a'], ['seite-b']], [12.7, 12.7]])
  assert.deepEqual(r.parts, [...BOX].sort())
  // before: "runner: no part stands beside the drawer", and the box sides, bottom and front pieces without support
  for (const id of BOX) assert.notEqual(s.results.get(id).status, 'unsupported', id)
  assert.equal(s.unsupported, 0)
  assert.equal(s.pathBroken, 0)
  assert.ok(r.kg > 10 && r.kg < r.capacityKg, `${r.kg} kg of ${r.capacityKg}`)
  // the pulled-out check reads the same way out
  assert.equal(drawerMotion(kitchen(), BOX).axis, '+x')
})

test('without a front the drawer runs along its part\'s depth, as before', () => {
  const s = run(kitchen(null))
  const r = s.results.get('kasten-l').runner
  assert.deepEqual([r.state, r.axis], ['noSide', 'z'])
  assert.equal(drawerMotion(kitchen(null), BOX).axis, '+z')
})
