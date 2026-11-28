// Guards the material values behind the structural check (data/materials.ts): nothing is computed with a stand-in
// value. A project material that lacks a density, E-modulus or bending strength is not checked; a k_mod or k_def a
// script wrote that cannot be right is dropped and reported; the thickness list of the materials panel reads a
// decimal comma ("18,5") and splits at ";".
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
const { cleanMaterialValues, missingValues, parseThicknessList, permanentMaterial } = await import('../../src/renderer/src/data/materials.ts')
const { validateProject } = await import('../../src/renderer/src/utils/validateProject.ts')
const { describeLoadChanges } = await import('../../src/renderer/src/utils/loadChanges.ts')
const { simulateStatics } = await import('../../src/renderer/src/services/static-sim.ts')

const own = (extra = {}) => ({ id: 'own', name: 'Eigen', nameEn: 'Own', category: 'panel', density: 650, eModul: 3000, bendingStrength: 14, defaultThickness: [19], color: '#cccccc', grain: false, ...extra })

test('a material read from a file gets no stand-in values: what is missing stays missing (0) and is named', () => {
  const { density, eModul, bendingStrength, ...complete } = own()
  const p = validateProject({ id: 'p', name: 'p', assemblies: [], customMaterials: [complete, own({ id: 'b', density: 'x' })] })
  const [m, b] = p.customMaterials
  assert.deepEqual([m.density, m.eModul, m.bendingStrength], [0, 0, 0], 'not 750 / 10000 / 80')
  assert.deepEqual(missingValues(m), ['density', 'eModul', 'bendingStrength'])
  assert.deepEqual(missingValues(b), ['density'])
  assert.deepEqual(missingValues(own()), [])
  // a value that was in the file and is not usable is reported; one that was missing is not filled in silently
  const changes = describeLoadChanges({ id: 'p', name: 'p', assemblies: [], customMaterials: [own({ density: 'x' })] },
    validateProject({ id: 'p', name: 'p', assemblies: [], customMaterials: [own({ density: 'x' })] }))
  assert.deepEqual(changes.map((c) => [c.where, c.field, c.before, c.after]), [['Eigen', 'density', 'x', 0]])
})

test('k_mod and k_def: a text or a value out of range is dropped and reported, the category value applies', () => {
  assert.deepEqual([cleanMaterialValues({ kmod: 0.6, kdef: 0.8 }).kmod, cleanMaterialValues({ kmod: 0.6, kdef: 0.8 }).kdef], [0.6, 0.8])
  for (const bad of ['0,6', -0.2, 0, 1.4, NaN, null]) assert.equal(cleanMaterialValues({ kmod: bad }).kmod, undefined, String(bad))
  for (const bad of ['2', -1, 11, Infinity]) assert.equal(cleanMaterialValues({ kdef: bad }).kdef, undefined, String(bad))
  assert.equal(cleanMaterialValues({ kdef: 0 }).kdef, 0, 'no creep is a value')
  const raw = { id: 'p', name: 'p', assemblies: [], customMaterials: [own({ kmod: '0,6', kdef: -1 })] }
  const p = validateProject(raw)
  assert.equal(p.customMaterials[0].kmod, undefined)
  assert.equal(p.customMaterials[0].kdef, undefined)
  assert.deepEqual(describeLoadChanges(raw, p).map((c) => [c.kind, c.where, c.field]).sort(), [['removed', 'Eigen', 'kdef'], ['removed', 'Eigen', 'kmod']])
  // a script that hands such a material to the statics directly gets finite numbers, not NaN or an infinite stiffness
  const perm = permanentMaterial(own({ kmod: '0,6', kdef: -1 }))
  assert.ok(Number.isFinite(perm.bendingStrength) && Number.isFinite(perm.eModul), JSON.stringify(perm))
  assert.equal(perm.bendingStrength, 14 * 0.3, 'panel k_mod')
})

test('a board of a material without a strength is not checked; with all values it is rated', () => {
  const board = (id, w, h, d, pos, extra = {}) => ({ id, name: id, width: w, height: h, depth: d, position: { x: pos[0], y: pos[1], z: pos[2] }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex-birke', color: '#fff', ...extra })
  const screw = [{ id: 's', type: 'wood_screw', diameter: 4, length: 40, quantity: 2, headType: 'countersunk' }]
  const joints = ['left', 'right'].map((s) => ({ id: s, type: 'screw', boardA: 'shelf', boardB: s, position: { x: 0, y: 0, z: 0 }, fasteners: screw }))
  const boards = [board('left', 18, 720, 300, [0, 0, 0]), board('right', 18, 720, 300, [582, 0, 0]), board('shelf', 564, 19, 300, [18, 400, 0], { materialId: 'own' })]
  const run = (m) => simulateStatics(boards, { payloadKg: 20, joints, customMaterials: [m] }).results.get('shelf')
  assert.equal(run(own({ eModul: 0 })).status, 'notChecked')
  assert.deepEqual(run(own({ eModul: 0 })).notChecked.missing, ['eModul'])
  assert.notEqual(run(own()).status, 'notChecked')
})

test('the thickness list: ";" separates, a comma between digits is a decimal comma', () => {
  assert.deepEqual(parseThicknessList('18,5; 22'), { values: [18.5, 22], bad: null })
  assert.deepEqual(parseThicknessList('6,5'), { values: [6.5], bad: null }, 'not 6 and 5')
  assert.deepEqual(parseThicknessList('18, 22, 25'), { values: [18, 22, 25], bad: null }, 'lists as older versions wrote them')
  assert.deepEqual(parseThicknessList('18.5;22 ; 25'), { values: [18.5, 22, 25], bad: null })
  assert.deepEqual(parseThicknessList('18; x; 25').bad, 'x', 'named, not dropped')
  assert.deepEqual(parseThicknessList('1,000').bad, '1,000', 'ambiguous: refused, never guessed')
  assert.deepEqual(parseThicknessList('18;0').bad, '0')
  assert.deepEqual(parseThicknessList(''), { values: [], bad: null })
})
