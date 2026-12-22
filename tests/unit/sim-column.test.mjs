// Guards decision 0400: a standing part buckles as a column of EN 1995-1-1 6.3.2 (k_c from the relative slenderness with
// E_0,05 and β_c 0.2 for solid timber), combined with the bending in its plane of what acts off its axis (6.23, 6.24), in
// the app's convention (strengths × k_mod, no partial factors); the minimum-thickness advice reads the same rule, for a post
// in every plane it is read in (decision 0432). The posts here are held at the top by the wall, so their buckling length is
// their height; a post whose top nothing holds is tests/unit/free-post.test.mjs. Invented posts of a "Musterregal", spruce
// graded C16.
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
const { simulateStatics } = await import('../../src/renderer/src/services/static-sim.ts')
const { columnFactor } = await import('../../src/renderer/src/services/static-calc.ts')
const { gradedMaterials } = await import('../../src/renderer/src/utils/materialGrades.ts')

const G = 9.81
const C16 = gradedMaterials({ customMaterials: undefined, materialGrades: { fichte: { strengthClass: 'C16' } } })
const board = (id, w, h, d, pos, extra = {}) => ({
  id, name: id, width: w, height: h, depth: d,
  position: { x: pos[0], y: pos[1], z: pos[2] }, rotation: { x: 0, y: 0, z: 0 },
  materialId: 'fichte', color: '#fff', role: 'substructure', ...extra
})
/** Its top is held by the wall (an anti-tip strap: it carries no weight) */
const HELD = { wallFixings: [{ id: 'w', kind: 'antiTip', quantity: 1 }] }
const run = (boards) => simulateStatics(boards, { payloadKg: 0, joints: [], customMaterials: C16 })
const near = (a, b, rel, msg = '') => assert.ok(Math.abs(a - b) <= rel * Math.max(Math.abs(b), 1e-12), `${msg}: ${a} ≠ ${b}`)
// C16 (EN 338:2009): f_c,0,k 17, f_m,k 16, E_0,05 5400; k_mod 0.6
const FC0 = 17, FM = 16, E05 = 5400, KMOD = 0.6

/** k_c by hand, EN 1995-1-1 (6.21)–(6.29), for a stretch L of a section `depth` thick */
function kc(L, depth) {
  const lr = ((L * Math.sqrt(12)) / depth / Math.PI) * Math.sqrt(FC0 / E05)
  const k = 0.5 * (1 + 0.2 * (lr - 0.3) + lr * lr)
  return lr <= 0.3 ? 1 : 1 / (k + Math.sqrt(k * k - lr * lr))
}

test('k_c is the curve of EN 1995-1-1 6.3.2: 1 up to λ_rel 0.3, then falling', () => {
  assert.equal(columnFactor(0.3, 0.2, 0.3), 1)
  near(columnFactor(1.5, 0.2, 0.3), 0.37927, 1e-4, 'λ_rel 1.5: k = 1.745')
  near(columnFactor(1.0, 0.2, 0.3), 0.68933, 1e-4, 'λ_rel 1.0: k = 1.07')
})

test('a post in compression is held against k_c f_c, not against the Euler load of a perfect column', () => {
  for (const [b, H, kg] of [[35, 600, 150], [35, 850, 150], [35, 1200, 150], [55, 850, 300]]) {
    const r = run([board('p', b, H, 55, [0, 0, 0], { grainDirection: 'height', loadKg: kg, ...HELD })]).results.get('p')
    const t = Math.min(b, 55), N = kg * G + (b * 55 * H) / 1e9 * 370 * G
    const hand = N / (b * 55) / (kc(H, t) * KMOD * FC0)
    // before (Euler, E_0,mean with creep): 11.0 % where this is 19.9 % (35 × 55, 850 mm, 150 kg)
    near(r.uMax, hand, 0.01, `${b} × 55, ${H} mm, ${kg} kg`)
    assert.equal(r.governing, 'buckling')
  }
})

