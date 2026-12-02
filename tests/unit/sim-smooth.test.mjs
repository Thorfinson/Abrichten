// Small changes give small changes (S13): a dimension swept in small steps moves every result a little, it does not jump.
// The cases are the mechanisms found behind jumps on real-size models, rebuilt with invented parts:
//  - two stone pieces on a fibre cement underlay, shortened for their joint: the cell of the joint, which only the underlay
//    stiffens, bent so much more that the pieces beside it read its curvature as theirs (decision 0120);
//  - a board screwed onto a rail: the joint's area was held as a line in the contact mode, so it clamped the board with a
//    moment that grew with the number of grid lines in it, and hid the pull a lever needs (decision 0120).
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
/** An invented fibre cement board (the catalogue has none) */
const FIBRE = { id: 'faserzement', name: 'Faserzement', nameEn: 'Fibre cement', category: 'panel', density: 1600, eModul: 10000, bendingStrength: 12, color: '#999', grain: false, defaultThickness: [12] }
const GX = { grainDirection: 'width' }, GY = { grainDirection: 'height' }, GZ = { grainDirection: 'depth' }

/**
 * A worktop of the construction behind the reported jump: a timber frame (posts, front and back rails, cross rails on top
 * every 600 mm), a 12 mm fibre cement underlay screwed onto the cross rails, and two 30 mm granite pieces glued onto it,
 * meeting at `at`, each `short` mm shorter for their joint.
 */
function worktop(short, at = 900) {
  const L = 2400, D = 600, H = 820
  const boards = [
    bd('p1', 0, 60, 0, H, 0, 60, GY), bd('p2', L - 60, L, 0, H, 0, 60, GY), bd('p3', 0, 60, 0, H, D - 60, D, GY), bd('p4', L - 60, L, 0, H, D - 60, D, GY),
    bd('front', 0, L, H, H + 40, 0, 60, GX), bd('back', 0, L, H, H + 40, D - 60, D, GX),
    ...[0, 600, 1200, 1800, 2340].map((x, k) => bd(`cross${k}`, x, x + 60, H + 40, H + 80, 0, D, GZ)),
    bd('underlay', 0, L, H + 80, H + 92, 0, D, { materialId: 'faserzement' }),
    bd('stone1', 0, at - short, H + 92, H + 122, 0, D, { materialId: 'granit' }),
    bd('stone2', at + short, L, H + 92, H + 122, 0, D, { materialId: 'granit' })
  ]
  const joints = [
    ...['front', 'back'].flatMap((r) => ['p1', 'p2', 'p3', 'p4'].map((p) => j(r, p))),
    ...[0, 1, 2, 3, 4].flatMap((k) => [j(`cross${k}`, 'front'), j(`cross${k}`, 'back'), j('underlay', `cross${k}`)]),
    j('stone1', 'underlay', 'glued'), j('stone2', 'underlay', 'glued')
  ]
  return { boards, joints }
}

/** Runs a sweep and asserts that no part changes its rating and no utilisation moves more than `step` between neighbours */
function sweep(values, model, { step, payloadKg = 20, customMaterials = [FIBRE] }) {
  let last = null
  const out = []
  for (const v of values) {
    const { boards, joints } = model(v)
    sim.clearStaticCache()
    const s = sim.simulateStatics(boards, { payloadKg, joints, customMaterials })
    const now = new Map([...s.results].map(([id, r]) => [id, { status: r.status, u: r.uMax }]))
    if (last) {
      for (const [id, r] of now) {
        const p = last.r.get(id)
        if (!p) continue
        assert.equal(r.status, p.status, `${id}: ${p.status} at ${last.v}, ${r.status} at ${v}`)
        assert.ok(Math.abs(r.u - p.u) <= step, `${id}: ${(p.u * 100).toFixed(1)} % at ${last.v}, ${(r.u * 100).toFixed(1)} % at ${v}`)
      }
    }
    last = { v, r: now }
    out.push(now)
  }
  return out
}

test('two stone pieces shortened for their joint in 0.5 mm steps: no part jumps, the pieces stay as low as without a joint', () => {
  // before: each piece went from 1 % to 41 % for 1 mm, the underlay from 0.1 % to 4 %, with the same forces and sag
  const runs = sweep([0, 0.5, 1, 1.5, 2, 2.5, 3, 4, 5, 6], (v) => worktop(v), { step: 0.06 })
  for (const r of runs) for (const id of ['stone1', 'stone2']) assert.ok(r.get(id).u < 0.05, `${id} at ${(r.get(id).u * 100).toFixed(1)} %`)
})

test('the joint moved along the worktop in 10 mm steps, over a cross rail and between: no part jumps', () => {
  sweep([1140, 1150, 1160, 1170, 1180, 1190, 1200, 1210, 1220, 1230, 1240, 1250, 1260, 1270, 1280], (at) => worktop(3, at), { step: 0.06 })
})

