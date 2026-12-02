// What stands on a lying part presses it across its plane, and that bearing is rated wherever the lying part lies (decision
// 0412; N6 of the audit of 2 Dec 2026): EN 1995-1-1 6.1.5 with k_c,90 = 1 and the contact grown by up to 30 mm on each side
// along the grain where the timber goes on, as on the top edge of a standing part. Before, it was rated only where the part
// under the post stood on edge or lay on a board over its whole face: a sill flat on the floor read 0 %, a sill spanning
// between blocks 2.3 % (its bending). A sheet whose material gives no compressive strength is not known under a post.
// Invented: a post on a sill of a "Musterregal".
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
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
const { getMaterialById, permanentMaterial } = await import('../../src/renderer/src/data/materials.ts')
const { bearingStrength } = await import('../../src/renderer/src/services/static-layers.ts')
const { boardWeightKg } = sim
const { GRAVITY } = await import('../../src/renderer/src/services/static-calc.ts')
const { unsureText, pressedText, translateFrom } = await import('../../src/renderer/src/services/contactText.ts')
const en = translateFrom(JSON.parse(readFileSync(new URL('../../src/renderer/src/i18n/en.json', import.meta.url), 'utf8')))

const board = (id, w, h, d, pos, extra = {}) => ({ id, name: id, width: w, height: h, depth: d,
  position: { x: pos[0], y: pos[1], z: pos[2] }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'fichte', color: '#fff', role: 'substructure', ...extra })
const SCREWS = [{ id: 's', type: 'wood_screw', diameter: 5, length: 80, quantity: 2, headType: 'countersunk', material: 'steel' }]
const joint = (a, b) => ({ id: `${a}-${b}`, type: 'screw', boardA: a, boardB: b, position: { x: 0, y: 0, z: 0 }, fasteners: SCREWS })
const run = (boards, joints = [], extra = {}) => { sim.clearStaticCache(); return sim.simulateStatics(boards, { payloadKg: 0, joints, ...extra }) }
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} vs ${b}`)

// a post 55 along the sill and 35 across it, 800 high, with 150 kg on it, standing on a sill 55 wide and 35 thick lying flat
const post = (x, y) => board('post', 55, 800, 35, [x, y, 10], { grainDirection: 'height', loadKg: 150 })
const strength = bearingStrength(permanentMaterial(getMaterialById('fichte')))
const F = (b) => 150 * GRAVITY + boardWeightKg(b, getMaterialById('fichte')) * GRAVITY

test('a sill lying flat on the floor is rated for the pressure of the post on it (before: 0 %)', () => {
  const sill = board('sill', 855, 35, 55, [0, 0, 0], { grainDirection: 'width' })
  const p = post(400, 35)
  const s = run([sill, p], [joint('post', 'sill')])
  const r = s.results.get('sill')
  // by hand: F over the post's 35 across the sill and its 55 along it grown by 30 mm on each side
  const hand = F(p) / (35 * (55 + 60)) / strength
  near(r.uMax, hand, 0.005 * hand, 'the sill')
  assert.equal(r.pressed.by, 'post')
  assert.match(pressedText(r, en, (x) => x), /post presses on it across its plane with .* N\/mm².*this bearing governs its rating/)
  // at its end the post's contact grows on one side only
  const atEnd = run([sill, post(0, 35)], [joint('post', 'sill')]).results.get('sill')
  near(atEnd.uMax, F(p) / (35 * (55 + 30)) / strength, 0.01, 'at its end')
  // with no grain direction it is not known along which side it spreads: the worse way, across, where the post covers it
  const noGrain = run([{ ...sill, grainDirection: undefined }, p], [joint('post', 'sill')]).results.get('sill')
  assert.ok(noGrain.uMax > r.uMax, `${noGrain.uMax} vs ${r.uMax}`)
})

test('a sill spanning between two blocks, the post over one of them: its bearing, not only its bending (before: 2.3 %)', () => {
  const p = post(400, 135)
  const boards = [board('k1', 100, 100, 55, [350, 0, 0], { grainDirection: 'height' }), board('k2', 100, 100, 55, [750, 0, 0], { grainDirection: 'height' }),
    board('sill', 855, 35, 55, [0, 100, 0], { grainDirection: 'width' }), p]
  const r = run(boards, [joint('post', 'sill')]).results.get('sill')
  near(r.uMax, F(p) / (35 * (55 + 60)) / strength, 0.01, 'the sill')
  assert.equal(r.model, 'plate')
  assert.ok(r.uMax > 0.2, `${r.uMax}`)
})

test('a post on a sheet whose material gives no compressive strength is not known; a panel standing on it is not asked', () => {
  // a plywood board lying on two rails, a post standing on it with 150 kg
  const rails = [board('r1', 600, 55, 35, [0, 0, 0], { grainDirection: 'width' }), board('r2', 600, 55, 35, [0, 0, 465], { grainDirection: 'width' })]
  const sheet = (extra = {}) => board('sheet', 600, 18, 500, [0, 55, 0], { materialId: 'multiplex-birke', grainDirection: 'width', role: 'carcass', loadKg: 0, ...extra })
  const s = run([...rails, sheet(), post(270, 73)], [joint('sheet', 'r1'), joint('sheet', 'r2'), joint('post', 'sheet')])
  const r = s.results.get('sheet')
  const u = r.unsure.find((x) => x.reason === 'druck')
  assert.ok(u && u.withId === 'post' && u.pressure > 0.7, JSON.stringify(r.unsure))
  assert.match(unsureText(u, en, (x) => x), /post stands on it and presses it across its plane with .* N\/mm²; its material gives no compressive strength there/)
  // a side panel standing on the same sheet spreads its load along its length: not asked
  const panel = board('panel', 18, 400, 400, [300, 73, 50], { materialId: 'multiplex-birke', grainDirection: 'height', role: 'carcass', loadKg: 20 })
  const side = run([...rails, sheet(), panel], [joint('sheet', 'r1'), joint('sheet', 'r2'), joint('panel', 'sheet')]).results.get('sheet')
  assert.equal((side.unsure ?? []).some((x) => x.reason === 'druck'), false)
  // a project material that gives its compressive strength is held against it
  const own = { id: 'hart', name: 'Hartplatte', nameEn: 'Hard board', category: 'panel', density: 900, eModul: 4000, bendingStrength: 30, compressiveStrength: 4, color: '#999' }
  const rated = run([...rails, sheet({ materialId: 'hart' }), post(270, 73)], [joint('sheet', 'r1'), joint('sheet', 'r2'), joint('post', 'sheet')], { customMaterials: [own] }).results.get('sheet')
  const f = bearingStrength(permanentMaterial(own))
  near(rated.uMax, F(post(270, 73)) / (55 * 35) / f, 0.01, 'against its own strength, over the contact only')
  assert.equal((rated.unsure ?? []).some((x) => x.reason === 'druck'), false)
})
