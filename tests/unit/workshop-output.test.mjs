// Guards for the workshop output (cutting list, nesting, boring list, shop drawings, cost): rules read
// from the sources, and the pure functions behind the panels.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { registerHooks } from 'node:module'
import { srcPath, relative } from './src-paths.mjs'

registerHooks({
  resolve(spec, ctx, next) {
    try { return next(spec, ctx) } catch (e) {
      if (spec.startsWith('.') && !/\.\w+$/.test(spec)) return next(spec + '.ts', ctx)
      throw e
    }
  }
})

const ROOT = srcPath('../../src/renderer/src/', import.meta.url)
const { fastenerSummary } = await import('../../src/renderer/src/utils/usage.ts')

async function sources(dir) {
  const out = []
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) out.push(...await sources(path))
    else if (/\.(ts|tsx)$/.test(entry.name)) out.push(path)
  }
  return out
}

test('every switch in the panels menu switches something that is shown', async () => {
  // "Show borings" toggled a flag no component read; a switch must change what some view draws
  const hub = await readFile(join(ROOT, 'components/layout/PanelHub.tsx'), 'utf8')
  const selectors = Object.fromEntries([...hub.matchAll(/const (\w+)\s*=\s*useUIStore\(\(s\) => s\.(\w+)\)/g)].map((m) => [m[1], m[2]]))
  const switched = [...hub.matchAll(/switchOn:\s*(\w+)/g)].map((m) => selectors[m[1]])
  assert.ok(switched.length >= 2, `switches found: ${switched}`)
  const others = []
  for (const f of await sources(join(ROOT, 'components'))) {
    const rel = relative(ROOT, f)
    if (rel === 'components/layout/PanelHub.tsx' || rel === 'components/layout/CommandPalette.tsx') continue
    others.push(await readFile(f, 'utf8'))
  }
  for (const flag of switched) {
    assert.ok(others.some((text) => new RegExp(`\\b${flag}\\b`).test(text)), `the switch for "${flag}" changes nothing that is drawn`)
  }
})

test('the fastener summary keeps materials and heads apart, as they are bought', () => {
  const f = (type, diameter, length, quantity, headType, material) => ({ id: `${type}${diameter}${headType}${material}`, type, diameter, length, quantity, headType, material })
  const joints = [
    { fasteners: [f('wood_screw', 4, 40, 6, 'countersunk', 'steel'), f('wood_screw', 4, 40, 4, 'countersunk', 'stainless')] },
    { fasteners: [f('wood_screw', 4, 40, 2, 'pan', 'steel'), f('wood_screw', 4, 40, 3, 'countersunk', 'steel')] },
    // a wooden dowel has no head and no fastener material: its stored defaults do not split it
    { fasteners: [f('dowel_pin', 8, 35, 4, 'countersunk', 'steel'), f('dowel_pin', 8, 35, 2, 'pan', 'brass')] }
  ]
  // before, all four screw lines were one row "wood_screw 4 × 40: 15"
  assert.deepEqual(fastenerSummary(joints).map((r) => [r.type, r.headType, r.material, r.qty]), [
    ['dowel_pin', undefined, undefined, 6],
    ['wood_screw', 'countersunk', 'stainless', 4],
    ['wood_screw', 'countersunk', 'steel', 9],
    ['wood_screw', 'pan', 'steel', 2]
  ])
})

test('cost: a material without a price says so in print and CSV, and the total says it is too low', async () => {
  const cost = await import('../../src/renderer/src/utils/costExport.ts')
  const text = {
    money: (v) => `${v.toFixed(2).replace('.', ',')} €`, area: (v) => `${v} m²`, roleLabel: () => 'Korpus',
    type: { material: 'Material', hardware: 'Beschlag' }, missing: 'fehlt', guidePrice: 'Richtwert', noPrice: 'Kein Preis',
    notes: { guide: 'Richtwert.', missing: 'Beschlag fehlt.', noPrice: 'Ein Material hat keinen Preis.' }, extrasHeading: 'Arbeit',
    incompleteTotal: (amount) => `mind. ${amount} – unvollständig`   // decision 0272
  }
  const unpriced = { kind: 'material', row: { materialId: 'eigen', name: 'Eigene Platte', areaSqm: 2, cost: 0 }, unitPrice: 0, guide: false, noPrice: true }
  // before, this line printed "0,00" and the total left it out without a word
  assert.deepEqual(cost.costLineCells(unpriced, text), { type: 'Material', name: 'Eigene Platte', qty: '2 m²', unit: 'Kein Preis', total: '–', guide: false })
  const table = { byRole: false, groups: [{ role: undefined, items: [unpriced] }], extras: [], total: 0 }
  assert.deepEqual(cost.costNotes(table, text), ['Ein Material hat keinen Preis.'])
  assert.deepEqual(cost.costCsvRows(table, text, { type: 'Typ', name: 'Name', qty: 'Menge', unit: 'Einheitspreis', total: 'Gesamt', role: 'Rolle' }).at(-1), ['Ein Material hat keinen Preis.'])
  // and the total reads as a lower bound, not as the sum (decision 0272)
  assert.deepEqual(cost.costCsvRows(table, text, { type: 'Typ', name: 'Name', qty: 'Menge', unit: 'Einheitspreis', total: 'Gesamt', role: 'Rolle' }).at(-2), ['', '', '', '', 'mind. 0,00 € – unvollständig'])
  // an own price of 0 is a price: shown as 0,00, no note
  const free = { ...unpriced, noPrice: false }
  assert.equal(cost.costLineCells(free, text).total, '0,00 €')
  assert.deepEqual(cost.costNotes({ ...table, groups: [{ role: undefined, items: [free] }] }, text), [])
})

