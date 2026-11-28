// One lookup order for hardware (E7): the project's own item first, then the catalogue, as for materials.
// The cost list took the catalogue item first, the gap rule the project's own; with the same id in both
// they disagreed. data/hardware.ts hardwareById is the one lookup.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { srcPath, relative } from './src-paths.mjs'

registerHooks({
  resolve(spec, ctx, next) {
    try { return next(spec, ctx) } catch (e) {
      if (spec.startsWith('.') && !/\.\w+$/.test(spec)) return next(spec + '.ts', ctx)
      throw e
    }
  }
})
const { hardwareItems, hardwareById, carriesHardware, bridgesOf, hingeEdgeOf } = await import('../../src/renderer/src/data/hardware.ts')
const { hardwareCostRows } = await import('../../src/renderer/src/utils/usage.ts')

// the project redefines a catalogue id: its own price, category and gap
const catalogue = hardwareItems.find((h) => h.category === 'hinges')
const own = { id: catalogue.id, name: 'Eigene Schiene', nameEn: 'Own runner', category: 'slides', unitPrice: 9.5, bridgesMm: [12.5, 13] }
const board = { id: 'b', name: 'Seite', hardware: [{ hardwareId: catalogue.id, quantity: 2 }] }

test('the project\'s own item wins everywhere: cost list, category test and gap rule agree', () => {
  assert.equal(hardwareById(catalogue.id, [own]), own)
  assert.equal(hardwareById(catalogue.id, []), catalogue)
  const [row] = hardwareCostRows([{ id: 'a', name: 'Regal', visible: true, boards: [board], joints: [] }], [own], { byRole: false, lang: 'de' })
  assert.equal(row.name, 'Eigene Schiene')
  assert.equal(row.unitPrice, 9.5)
  assert.equal(carriesHardware(board, 'slides', [own]), true)
  assert.equal(carriesHardware(board, 'hinges', [own]), false)
  assert.deepEqual(bridgesOf(catalogue.id, { customHardware: [own] }), [12.5, 13])
  // the hinge side (workshop output): the project's runner is no hinge, so its edge is no hinge side
  const sided = { ...board, hardware: [{ hardwareId: catalogue.id, quantity: 2, edge: 'e3' }] }
  assert.equal(hingeEdgeOf(sided, [own]), undefined)
  assert.equal(hingeEdgeOf(sided, []), 'e3')
})

test('no other place looks hardware up in its own order', async () => {
  // catalogue-only on purpose: the hinge calculator offers catalogue systems; the boring list reads only
  // the catalogue (known defect W4, workshop output)
  const ALLOWED = new Set(['data/hardware.ts', 'components/panels/HingeCalcPanel.tsx', 'services/boring-calc.ts'])
  const root = srcPath('../../src/renderer/src/', import.meta.url)
  const offenders = []
  const walk = async (dir) => {
    for (const e of await readdir(dir, { withFileTypes: true })) {
      const p = join(dir, e.name)
      if (e.isDirectory()) await walk(p)
      else if (/\.(ts|tsx)$/.test(e.name) && !ALLOWED.has(relative(root, p))) {
        const src = await readFile(p, 'utf8')
        if (/hardwareItems\.find\(|customHardware\??\.find\(/.test(src)) offenders.push(relative(root, p))
      }
    }
  }
  await walk(root)
  assert.deepEqual(offenders, [])
})
