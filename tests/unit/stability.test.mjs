// Guards the stability at a glance (utils/stability, decision 0092): a free-standing piece's weight, centre of gravity
// and tipping edges (the footprint of what stands on the floor), the safety factor per direction against someone leaning
// on it, wall fixings against tipping, and that a piece with parts of unknown weight or without support is never "ok".
// Answers worked out by hand from the lever law. Invented data: a shelf unit "Regal".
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
const { simulateStatics, clearStaticCache } = await import('../../src/renderer/src/services/static-sim.ts')
const { DEFAULT_OUTSIDE_LOAD, STABILITY_REQUIRED, pieceStability } = await import('../../src/renderer/src/utils/stability.ts')
const { serializeProjectContext } = await import('../../src/renderer/src/services/chat.ts')

const board = (id, w, h, d, pos, extra = {}) => ({
  id, name: id, width: w, height: h, depth: d,
  position: { x: pos[0], y: pos[1], z: pos[2] }, rotation: { x: 0, y: 0, z: 0 },
  materialId: 'multiplex-birke', color: '#fff', ...extra
})
const SCREWS = [{ id: 's', type: 'wood_screw', diameter: 4, length: 40, quantity: 4, headType: 'countersunk', material: 'steel' }]
const joint = (a, b) => ({ id: `${a}-${b}`, type: 'screw', boardA: a, boardB: b, position: { x: 0, y: 0, z: 0 }, fasteners: SCREWS })
const run = (boards, joints, extra = {}) => { clearStaticCache(); return simulateStatics(boards, { payloadKg: 20, joints, ...extra }) }

// a tall shelf unit "Regal": 600 wide, 1800 high, 300 deep; the sides stand on the floor, bottom and top screwed between
const H = 1800
const regal = (extra = {}) => [
  board('links', 18, H, 300, [0, 0, 0], { grainDirection: 'height', ...extra }),
  board('rechts', 18, H, 300, [582, 0, 0], { grainDirection: 'height' }),
  board('boden', 564, 18, 300, [18, 100, 0], { grainDirection: 'width' }),
  board('deckel', 564, 18, 300, [18, H - 18, 0], { grainDirection: 'width' })
]
const JOINTS = [joint('boden', 'links'), joint('boden', 'rechts'), joint('deckel', 'links'), joint('deckel', 'rechts')]
const dir = (p, d) => p.directions.find((x) => x.dir === d)

test('one piece: its weight, its centre of gravity, the footprint of what stands on the floor, and a factor per direction', () => {
  const sim = run(regal(), JOINTS)
  assert.equal(sim.stability.pieces.length, 1)
  const p = sim.stability.pieces[0]
  assert.deepEqual(p.ids, ['boden', 'deckel', 'links', 'rechts'])
  // only the sides stand on the floor: 0…600 × 0…300
  assert.deepEqual(p.footprint, { x0: 0, x1: 600, z0: 0, z1: 300 })
  const own = [...sim.results.values()].reduce((s, r) => s + r.ownKg, 0)
  assert.ok(Math.abs(p.weightKg - own) < 0.1, `${p.weightKg} kg against ${own}`)
  assert.ok(p.loadedKg > p.weightKg + 39, 'the payload of the bottom and the top')
  assert.deepEqual([p.centre.x, p.centre.z], [300, 150])
  assert.equal(p.alone, 'stands')
  // front: the centre of gravity 150 mm inside the edge; nothing reaches beyond it, so only the push tips it, at 900 mm.
  // Empty is the worse case (the payload sits in the middle too): factor = W · 150 / (4.5 · 900)
  const front = dir(p, 'front')
  assert.equal(front.marginMm, 150)
  assert.equal(front.loaded, false)
  const expected = (p.weightKg * 150) / (DEFAULT_OUTSIDE_LOAD.horizontalKg * DEFAULT_OUTSIDE_LOAD.heightMm)
  assert.ok(Math.abs(front.factor - expected) < 0.02 * expected, `${front.factor} against ${expected}`)
  assert.equal(front.status, expected >= STABILITY_REQUIRED ? 'ok' : expected >= 1 ? 'marginal' : 'tips')
  // sideways the lever is 300 mm: twice the factor
  assert.ok(Math.abs(dir(p, 'left').factor - 2 * front.factor) < 0.02 * front.factor)
})

