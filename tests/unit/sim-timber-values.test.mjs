// Guards decision 0399: solid wood is computed with the values of its class of EN 338:2009 across the grain and in shear,
// shear with the crack factor k_cr = 0.67 of EN 1995-1-1 6.1.7; the safe side of the table where the class is not known;
// the catalogue's solid woods take the modulus of the class whose strength they take; HDF the k_mod of its strength's
// source. Invented models of a "Musterregal".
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
const { standingStrengths } = await import('../../src/renderer/src/services/static-fe.ts')
const { bearingStrength } = await import('../../src/renderer/src/services/static-layers.ts')
const mats = await import('../../src/renderer/src/data/materials.ts')
const { gradedMaterials } = await import('../../src/renderer/src/utils/materialGrades.ts')

const G = 9.81
const graded = (cls) => gradedMaterials({ customMaterials: undefined, materialGrades: { fichte: { strengthClass: cls } } })
const longTermOf = (list) => mats.permanentMaterial(list.find((m) => m.id === 'fichte'))
const near = (a, b, rel, msg = '') => assert.ok(Math.abs(a - b) <= rel * Math.max(Math.abs(b), 1e-12), `${msg}: ${a} ≠ ${b}`)

test('a graded timber has the shear and cross-grain values of its class, shear with the crack factor', () => {
  for (const [cls, fv, ft90, fc90] of [['C16', 3.2, 0.4, 2.2], ['C24', 4.0, 0.4, 2.5], ['C40', 4.0, 0.4, 2.9], ['D30', 4.0, 0.6, 8.0], ['D70', 5.0, 0.6, 13.5]]) {
    const m = longTermOf(graded(cls))
    assert.equal(m.longTerm.strengthClass, cls)
    const v = mats.timberValues(m)
    near(v.shear, 0.67 * 0.6 * fv, 1e-12, `${cls} shear`)
    near(v.tensionAcross, 0.6 * ft90, 1e-12, `${cls} tension across`)
    near(v.compressionAcross, 0.6 * fc90, 1e-12, `${cls} compression across`)
  }
  // the fixed ratios were too generous above C24: C40 had f_m / 6 = 6.67 for f_v,k and 0.67 for f_t,90,k (EN 338: 4.0, 0.4)
  assert.ok(mats.timberValues(longTermOf(graded('C40'))).shear < (40 / 6) * 0.6 * 0.5)
})

test('a solid wood of no known class takes the safe side of the table', () => {
  const own = { id: 'eigen', name: 'Eigenholz', nameEn: 'Own wood', category: 'solid_wood', density: 600, eModul: 12345, bendingStrength: 30, compressiveStrength: 23, defaultThickness: [20], color: '#fff', grain: true }
  const m = mats.permanentMaterial(own)
  assert.equal(m.longTerm.strengthClass, undefined)
  const v = mats.timberValues(m)
  near(v.shear, 0.67 * 0.6 * 4.0, 1e-12, 'shear at most 4.0, never f_m / 6 = 5')
  near(v.tensionAcross, 0.6 * 0.4, 1e-12, 'tension across at most 0.4')
  near(v.compressionAcross, 0.6 * 0.11 * 23, 1e-12, 'compression across 0.11 of f_c,0')
  // a weak one keeps the ratios below those bounds
  const weak = mats.timberValues(mats.permanentMaterial({ ...own, bendingStrength: 12, compressiveStrength: 14 }))
  near(weak.shear, 0.67 * 0.6 * 2, 1e-12, 'f_m / 6')
  near(weak.tensionAcross, 0.6 * 0.2, 1e-12, 'f_m / 60')
})

test('the catalogue\'s solid woods take the modulus of the class whose strength they take; HDF the k_mod of a dry-process board', () => {
  for (const [id, cls] of [['buche', 'D35'], ['eiche', 'D30'], ['birke', 'D35'], ['kiefer', 'C24'], ['fichte', 'C24']]) {
    const m = mats.getMaterialById(id), c = mats.strengthClassById(cls)
    assert.equal(m.eModul, c.eModul, `${id}: E of ${cls}`)
    assert.equal(mats.strengthClassOf(m)?.id, cls, id)
  }
  const hdf = mats.permanentMaterial(mats.getMaterialById('hdf'))
  near(hdf.bendingStrength, 23 * 0.2, 1e-12, 'HDF: k_mod 0.2 of MDF.LA (EN 1995-1-1 Table 3.1), the source of its strength being EN 622-5')
})

test('a short batten on edge is held against the shear of EN 1995-1-1 with the crack factor', () => {
  // the batten 35 × 55 on edge screwed between two posts 300 mm apart, 150 kg along it, C16
  const board = (id, w, h, d, pos, extra = {}) => ({ id, name: id, width: w, height: h, depth: d, position: { x: pos[0], y: pos[1], z: pos[2] }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'fichte', color: '#fff', role: 'substructure', ...extra })
  const SCREWS = [{ id: 's', type: 'wood_screw', diameter: 5, length: 80, quantity: 2, headType: 'countersunk', material: 'steel' }]
  const joint = (a, b) => ({ id: `${a}-${b}`, type: 'screw', boardA: a, boardB: b, position: { x: 0, y: 0, z: 0 }, fasteners: SCREWS })
  const L = 300
  const r = simulateStatics([
    board('p1', 55, 900, 55, [-55, 0, 0], { grainDirection: 'height' }), board('p2', 55, 900, 55, [L, 0, 0], { grainDirection: 'height' }),
    board('b', L, 55, 35, [0, 700, 10], { grainDirection: 'width', loadKg: 150 })
  ], { payloadKg: 0, joints: [joint('b', 'p1'), joint('b', 'p2')], customMaterials: graded('C16') }).results.get('b')
  const Q = 150 * G + L * 35 * 55 / 1e9 * 370 * G, tau = (1.5 * Q / 2) / (35 * 55)
  // before: 35.9 %, against f_m / 6 without the crack factor
  near(r.uMax, tau / (0.67 * 0.6 * 3.2), 0.02, 'shear')
})

test('a block in shear and a part pressed on its face read the same values', () => {
  const c16 = longTermOf(graded('C16'))
  near(standingStrengths(c16, 'y', 'x').shear, 0.67 * 0.6 * 3.2, 1e-12, 'a block fixed to a post (services/static-bracket)')
  near(bearingStrength(c16), 0.6 * 2.2, 1e-12, 'a bedded part, across the grain')
})