test('the underlay carries the moment at a joint: a joint 0 mm wide is a weak place too, not one stone', () => {
  // the pieces carry no moment at their own ends; the underlay under the joint carries it, also where they butt. Before,
  // two pieces butted at 0 mm bent as one stone and the underlay under the joint was as low as under one piece
  const underlay = (boards, joints) => {
    sim.clearStaticCache()
    return sim.simulateStatics(boards, { payloadKg: 20, joints, customMaterials: [FIBRE] }).results.get('underlay').uMax
  }
  const { boards, joints } = worktop(0)
  const one = underlay(boards.filter((b) => b.id !== 'stone2').map((b) => (b.id === 'stone1' ? { ...b, width: 2400 } : b)), joints.filter((x) => x.boardA !== 'stone2'))
  const butted = underlay(boards, joints)
  const open = underlay(...Object.values(worktop(1.5)))
  assert.ok(butted > 3 * one && open > 3 * one, `a joint is a weak place: 0 mm ${butted}, 3 mm ${open}, one piece ${one}`)
})

test('a board screwed onto two rails: the rail width swept in 5 mm steps changes it smoothly, and a lever pulls at the far rail', () => {
  // a plank screwed onto two rails with 30 kg on its overhang. Before, the contact mode held the joint's area as a line, so
  // the area clamped the plank: no pull at the far rail, and a moment that grew with the grid lines in the area
  const plank = (w) => ({
    boards: [
      bd('far', 0, w, 0, 400, 0, 300, GY), bd('near', 580, 580 + w, 0, 400, 0, 300, GY),
      bd('plank', 0, 1000, 400, 419, 0, 300, { materialId: 'spanplatte', loads: [{ id: 'p', x: 880, z: 100, kg: 30, w: 100, d: 100 }] })
    ],
    joints: [j('plank', 'far'), j('plank', 'near')]
  })
  sweep([30, 35, 40, 45, 50, 55, 60, 65, 70], plank, { step: 0.08, payloadKg: 0 })
  for (const w of [30, 50, 70]) {
    const { boards, joints } = plank(w)
    sim.clearStaticCache()
    const r = sim.simulateStatics(boards, { payloadKg: 0, joints }).results.get('plank')
    const toFar = r.reactions.filter((x) => x.to === 'far').reduce((s, x) => s + x.F, 0)
    assert.ok(toFar < 0, `${w} mm: the screws at the far rail pull (${toFar})`)
  }
})

test('a rail screwed square onto a post holds its overhang by the lever, not by a clamp in the contact', () => {
  // a stone rail screwed onto a post at one end and onto a stand, 30 kg beyond the stand: the screws over the post pull,
  // as the lever law says (before: the contact over the stand clamped it, and the post got a push)
  const boards = [
    bd('post', 700, 740, 0, 200, 300, 400, GY), bd('stand', 1000, 1040, 0, 200, 300, 400, GY),
    bd('rail', 700, 1100, 200, 240, 300, 400, { materialId: 'granit', loads: [{ id: 'p', x: 360, z: 0, kg: 30, w: 40, d: 100 }] })
  ]
  sim.clearStaticCache()
  const r = sim.simulateStatics(boards, { payloadKg: 0, joints: [j('rail', 'post'), j('rail', 'stand')] }).results.get('rail')
  const kg = (to) => r.reactions.filter((x) => x.to === to).reduce((s, x) => s + x.F, 0) / 9.81
  const self = 400 * 40 * 100 / 1e9 * 2650
  // moments about the stand's middle (1020): 30 kg at 1080, the rail's own weight at 900, the post at 720
  const lever = (30 * (1080 - 1020) - self * (1020 - 900)) / (1020 - 720)
  assert.ok(Math.abs(-kg('post') - lever) < 0.05 * lever, `pull at the post ${-kg('post')} kg, the lever law ${lever} kg`)
})

test('a cleat screwed at its edge, made wider in 2.5 mm steps: its bending across grows step by step, it does not jump from a beam to a plate', () => {
  // a shelf screwed onto two flat 20 mm cleats, each screwed to a side panel at its edge. Below 2 thicknesses wide a lying
  // board is a beam (no bending across), from 4 it is a plate; in between the bending across counts in proportion.
  // Before, the cleat went from 1.3 % at 70 mm to 172 % at 80 mm, the step from a beam to a plate
  const cleats = (w) => ({
    boards: [
      bd('left', 0, 19, 0, 700, 0, 300, { materialId: 'spanplatte' }), bd('right', 781, 800, 0, 700, 0, 300, { materialId: 'spanplatte' }),
      bd('cleatL', 19, 19 + w, 380, 400, 0, 300, GZ), bd('cleatR', 781 - w, 781, 380, 400, 0, 300, GZ),
      bd('shelf', 19, 781, 400, 419, 0, 300, { materialId: 'spanplatte' })
    ],
    joints: [j('cleatL', 'left'), j('cleatR', 'right'), j('shelf', 'cleatL'), j('shelf', 'cleatR')]
  })
  let last = null
  for (let w = 30; w <= 90; w += 2.5) {
    const { boards, joints } = cleats(w)
    sim.clearStaticCache()
    const u = sim.simulateStatics(boards, { payloadKg: 20, joints }).results.get('cleatL').uMax
    // the moment across grows with the width squared: a step may grow with the utilisation, never jump
    if (last) assert.ok(Math.abs(u - last.u) <= 0.1 + 0.2 * Math.max(u, last.u), `${(last.u * 100).toFixed(1)} % at ${last.w} mm, ${(u * 100).toFixed(1)} % at ${w} mm`)
    last = { w, u }
  }
})