test('a load off the post\'s axis adds its bending: σ_c / (k_c,z f_c) + k_m σ_m / f_m (6.24)', () => {
  // a post 55 in its plane, 35 thick, 850 high; a block on one half of its top carries the load, 13.75 mm off the axis
  for (const kg of [100, 300]) {
    const r = run([board('post', 55, 850, 35, [0, 0, 0], { grainDirection: 'height', ...HELD }), board('blk', 27.5, 20, 35, [27.5, 850, 0], { grainDirection: 'width', loadKg: kg })]).results.get('post')
    const P = kg * G + (27.5 * 20 * 35) / 1e9 * 370 * G, N = r.totalLoadN
    const hand = N / (55 * 35) / (kc(850, 35) * KMOD * FC0) + (0.7 * (P * 13.75)) / ((35 * 55 * 55) / 6) / (KMOD * FM)
    // before: 12.5 % and 37.5 %, its section with no buckling, where these are 18.9 % and 56.4 %
    near(r.uMax, hand, 0.01, `${kg} kg`)
  }
})

test('the thickness the advice gives for a post that buckles is one at which the same rule passes with 20 % more load', () => {
  // a post 40 wide in its plane, 22 thick, 1500 high, 120 kg on it: it buckles
  const r = run([board('p', 40, 1500, 22, [0, 0, 0], { grainDirection: 'height', loadKg: 120, ...HELD })]).results.get('p')
  assert.notEqual(r.status, 'ok')
  const t = r.minThicknessMm
  assert.ok(Number.isFinite(t) && t > 22, `advised ${t}`)
  const at = (d, kg) => run([board('p', 40, 1500, d, [0, 0, 0], { grainDirection: 'height', loadKg: kg, ...HELD })]).results.get('p')
  // at the advised thickness, with 20 % more of the load on its top, it is still below the warning limit; 1 mm less is not
  assert.ok(at(t, 120 * 1.2).uMax < 1 / 1.3, `${t} mm: ${at(t, 144).uMax}`)
  assert.ok(at(t - 1, 120 * 1.2).uMax >= 1 / 1.3 * 0.97, `${t - 1} mm should not pass by much: ${at(t - 1, 144).uMax}`)
  // read in both upright planes (decision 0409), it buckles the same way in each; before decision 0432 the advice of the
  // plane across its own grew its 40 mm side and advised 86 mm, where 85 mm passed by far (24 %); now 35 mm
})

test('0432: the advice for a post whose load bends it across its own plane is a thickness at which every plane passes', () => {
  // two posts 40 along a rail and 60 across it, 1500 high; the rail 880 long between them, screwed to their broad faces, with
  // 600 kg: its load acts off the posts' axis in the plane across their own, and they buckle there
  const screws = [{ id: 's', type: 'wood_screw', diameter: 5, length: 100, quantity: 2, headType: 'countersunk', material: 'steel' }]
  const joint = (a, b) => ({ id: `${a}-${b}`, type: 'screw', boardA: a, boardB: b, position: { x: 0, y: 0, z: 0 }, fasteners: screws, fastenFrom: 'a' })
  const at = (a, kg) => simulateStatics([board('p1', a, 1500, 60, [0, 0, 0], { grainDirection: 'height' }), board('p2', a, 1500, 60, [a + 880, 0, 0], { grainDirection: 'height' }),
    board('rail', 880, 60, 40, [a, 1300, 0], { grainDirection: 'width', loadKg: kg })], { payloadKg: 0, joints: [joint('p1', 'rail'), joint('p2', 'rail')], customMaterials: C16 }).results.get('p1')
  const r = at(40, 600)
  assert.notEqual(r.status, 'ok')
  assert.deepEqual(r.field.axes, ['x', 'y'], 'rated in the plane across its own')
  const t = r.minThicknessMm
  // the post grows along the rail, and the lever of the rail's load on its face with it; the advice stays below 60, where
  // the post's other side would become its thickness
  assert.ok(Number.isFinite(t) && t > 40 && t < 60, `advised ${t}`)
  assert.ok(at(t, 600 * 1.2).uMax < 1 / 1.3, `${t} mm: ${at(t, 720).uMax}`)
  assert.ok(at(t - 1, 600 * 1.2).uMax >= 1 / 1.3 * 0.97, `${t - 1} mm should not pass by much: ${at(t - 1, 720).uMax}`)
})