test('a top that reaches beyond the front edge takes the vertical load there; far enough out, the piece tips on its own', () => {
  // a heavy top 1000 deep on the 300 deep unit: it reaches 700 mm beyond the front edge
  const top = board('platte', 600, 40, 1000, [0, H, 0], { materialId: 'granit' })
  const sim = run([...regal(), top], [...JOINTS, joint('platte', 'links'), joint('platte', 'rechts')])
  const p = sim.stability.pieces[0]
  const front = dir(p, 'front')
  assert.ok(front.marginMm < 0, `the granite top pulls the centre of gravity beyond the front edge: ${front.marginMm}`)
  assert.equal(p.alone, 'tips')
  assert.equal(front.status, 'tips')
  // the back is safe the more for it
  assert.ok(dir(p, 'back').factor > 1)
})

test('an anti-tip fixing holds against tipping away from the wall: its capacity at its height; unknown, the direction is "held", not rated', () => {
  const top = board('platte', 600, 40, 1000, [0, H, 0], { materialId: 'granit' })
  const joints = [...JOINTS, joint('platte', 'links'), joint('platte', 'rechts')]
  const fixed = run([...regal({ wallFixings: [{ id: 'k', kind: 'antiTip', quantity: 2, capacityKg: 100 }] }), top], joints).stability.pieces[0]
  const front = dir(fixed, 'front')
  assert.deepEqual(front.fixings, { kgf: 200, heightMm: H })
  assert.equal(fixed.alone, 'stands')
  assert.ok(front.factor > 1, `${front.factor}`)
  const unknown = run([...regal({ wallFixings: [{ id: 'k', kind: 'antiTip', quantity: 1 }] }), top], joints).stability.pieces[0]
  assert.equal(dir(unknown, 'front').status, 'held')
  assert.equal(unknown.alone, 'held')
  // a fixing at the back holds nothing against tipping backwards
  assert.equal(dir(unknown, 'back').fixings, undefined)
})

test('a piece with a part that has no support, or of unknown weight, is uncertain and never ok', () => {
  // a loose shelf between the sides: no support of its own, but it lies in the unit
  const loose = board('fach', 564, 18, 300, [18, 900, 0], { grainDirection: 'width' })
  const sim = run([...regal(), loose], JOINTS)
  const p = sim.stability.pieces[0]
  assert.ok(p.ids.includes('fach'), 'counted where it lies')
  assert.deepEqual(p.uncertain.find((u) => u.reason === 'unsupported')?.ids, ['fach'])
  assert.ok(p.directions.every((d) => d.status !== 'ok'), JSON.stringify(p.directions.map((d) => d.status)))
  const unknown = run(regal({ materialId: 'fehlt' }), JOINTS).stability.pieces[0]
  assert.ok(unknown.uncertain.some((u) => u.reason === 'weightUnknown' && u.ids.includes('links')))
  assert.ok(unknown.directions.every((d) => d.status !== 'ok'))
})

test('two units standing apart are two pieces; a cabinet that hangs on the wall alone is none', () => {
  const shift = (b, dx) => ({ ...b, id: `${b.id}2`, position: { ...b.position, x: b.position.x + dx } })
  const second = regal().map((b) => shift(b, 1000))
  const joints2 = JOINTS.map((j) => ({ ...j, id: `${j.id}2`, boardA: `${j.boardA}2`, boardB: `${j.boardB}2` }))
  const hung = [board('wand', 18, 600, 300, [3000, 1500, 0], { wallFixings: [{ id: 'h', kind: 'hanger', quantity: 1, capacityKg: 50 }] })]
  const sim = run([...regal(), ...second, ...hung], [...JOINTS, ...joints2])
  assert.equal(sim.stability.pieces.length, 2)
  assert.deepEqual(sim.stability.onWall, [['wand']])
})

