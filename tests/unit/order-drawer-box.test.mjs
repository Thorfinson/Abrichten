// A drawer box goes in as one (utils/assemblySteps supportGraph, decision 0437): its parts are put together on the bench
// and hung on their runners together. The statics hangs each part of the box on the runner pair at the side of its own
// runner, so before, a box side with no runner went into a step of its own as soon as the carcass side beside it was in,
// held by nothing of its box, and the build states asked for a temporary support until the rest of the box came.
// Invented: a "Musterküche" carcass whose left side stands on a base block of no role, a drawer box on a runner pair.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { app } from '../../scripts/lib/app.mjs'

globalThis.performance ??= { now: () => Date.now() }
const { suggestSteps, suggestChosen, supportGraph } = await app('renderer/src/utils/assemblySteps.ts')
const { buildStates, proppedIds } = await app('renderer/src/utils/buildStates.ts')

const bd = (id, x0, x1, y0, y1, z0, z1, extra = {}) => ({ id, name: id, width: x1 - x0, height: y1 - y0, depth: z1 - z0,
  position: { x: x0, y: y0, z: z0 }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex-birke', color: '#fff', ...extra })
const SCREW = [{ id: 's', type: 'wood_screw', diameter: 4, length: 40, quantity: 2, headType: 'countersunk', material: 'steel' }]
const j = (a, b) => ({ id: `${a}-${b}`, type: 'screw', boardA: a, boardB: b, position: { x: 0, y: 0, z: 0 }, fasteners: SCREW })
/** An invented runner pair of the project: 12.5–13 mm beside the box, 30 kg per set; one entry is the pair */
const RUNNER = { id: 'auszug', name: 'Auszug 450', nameEn: 'Runner 450', category: 'slides', unitPrice: 20, bridgesMm: [12.5, 13], nominalLengthMm: 450, loadCapacityKg: 30 }
const BOX = ['boxL', 'boxR', 'boxFront', 'boxBack', 'boxBottom']

/**
 * A carcass 600 × 720 × 500: its right side on the floor, its left side on a base block of no role (a later kind of
 * work), a bottom and a top screwed between them; a drawer box 12.7 mm from each side, the runner entered on its left
 * side, and a front screwed to the box
 */
function musterkueche() {
  const t = 19, W = 600, H = 720, D = 500, s = 16, y0 = 200, h = 150, z0 = 20, z1 = 470, gap = 12.7, P = 100
  const x0 = t + gap, x1 = W - t - gap
  const C = { role: 'carcass', grainDirection: 'height' }, DR = { role: 'drawer' }
  const carcass = [
    bd('sockel', 0, t, 0, P, 0, D, { grainDirection: 'height' }),
    bd('sideL', 0, t, P, H, 0, D, C), bd('sideR', W - t, W, 0, H, 0, D, C),
    bd('base', t, W - t, P, P + t, 0, D, { role: 'carcass', grainDirection: 'width' }), bd('top', t, W - t, H - t, H, 0, D, { role: 'carcass', grainDirection: 'width' })
  ]
  const box = [
    bd('boxL', x0, x0 + s, y0, y0 + h, z0, z1, { ...DR, grainDirection: 'depth', hardware: [{ hardwareId: 'auszug', quantity: 1 }] }),
    bd('boxR', x1 - s, x1, y0, y0 + h, z0, z1, { ...DR, grainDirection: 'depth' }),
    bd('boxFront', x0 + s, x1 - s, y0, y0 + h, z1 - s, z1, { ...DR, grainDirection: 'width' }), bd('boxBack', x0 + s, x1 - s, y0, y0 + h, z0, z0 + s, { ...DR, grainDirection: 'width' }),
    bd('boxBottom', x0 + s, x1 - s, y0, y0 + 12, z0 + s, z1 - s, { ...DR, grainDirection: 'width' }),
    bd('front', t + 2, W - t - 2, y0 - 10, y0 + h + 10, z1, z1 + 19, { role: 'visible', grainDirection: 'width' })
  ]
  return {
    id: 'm', name: 'Musterküche', displayUnit: 'mm', language: 'de', createdAt: '', updatedAt: '', customHardware: [RUNNER],
    assemblies: [
      { id: 'k', name: 'Korpus', visible: true, boards: carcass, joints: [j('sideL', 'sockel'), j('base', 'sideL'), j('base', 'sideR'), j('top', 'sideL'), j('top', 'sideR')] },
      { id: 'd', name: 'Schublade', visible: true, boards: box, joints: [...['boxBottom', 'boxFront', 'boxBack'].flatMap((id) => [j(id, 'boxL'), j(id, 'boxR')]), j('front', 'boxFront')] }
    ]
  }
}

test('the parts of a drawer box need each other in the support graph: each also needs the carcass side of its runner', () => {
  const { carriers } = supportGraph(musterkueche())
  // before, the right side needed only the carcass side beside it, and the left side only the other one
  assert.deepEqual([...carriers.get('boxR')].sort(), ['boxBack', 'boxBottom', 'boxFront', 'boxL', 'sideR'])
  assert.deepEqual([...carriers.get('boxL')].sort(), ['boxBack', 'boxBottom', 'boxFront', 'boxR', 'sideL'])
  for (const id of BOX) for (const other of BOX) if (other !== id) assert.ok(carriers.get(id).has(other), `${id} needs ${other}`)
  // the front is no part of the box: it hangs on the box's front piece and goes in with the fronts
  assert.deepEqual([...carriers.get('front')], ['boxFront'])
  assert.ok(!carriers.get('boxFront').has('front'))
})

test('the suggested order puts a drawer box in one step, once both carcass sides are in, and needs no temporary support', () => {
  const p = musterkueche()
  let n = 0
  const steps = suggestSteps(p, (kind) => kind, () => `s${++n}`)
  const at = (id) => steps.findIndex((s) => s.boardIds.includes(id))
  // before: the right side of the box in a step of its own after the right carcass side, the rest after the left side,
  // and a temporary support for it in between
  assert.deepEqual(new Set(BOX.map(at)).size, 1, steps.map((s) => s.boardIds.join(',')).join(' | '))
  assert.ok(at('boxR') > at('sideL') && at('boxR') > at('sideR'))
  assert.ok(at('front') > at('boxR'))
  const states = buildStates({ ...p, assemblySteps: steps })
  assert.deepEqual(states.flatMap((s, i) => (s.temporarySupport ? [`${i + 1}: ${proppedIds(s).join(',')}`] : [])), [])
  assert.equal(suggestChosen(p).withSupport, 0)
})
