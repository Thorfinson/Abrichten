// The order of the materials panel (utils/materialList): what is open and what the project uses first, the rest of the
// catalogue folded. Before: the project's own materials, then all 26 catalogue materials with two lines each, and the
// one timber whose strength was not known looked like every other grey line. Known answers on an invented shelf
// "Musterregal" of chipboard and an own board, with spruce of unknown grade that nothing uses yet:
//  - the spruce leads (its strength is open: parts of it would not be checked), then what is used, then the own
//    board nothing uses, then a catalogue material whose stock form the project states;
//  - every other catalogue material is folded, in the catalogue's order; a catalogue material the project redefines is
//    listed once, as the project's own.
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
const { materialList } = await import('../../src/renderer/src/utils/materialList.ts')
const { materials } = await import('../../src/renderer/src/data/materials.ts')

const own = (id) => ({ id, name: id, nameEn: id, category: 'panel', density: 600, eModul: 3000, bendingStrength: 15, defaultThickness: [18], color: '#cccccc' })
const part = (id, materialId) => ({ id, name: id, width: 600, height: 18, depth: 300, position: { x: 0, y: 0, z: 0 }, materialId })

test('open first, then what is used, then the own and stated ones; the rest folded', () => {
  const project = {
    customMaterials: [own('musterplatte'), own('reserveplatte')],
    materialGrades: { fichte: { strengthClass: 'unknown', source: 'ohne Stempel' }, eiche: { strengthClass: 'C24' } },
    materialStock: { granit: [{ kind: 'supplierCut' }] },
    assemblies: [{ id: 'a', name: 'Musterregal', visible: true, joints: [], boards: [part('p1', 'spanplatte'), part('p2', 'musterplatte')] },
      { id: 'b', name: 'Variante', visible: false, joints: [], boards: [part('p3', 'mdf')] }]
  }
  const { shown, more } = materialList(project, materials)
  const ids = shown.map((e) => e.material.id)
  assert.deepEqual(ids, ['fichte', 'musterplatte', 'mdf', 'spanplatte', 'reserveplatte', 'eiche', 'granit'])
  assert.deepEqual(shown.map((e) => [e.material.id, e.open, e.used, e.custom, e.stated]).slice(0, 3),
    [['fichte', true, false, false, true], ['musterplatte', false, true, true, false], ['mdf', false, true, false, false]])
  // a variant not ticked still uses its material; a graded oak is stated, not open
  assert.equal(shown.find((e) => e.material.id === 'eiche').open, false)
  // the rest of the catalogue, in its order, nothing twice
  assert.equal(shown.length + more.length, materials.length + 2)
  assert.deepEqual(more.map((e) => e.material.id), materials.map((m) => m.id).filter((id) => !ids.includes(id)))
})

test('a catalogue material the project redefines is listed once, as its own', () => {
  const project = { customMaterials: [{ ...own('mdf'), name: 'MDF eigen' }], assemblies: [{ id: 'a', name: 'x', boards: [part('p', 'mdf')], joints: [] }] }
  const { shown, more } = materialList(project, materials)
  assert.deepEqual(shown.map((e) => [e.material.id, e.material.name, e.custom]), [['mdf', 'MDF eigen', true]])
  assert.ok(!more.some((e) => e.material.id === 'mdf'))
  // a grade on a material it does not apply to (a panel) is no open state
  const panel = materialList({ assemblies: [], materialGrades: { mdf: { strengthClass: 'unknown' } } }, materials)
  assert.ok(!panel.shown.some((e) => e.material.id === 'mdf'))
})