test('the outside load can be set; without one only the own weight can tip it', () => {
  const none = run(regal(), JOINTS, { outsideLoad: { verticalKg: 0, horizontalKg: 0, heightMm: 900 } }).stability.pieces[0]
  assert.ok(none.directions.every((d) => d.factor === Infinity && d.status === 'ok'))
  const heavy = run(regal(), JOINTS, { outsideLoad: { verticalKg: 0, horizontalKg: 100, heightMm: 900 } }).stability.pieces[0]
  assert.equal(dir(heavy, 'front').status, 'tips')
})

test('the same input gives the same answer, whatever the order of the parts', () => {
  const input = { parts: [
    { id: 'b', box: { x0: 0, x1: 10, y0: 0, y1: 100, z0: 0, z1: 10 }, ownKg: 1, loadKg: 0, weightKnown: true, floor: { x0: 0, x1: 10, z0: 0, z1: 10 }, onWall: false, turned: false, wallFixings: [], thickness: 'x', heldTo: ['a'] },
    { id: 'a', box: { x0: 0, x1: 10, y0: 100, y1: 110, z0: 0, z1: 30 }, ownKg: 1, loadKg: 0, weightKnown: true, floor: null, onWall: false, turned: false, wallFixings: [], thickness: 'y', heldTo: ['b'] }
  ], links: [['a', 'b']] }
  const one = pieceStability(input, new Map())
  const two = pieceStability({ ...input, parts: [...input.parts].reverse() }, new Map())
  assert.deepEqual(one, two)
  // the top reaches 20 mm beyond the front edge: the centre of gravity at z 10 (5 and 15, equal weights), on the edge
  assert.equal(dir(one.pieces[0], 'front').marginMm, 0)
})

test('the AI context says it, in the window\'s words', () => {
  const ctx = serializeProjectContext({ id: 'p', name: 'Musterregal', displayUnit: 'mm', language: 'en', createdAt: '', updatedAt: '',
    assemblies: [{ id: 'a', name: 'Regal', visible: true, joints: JOINTS, boards: regal() }] }, 'en')
  assert.match(ctx, /Stability:/)
  assert.match(ctx, /centre of gravity x 300 · y \d+ · z 150 mm; stands on 600 × 300 mm/)
  assert.match(ctx, /front \d+\.\d\d \((ok|marginal|tips)\)/)
})

test('racking, a first indicator per vertical plane: braced by a fastened panel, else not checked, never ok', () => {
  // the shelf unit: its side panels are panels in the side plane, each held by two joints (bottom, top); nothing in the
  // front plane: not checked
  const open = run(regal(), JOINTS).stability.pieces[0].racking
  assert.deepEqual(open, [{ plane: 'front', status: 'notChecked', by: [] }, { plane: 'side', status: 'braced', by: ['links', 'rechts'] }])
  // a back panel nailed to both sides braces the front plane
  const NAILS = [{ id: 'n', type: 'nail', diameter: 1.2, length: 25, quantity: 12, headType: 'countersunk', material: 'steel' }]
  const back = board('rueckwand', 600, H, 8, [0, 0, -8], { materialId: 'hdf' })
  const nailed = (a, b) => ({ id: `${a}-${b}`, type: 'butt', boardA: a, boardB: b, position: { x: 0, y: 0, z: 0 }, fasteners: NAILS })
  const braced = run([...regal(), back], [...JOINTS, nailed('rueckwand', 'links'), nailed('rueckwand', 'rechts')]).stability.pieces[0].racking
  assert.deepEqual(braced.find((r) => r.plane === 'front'), { plane: 'front', status: 'braced', by: ['rueckwand'] })
  // a back that only rests against it, held by nothing, braces nothing
  const loose = run([...regal(), back], JOINTS).stability.pieces.find((p) => p.ids.includes('links')).racking
  assert.equal(loose.find((r) => r.plane === 'front').status, 'notChecked')
})