test('cost: headings add up the rounded lines they stand above', async () => {
  const cost = await import('../../src/renderer/src/utils/costExport.ts')
  const line = (c) => ({ kind: 'material', row: { materialId: String(c), name: 'M', areaSqm: 1, cost: c }, unitPrice: c, guide: false })
  // 49.996 and 14.996 are shown as 50.00 and 15.00: the heading reads 65.00, not 64.99
  const g = { role: 'carcass', items: [line(49.996), line(14.996)] }
  assert.equal(cost.groupTotal(g), 65)
  const text = { money: (v) => v.toFixed(2), area: String, roleLabel: () => 'Korpus', type: { material: 'Material', hardware: 'Beschlag' }, missing: '', guidePrice: '', notes: { guide: '', missing: '' }, extrasHeading: 'Arbeit' }
  const { body } = cost.costPrintParts({ byRole: true, groups: [g], extras: [], total: 65 }, text)
  assert.match(body, /<tr class="g"><td colspan="3">Korpus<\/td><td>65\.00<\/td><\/tr>/)
  assert.equal(cost.cents(0.1 + 0.2), 0.3)
})

test('one rule decides what is sawn, and every sheet output asks it', async () => {
  const { isSawn } = await import('../../src/renderer/src/utils/cuttingDims.ts')
  assert.equal(isSawn({ role: 'appliance' }), false)
  assert.equal(isSawn({ role: 'bought' }), false)
  assert.equal(isSawn({ role: 'carcass' }), true)
  assert.equal(isSawn({}), true, 'a part without a role is sawn, as before')
  const { exportDxf } = await import('../../src/renderer/src/utils/dxf.ts')
  const oven = { id: 'o', name: 'Backofen', width: 595, height: 595, depth: 560, position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'stahl', color: '#888', role: 'appliance' }
  assert.doesNotMatch(exportDxf([oven]), /Backofen/)
  // the cut list and the shop drawings are built for the window and a script in one place each (utils/cutListDocument,
  // utils/binderDrawings), which ask isSawn; the panels list what those give
  for (const f of ['utils/cutListDocument.ts', 'components/panels/CostPanel.tsx', 'utils/binderDrawings.ts', 'utils/nesting.ts', 'utils/dxf.ts']) {
    assert.match(await readFile(join(ROOT, f), 'utf8'), /\bisSawn\b/, `${f} asks isSawn`)
  }
  assert.match(await readFile(join(ROOT, 'components/panels/CuttingList.tsx'), 'utf8'), /\bcutList\(project,/, 'the cut list panel lists what utils/cutListDocument gives')
  assert.match(await readFile(join(ROOT, 'components/panels/ShopDrawingsPanel.tsx'), 'utf8'), /\bdrawnParts\(project\)/, 'the shop drawings panel counts the parts utils/binderDrawings draws')
  // the role list names the role, so a script or the AI can set it
  const { BOARD_ROLES } = await import('../../src/renderer/src/types/furniture.ts')
  assert.ok(BOARD_ROLES.includes('bought'))
})

test('edges E1–E4 are named in the room as the drawings put them', async () => {
  const { edgeRoomNames, bandedEdges } = await import('../../src/renderer/src/utils/faceDrawing.ts')
  const at = (w, h, d, extra = {}) => ({ id: 'b', name: 'b', width: w, height: h, depth: d, position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', color: '#fff', ...extra })
  // a lying shelf: E1 at the wall side, E2 at the front (the type comment used to call E1 the front edge)
  assert.deepEqual(edgeRoomNames(at(564, 18, 300)), { e1: 'back', e2: 'front', e3: 'left', e4: 'right' })
  // a side panel: E1 back, E2 front, E3 bottom, E4 top
  assert.deepEqual(edgeRoomNames(at(18, 720, 300)), { e1: 'back', e2: 'front', e3: 'bottom', e4: 'top' })
  // a door seen from the front
  assert.deepEqual(edgeRoomNames(at(500, 700, 19)), { e1: 'bottom', e2: 'top', e3: 'left', e4: 'right' })
  assert.deepEqual(bandedEdges(at(564, 18, 300, { edgeBanding: { e2: true, e3: true } })), [{ key: 'e2', room: 'front' }, { key: 'e3', room: 'left' }])
  const type = await readFile(join(ROOT, 'types/furniture.ts'), 'utf8')
  assert.doesNotMatch(type, /e1\?: boolean\s*\/\/ front/, 'the type no longer calls E1 the front edge')
})

test('DXF: one closed outline per part, notches cut into it, laid as drawn, edges named', async () => {
  const { exportDxf } = await import('../../src/renderer/src/utils/dxf.ts')
  const at = (w, h, d, extra = {}) => ({ id: 'b', name: 'Boden', width: w, height: h, depth: d, position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', color: '#fff', ...extra })
  // a shelf 600 wide, 400 deep, with a 100 × 50 notch at its back left corner (x 0–100, z 0–50) and a hole
  const shelf = at(600, 18, 400, { edgeBanding: { e2: true }, cutouts: [{ id: 'n', x: 0, z: 0, width: 100, depth: 50 }, { id: 'h', x: 250, z: 150, width: 100, depth: 100 }] })
  const lines = exportDxf([shelf]).split('\n')
  const vertices = (layer) => {
    const out = []
    for (let i = 0; i < lines.length; i++) if (lines[i] === 'VERTEX' && lines[i + 2] === layer) out.push([Number(lines[i + 4]), Number(lines[i + 6])])
    return out
  }
  const outline = vertices('OUTLINE')
  // six corners: the stepped outline, not the uncut rectangle
  assert.equal(outline.length, 6)
  const area = outline.reduce((s, [ax, ay], i) => { const [bx, by] = outline[(i + 1) % outline.length]; return s + ax * by - bx * ay }, 0) / 2
  assert.equal(area, 600 * 400 - 100 * 50, 'counter-clockwise, the notch taken out')
  // drawn from above with the wall side on top: the notch at the back left is the top left corner
  assert.ok(outline.some(([x, y]) => x === 100 && y === 400) && outline.some(([x, y]) => x === 0 && y === 350))
  // only the hole inside is a CUTOUT contour
  assert.equal(lines.filter((l, i) => l === 'POLYLINE' && lines[i + 2] === 'CUTOUT').length, 1)
  // the text names the banded edge in the room
  assert.match(lines.join('\n'), /Boden {2}600x400x18mm {2}E2 front/)
  assert.match(exportDxf([shelf], undefined, { edge: (n) => ({ front: 'vorn' })[n] ?? n, grainThickness: 'Faser: Dicke?' }), /E2 vorn/)
})

test('a cutout a resize cut back or pushed off the part is said in the outputs', async () => {
  const { cutoutWarnings, clampCutouts } = await import('../../src/renderer/src/utils/geometry.ts')
  const { exportDxf } = await import('../../src/renderer/src/utils/dxf.ts')
  // a shelf made narrower: a hole measured from the right edge now reaches past the left edge, another lies off the part
  const shelf = {
    id: 's', name: 'Boden', width: 300, height: 18, depth: 400, position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', color: '#fff',
    cutouts: [{ id: 'a', x: 250, z: 0, width: 100, depth: 60, uFrom: 'max' }, { id: 'b', x: 400, z: 100, width: 50, depth: 50 }]
  }
  assert.deepEqual(cutoutWarnings(shelf), [{ n: 1, problem: 'beyond' }, { n: 2, problem: 'outside' }])
  // what is built is cut back (before, outputs read only this, without a word)
  assert.equal(clampCutouts(shelf).length, 1)
  assert.match(exportDxf([shelf]), /cut-out 1: cut back at the edge; cut-out 2: not built/)
  assert.deepEqual(cutoutWarnings({ ...shelf, cutouts: [] }), [])
})

test('a square post through a round hole of its width collides; a thin post does not; a thin web is said', async () => {
  const { detectCollisions3D } = await import('../../src/renderer/src/utils/collision.ts')
  const { cutoutWarnings, MIN_WEB_MM } = await import('../../src/renderer/src/utils/geometry.ts')
  const at = (id, w, h, d, [x, y, z], extra = {}) => ({ id, name: id, width: w, height: h, depth: d, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', color: '#fff', ...extra })
  // a shelf 600 × 400 with a Ø 60 hole whose centre is at x 300, z 200
  const shelf = at('shelf', 600, 18, 400, [0, 300, 0], { cutouts: [{ id: 'r', shape: 'circle', x: 270, z: 170, width: 60, depth: 60 }] })
  // a 60 × 60 post through it: its corners stand in the material (it used to count as inside the hole's square)
  assert.equal(detectCollisions3D([shelf, at('post', 60, 700, 60, [270, 0, 170])]).length, 1)
  // a 40 × 40 post fits the circle (corners 28.3 mm from the centre)
  assert.deepEqual(detectCollisions3D([shelf, at('thin', 40, 700, 40, [280, 0, 180])]), [])
  // a hole 0.4 mm from the edge is built, and said: its web breaks off
  const web = at('b', 600, 18, 400, [0, 0, 0], { cutouts: [{ id: 'h', x: 0.4, z: 100, width: 50, depth: 50 }] })
  assert.deepEqual(cutoutWarnings(web), [{ n: 1, problem: 'web' }])
  const fine = at('c', 600, 18, 400, [0, 0, 0], { cutouts: [{ id: 'h', x: MIN_WEB_MM, z: 100, width: 50, depth: 50 }] })
  assert.deepEqual(cutoutWarnings(fine), [])
})
