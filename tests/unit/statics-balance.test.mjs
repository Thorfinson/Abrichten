// The load balance of the statics (services/static-sim StaticBalance): every newton put in is somewhere, and nothing
// arrives that was not put in. inN = floorN + wallN + droppedN + stuckN, and neither the loss in loops nor what stays in
// parts without a way down is less than nothing (decision 0122). A property test over seeded random models of touching
// boards and joints, and the two causes it found: a pull handed to a part nothing holds down, and a pull shared with a
// contact beside a joint.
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

const bd = (id, x0, x1, y0, y1, z0, z1, extra = {}) => ({ id, name: id, width: x1 - x0, height: y1 - y0, depth: z1 - z0,
  position: { x: x0, y: y0, z: z0 }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'fichte', color: '#fff', ...extra })
const SCREW = [{ id: 's', type: 'wood_screw', diameter: 4, length: 100, quantity: 2, headType: 'countersunk' }]
const j = (a, b, type = 'screw', fasteners = type === 'screw' ? SCREW : []) => ({ id: `${a}-${b}`, type, boardA: a, boardB: b, position: { x: 0, y: 0, z: 0 }, fasteners })

/** A balance that adds up and has no part less than nothing (N; the tolerance is float noise of the split) */
function assertBalance(b, what) {
  const tol = 0.05 + 1e-6 * b.inN
  const kg = (v) => (v / 9.81).toFixed(2)
  const text = `${what}: in ${kg(b.inN)}, floor ${kg(b.floorN)}, wall ${kg(b.wallN)}, loops ${kg(b.droppedN)}, stuck ${kg(b.stuckN)} kg`
  assert.ok(Math.abs(b.inN - b.floorN - b.wallN - b.droppedN - b.stuckN) <= tol, `adds up — ${text}`)
  assert.ok(b.droppedN >= -tol, `nothing comes back from a loop that was not put in — ${text}`)
  assert.ok(b.stuckN >= -tol, `no part holds less than nothing — ${text}`)
  assert.ok(b.floorN + b.wallN <= b.inN + tol, `no more reaches the floor than goes in — ${text}`)
}

function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32 } }
const TYPES = ['screw', 'screw', 'screw', 'glued', 'dowel', 'butt', 'loose', 'bed']

/** An invented model: boards snapped onto a 100 mm lattice and onto each other, so that many touch; random joints between touching ones */
function randomModel(seed) {
  const r = rng(seed)
  const n = 6 + Math.floor(r() * 14)
  const boards = []
  const G = 100
  for (let i = 0; i < n; i++) {
    const kind = r()
    let w, h, d
    if (kind < 0.35) { w = G * (2 + Math.floor(r() * 6)); h = 19; d = G * (2 + Math.floor(r() * 4)) }
    else if (kind < 0.7) { w = 19; h = G * (2 + Math.floor(r() * 7)); d = G * (2 + Math.floor(r() * 4)) }
    else if (kind < 0.85) { w = 40; h = G * (2 + Math.floor(r() * 7)); d = 40 }
    else { w = G * (2 + Math.floor(r() * 6)); h = 40; d = 40 }
    let x = G * Math.floor(r() * 8), y = r() < 0.3 ? 0 : G * Math.floor(r() * 8), z = G * Math.floor(r() * 4)
    if (boards.length && r() < 0.7) {
      const o = boards[Math.floor(r() * boards.length)]
      const side = Math.floor(r() * 3)
      if (side === 0) { y = o.position.y + o.height; x = o.position.x + (r() < 0.5 ? 0 : o.width - w); z = o.position.z }
      else if (side === 1) { x = o.position.x + o.width; y = o.position.y + (r() < 0.5 ? 0 : Math.max(0, o.height - h)) }
      else { x = o.position.x - w; y = o.position.y }
    }
    const extra = r() < 0.15 ? { weightKg: Math.floor(r() * 40) } : {}
    const mat = r() < 0.1 ? { materialId: 'granit' } : r() < 0.5 ? { materialId: 'spanplatte' } : { materialId: 'fichte', grainDirection: w >= h && w >= d ? 'width' : h >= d ? 'height' : 'depth' }
    const wall = r() < 0.08 ? { wallFixings: [{ id: 'w', kind: r() < 0.7 ? 'hanger' : 'anchor', quantity: 2, ...(r() < 0.5 ? { capacityKg: 40 } : {}) }] } : {}
    boards.push(bd('b' + i, x, x + w, y, y + h, z, z + d, { ...mat, ...extra, ...wall }))
  }
  const joints = []
  const touch = (a, b) => {
    const span = (p, k, len) => [p.position[k], p.position[k] + p[len]]
    const o = (p, q) => Math.min(p[1], q[1]) - Math.max(p[0], q[0])
    const os = [o(span(a, 'x', 'width'), span(b, 'x', 'width')), o(span(a, 'y', 'height'), span(b, 'y', 'height')), o(span(a, 'z', 'depth'), span(b, 'z', 'depth'))]
    return os.every((v) => v >= -0.01) && os.filter((v) => v > 1).length >= 2
  }
  for (let i = 0; i < boards.length; i++) for (let k = i + 1; k < boards.length; k++) {
    if (!touch(boards[i], boards[k]) || r() < 0.3) continue
    const type = TYPES[Math.floor(r() * TYPES.length)]
    joints.push(j(boards[i].id, boards[k].id, type, type === 'screw' || (type === 'butt' && r() < 0.5) ? SCREW : []))
  }
  return { boards, joints }
}

