// Guards the grain direction the structural check relies on, in the workshop outputs (spec 03, decision 0062): the cut
// list and the DXF mark it as required, nesting never turns such a part, also with rotation allowed, and the rule is
// derived each time from the part and its material (utils/grainUse), never stored.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { readFileSync } from 'node:fs'

registerHooks({
  resolve(spec, ctx, next) {
    try { return next(spec, ctx) } catch (e) {
      if (spec.startsWith('.') && !/\.\w+$/.test(spec)) return next(spec + '.ts', ctx)
      throw e
    }
  }
})
const { cuttingDims, grainText } = await import('../../src/renderer/src/utils/cuttingDims.ts')
const { nestBoards } = await import('../../src/renderer/src/utils/nesting.ts')
const { exportDxf } = await import('../../src/renderer/src/utils/dxf.ts')
const { getMaterialById } = await import('../../src/renderer/src/data/materials.ts')
const { KNOWN_FIELDS } = await import('../../src/renderer/src/utils/validateProject.ts')
const { translateFrom } = await import('../../src/renderer/src/services/contactText.ts')
const de = translateFrom(JSON.parse(readFileSync(new URL('../../src/renderer/src/i18n/de.json', import.meta.url), 'utf8')))

let n = 0
const board = (w, h, d, extra = {}) => ({
  id: `b${++n}`, name: `b${n}`, width: w, height: h, depth: d,
  position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 },
  materialId: 'multiplex-birke', color: '#fff', ...extra
})
const placed = (r) => r.groups.flatMap((g) => g.sheets.flatMap((s) => s.placed))
const own = { id: 'ply', name: 'Platte', nameEn: 'Panel', category: 'panel', density: 600, eModul: 8000, bendingStrength: 30, eModulAcross: 4000, bendingStrengthAcross: 20, defaultThickness: [19], color: '#cccccc', grain: false }

test('the cut list says a grain direction is required where the structural check relies on it', () => {
  const req = (b, m = getMaterialById(b.materialId)) => cuttingDims(b, m).grainRequired
  // birch plywood and solid wood differ along and across: their direction is required
  assert.equal(req(board(564, 18, 300, { grainDirection: 'width' })), true)
  assert.equal(req(board(18, 720, 300, { grainDirection: 'height', materialId: 'buche' })), true)
  assert.equal(req(board(564, 18, 300, { grainDirection: 'depth', materialId: 'osb' })), true)
  // a project material with values across too, whatever its flag "grain" says
  assert.equal(req(board(564, 19, 300, { grainDirection: 'width', materialId: 'ply' }), own), true)
  // one value: the direction is only for the look (a decor chipboard), not required
  assert.equal(req(board(564, 18, 300, { grainDirection: 'width', materialId: 'spanplatte' })), false)
  assert.equal(req(board(564, 18, 300, { grainDirection: 'width', materialId: 'eiche-furniert' })), false)
  // no direction, one along the thickness, no material given: nothing to require
  assert.equal(req(board(564, 18, 300)), false)
  assert.equal(req(board(564, 18, 300, { grainDirection: 'height' })), false)
  assert.equal(cuttingDims(board(564, 18, 300, { grainDirection: 'width' })).grainRequired, false)
  // in words, the same in every list
  const dims = cuttingDims(board(18, 720, 300, { grainDirection: 'height' }), getMaterialById('multiplex-birke'))
  assert.equal(grainText(dims, de), 'längs – Pflicht (Statik)')
  assert.equal(grainText(cuttingDims(board(564, 18, 300, { grainDirection: 'depth', materialId: 'spanplatte' }), getMaterialById('spanplatte')), de), 'quer')
  assert.equal(grainText(cuttingDims(board(564, 18, 300, { grainDirection: 'height' }), getMaterialById('multiplex-birke')), de), 'Dicke?')
  assert.equal(grainText(cuttingDims(board(564, 18, 300), getMaterialById('multiplex-birke')), de), '')
})

test('nesting never turns a part whose grain the check relies on, also with rotation allowed', () => {
  // a 400 × 2200 face with its grain along the 400: kept, it stands 2200 high on a 2070 sheet and fits nowhere
  const ply = board(400, 18, 2200, { grainDirection: 'width' })
  assert.equal(nestBoards([ply], 2800, 2070, 3, true).groups[0].unplacedCount, 1, 'required: not turned to fit')
  // a chipboard part with the same direction is only for the look: "allow rotation" turns it
  const chip = board(400, 18, 2200, { grainDirection: 'width', materialId: 'spanplatte' })
  assert.equal(nestBoards([chip], 2800, 2070, 3, true).groups[0].unplacedCount, 0)
  // a required part lays its grain along the sheet's grain, whichever size of the sheet that is
  const door = board(400, 700, 18, { grainDirection: 'height' })
  const [w] = placed(nestBoards([door], 2800, 2070, 3, true))
  assert.deepEqual([w.w, w.h, w.rotated], [700, 400, false])
  const [h] = placed(nestBoards([door], 1250, 2500, 3, true, undefined, { sheetGrain: 'height' }))
  assert.deepEqual([h.w, h.h, h.rotated], [400, 700, false])
  // a project material's part: known through the project's materials
  const mine = board(400, 18, 2200, { grainDirection: 'width', materialId: 'ply' })
  assert.equal(nestBoards([mine], 2800, 2070, 3, true, [own]).groups[0].unplacedCount, 1)
})

test('the DXF puts a required grain on a layer of its own and says so in the text', () => {
  const side = board(18, 720, 300, { grainDirection: 'height', name: 'Seite' })
  const lines = exportDxf([side], undefined, { edge: (x) => x, grainThickness: 'Faser: Dicke?', grainRequired: 'Faserrichtung Pflicht (Statik)' }).split('\n')
  const layersOfLines = []
  for (let i = 0; i < lines.length - 2; i++) if (lines[i] === 'LINE' && lines[i + 1] === '8') layersOfLines.push(lines[i + 2])
  assert.deepEqual(layersOfLines, ['GRAIN_REQUIRED'])
  assert.ok(lines.includes('GRAIN_REQUIRED'), 'the layer is defined')
  assert.ok(lines.some((l) => /^Seite {2}720x300x18mm {2}Faserrichtung Pflicht \(Statik\)$/.test(l)), lines.filter((l) => l.startsWith('Seite')).join())
  // a chipboard part's grain is only drawn
  const chip = exportDxf([board(18, 720, 300, { grainDirection: 'height', materialId: 'spanplatte', name: 'Seite' })]).split('\n')
  assert.ok(chip.includes('GRAIN') && !chip.some((l) => /Pflicht|required/.test(l)))
  // a project material is known through the project's materials; English without words
  assert.match(exportDxf([board(18, 720, 300, { grainDirection: 'height', materialId: 'ply', name: 'Seite' })], undefined, undefined, { customMaterials: [own] }), /grain direction required \(statics\)/)
})

test('"required" is derived, not stored: the part has no field for it', () => {
  assert.equal([...KNOWN_FIELDS.board].some((f) => /grain/i.test(f) && f !== 'grainDirection'), false)
  // the same part reads required or not by its material alone
  const b = board(564, 18, 300, { grainDirection: 'width' })
  assert.equal(cuttingDims(b, getMaterialById('multiplex-birke')).grainRequired, true)
  assert.equal(cuttingDims({ ...b, materialId: 'mdf' }, getMaterialById('mdf')).grainRequired, false)
})