test('property: on 400 random models the balance adds up and no part of it is less than nothing, at 0 and 20 kg payload', () => {
  // before, 9 of these 800 runs had less than nothing in parts without a way down (up to -432 kg) or in loops (-14 kg),
  // and more at the floor than was put in
  for (let seed = 1; seed <= 400; seed++) {
    const { boards, joints } = randomModel(seed)
    for (const kg of [0, 20]) {
      sim.clearStaticCache()
      assertBalance(sim.simulateStatics(boards, { payloadKg: kg, joints, contacts: false }).balance, `seed ${seed}, ${kg} kg`)
    }
  }
})

test('a lever pulling on a part nothing holds down: the pull is not handed on, the joint presses only, the part says so', () => {
  // a plank screwed onto two rails with 30 kg on its overhang; the far rail stands loose on a block. The screws there would
  // pull the rail up by more than it weighs, and nothing holds it down
  const boards = [
    bd('block', 0, 40, 0, 100, 0, 300, { grainDirection: 'height' }),
    bd('farRail', 0, 40, 100, 400, 0, 300, { grainDirection: 'height' }),
    bd('nearRail', 580, 620, 0, 400, 0, 300, { grainDirection: 'height' }),
    bd('plank', 0, 1000, 400, 419, 0, 300, { materialId: 'spanplatte', loads: [{ id: 'p', x: 880, z: 100, kg: 30, w: 100, d: 100 }] })
  ]
  sim.clearStaticCache()
  const s = sim.simulateStatics(boards, { payloadKg: 0, joints: [j('plank', 'farRail'), j('plank', 'nearRail')] })
  // before: 52.8 kg reached the floor of 37.9 kg put in, and the far rail held -14.9 kg
  assertBalance(s.balance, 'lever')
  assert.ok(s.balance.inN - s.balance.floorN < 0.05, 'all of it reaches the floor')
  const plank = s.results.get('plank')
  assert.deepEqual(plank.unsure.map((u) => [u.reason, u.withId]), [['zug', 'farRail']])
  assert.ok(!(plank.pulls ?? []).some((p) => p.to === 'farRail'), 'no pull is shown into the rail that cannot give it')
  assert.ok(plank.reactions.filter((x) => x.to === 'farRail').every((x) => x.F >= -1e-9), 'nothing pulls on it')
  assert.ok(s.results.get('farRail').totalLoadN > 0, 'the far rail carries what it weighs, not less than nothing')
})

test('a node on a joint and on a contact hands its pull to the joint only, never to the board it merely rests on', () => {
  // a stone rail screwed onto a post at one end and lying on an elastic bed on the panel beside it, its other end on a
  // stand with 30 kg on the overhang beyond: the end over the post pulls. Before, the pull of the nodes the post and the
  // panel share was split between them, and the panel, which nothing holds down, was pulled up (-1.6 kg)
  const boards = [
    bd('post', 700, 740, 0, 200, 300, 340, { grainDirection: 'height' }),
    bd('panel', 740, 759, 0, 200, 100, 600, { materialId: 'spanplatte' }),
    bd('stand', 1000, 1040, 0, 200, 300, 340, { grainDirection: 'height' }),
    bd('rail', 700, 1100, 200, 240, 300, 340, { materialId: 'granit', loads: [{ id: 'p', x: 360, z: 0, kg: 30, w: 40, d: 40 }] })
  ]
  sim.clearStaticCache()
  const s = sim.simulateStatics(boards, { payloadKg: 0, joints: [j('rail', 'post'), j('rail', 'panel', 'bed'), j('rail', 'stand')] })
  assertBalance(s.balance, 'shared node')
  const rail = s.results.get('rail')
  assert.ok(rail.reactions.filter((x) => x.to === 'post').reduce((a, x) => a + x.F, 0) < 0, 'the screws over the post pull')
  for (const x of rail.reactions.filter((x) => x.to === 'panel')) assert.ok(x.F >= -1e-9, `the rail pulls on the panel it rests on: ${x.F}`)
})
