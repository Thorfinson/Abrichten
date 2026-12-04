// The outputs checked against each other, and an impact report per change (decision 0172). Each workshop output comes
// from its own builder (cut list, sheet layout, bar plan, order list, DXF, drilling list) and could drift from the
// others; utils/outputCrossCheck makes them all as the window and the export command do and compares: the same parts,
// sizes and counts. utils/impactReport runs every output and check on two versions of a project and says what changes.
// Known answers, on the bundled sample and an invented shelf unit "Musterregal" with sheet parts, a batten on bars, a
// stone top cut by the supplier, an appliance, screws and a hinge:
//  - as the app makes them, all outputs agree, and each check compared something;
//  - a builder that drifts (a stood-in DXF without a part, an order list with a sheet too few, a layout at another size)
//    is named, with the part and both values;
//  - a change of one part's width changes the outputs that list that part, by its label, and none that does not; a
//    colour changes no output; a release changes no output, only the release check;
//  - scripts/check-project.mjs: the same as JSON or text, the impact of two files, a copy for format 1 (never over the
//    file itself, refused for a newer format).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { app, translator } from '../../scripts/lib/app.mjs'
import { checkProject, impactOfFiles, writeForFormat } from '../../scripts/check-project.mjs'

const { validateProject } = await app('renderer/src/utils/validateProject.ts')
const { crossCheckOutputs, crossCheckLines } = await app('renderer/src/utils/outputCrossCheck.ts')
const { impactReport, impactLines } = await app('renderer/src/utils/impactReport.ts')
const { dxfDocument } = await app('renderer/src/utils/dxfDocument.ts')
const { orderList } = await app('renderer/src/utils/orderList.ts')
const { nestingLayout } = await app('renderer/src/utils/nestingDocument.ts')
const { projectFileContent } = await app('shared/projectFile.ts')
const t = await translator('de')

const sample = async () => validateProject(JSON.parse(await readFile(new URL('../../src/renderer/src/assets/sample-project.json', import.meta.url), 'utf8')))
const board = (id, name, w, h, d, pos, extra = {}) => ({ id, name, width: w, height: h, depth: d, position: { x: pos[0], y: pos[1], z: pos[2] }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', color: '#d2b48c', ...extra })
const musterregal = () => validateProject({
  id: 'mr', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  assemblies: [{ id: 'regal', name: 'Regal', shortName: 'Regal', visible: true, boards: [
    board('sl', 'Seite links', 19, 720, 400, [0, 0, 0]),
    board('sr', 'Seite rechts', 19, 720, 400, [581, 0, 0]),
    board('bo', 'Boden', 562, 19, 400, [19, 0, 0]),
    board('tu', 'Tür', 600, 720, 19, [0, 0, 400], { hardware: [{ hardwareId: 'blum-clip-top-110', quantity: 2, edge: 'e3' }] }),
    board('le', 'Leiste', 1200, 40, 60, [0, 760, 0], { materialId: 'fichte' }),
    board('pl', 'Abdeckplatte', 600, 30, 420, [0, 720, 0], { materialId: 'granit' }),
    board('ge', 'Kühlgerät', 560, 700, 380, [700, 0, 0], { role: 'appliance', materialId: 'stahl' })
  ], joints: [
    { id: 'j1', type: 'screw', boardA: 'bo', boardB: 'sl', position: { x: 9, y: 9, z: 200 }, fasteners: [{ id: 'f1', type: 'wood_screw', diameter: 4, length: 40, quantity: 3, headType: 'countersunk', material: 'steel' }] },
    { id: 'j2', type: 'screw', boardA: 'bo', boardB: 'sr', position: { x: 590, y: 9, z: 200 }, fasteners: [{ id: 'f2', type: 'wood_screw', diameter: 4, length: 40, quantity: 3, headType: 'countersunk', material: 'steel' }] }
  ] }]
})

test('the sample project and Musterregal: every output agrees with the others', async () => {
  for (const p of [await sample(), musterregal()]) {
    const r = crossCheckOutputs(p, t, 'de')
    assert.deepEqual(r.checks.filter((c) => c.differences.length).map((c) => [c.id, c.differences]), [], p.name)
    assert.equal(r.differences, 0)
  }
  const r = crossCheckOutputs(musterregal(), t, 'de')
  const compared = Object.fromEntries(r.checks.map((c) => [c.id, c.compared]))
  // six sawn parts (the appliance is an item), a group of sheets, a bar, a supplier's cut, the hinge's cups drilled
  assert.equal(compared.parts, 6)
  assert.ok(compared.sheets >= 1 && compared.bars === 1 && compared.barParts === 1 && compared.cutOrders === 1 && compared.items === 1)
  assert.equal(compared.dxfParts, 6)
  assert.ok(compared.drillings >= 1)
  assert.equal(compared.fasteners, 1)
  assert.equal(crossCheckLines(r, t)[0], 'Zuschnittliste und Plattenbelegung, jedes gesägte Teil einmal, im Zuschnittmaß: gleich (6 geprüft)')
})

test('an output that drifts is named, with the part and both values', () => {
  const p = musterregal()
  // a DXF that lost the door's drillings and has the floor 5 mm wider
  const dxf = (project, ctx) => {
    const lines = dxfDocument(project, ctx).replace('Regal 3  Boden  562x400x19mm', 'Regal 3  Boden  567x400x19mm').split('\n')
    // the first hinge cup (Ø 35) taken out: 0 CIRCLE 8 <layer> 10 x 20 y 30 z 40 r
    const at = lines.findIndex((l, i) => l === 'CIRCLE' && lines[i + 1] === '8' && lines[i + 2].startsWith('DRILL') && lines[i + 10] === '17.500')
    lines.splice(at - 1, 12)
    return lines.join('\n')
  }
  let r = crossCheckOutputs(p, t, 'de', undefined, { dxfDocument: dxf })
  const by = Object.fromEntries(r.checks.map((c) => [c.id, c.differences]))
  // named in words, and by a key no language changes (spec 13): the part's id
  // with the text its words say, the part's name (what a print of it counts, E86)
  assert.deepEqual(by.dxfParts.map(({ said, ...d }) => d), [{ what: 'size', part: 'Regal 3 Boden', key: 'bo', partId: 'bo', expected: '562 × 400 × 19', found: '567 × 400 × 19' }])
  assert.deepEqual(by.dxfParts[0].said.map((s) => [s.kind, s.owner.id, s.path]), [['board', 'bo', 'name']])
  assert.equal(by.drillings.length, 1)
  assert.equal(by.drillings[0].part, 'Regal 4 Tür')
  // an order list with a sheet too few, and a layout that lays the left side 10 mm short
  const order = (project, s, lang) => { const l = orderList(project, s, lang); return { ...l, lines: l.lines.map((x) => (x.group === 'sheet' ? { ...x, qty: x.qty - 1 } : x)) } }
  const layout = (project, s) => {
    const n = nestingLayout(project, s)
    return { ...n, groups: n.groups.map((g) => ({ ...g, sheets: g.sheets.map((sh) => ({ ...sh, placed: sh.placed.map((x) => (x.boardId === 'sl' ? { ...x, h: x.h - 10, w: x.w } : x)) })) })) }
  }
  r = crossCheckOutputs(p, t, 'de', undefined, { orderList: order, nestingLayout: layout })
  const lines = crossCheckLines(r, t)
  assert.ok(lines.some((l) => /^Plattenbelegung und Bestellliste, Platten je Werkstoff und Dicke: 1 Unterschied/.test(l)), lines.join('\n'))
  const side = r.checks.find((c) => c.id === 'parts').differences
  assert.deepEqual(side.map((d) => [d.what, d.part, d.expected]), [['size', 'Regal 1 Seite links', '720 × 400 × 19']])
})

test('impact: a wider part changes the outputs that list it, by its label; a colour changes none', () => {
  const before = musterregal()
  const after = structuredClone(before)
  after.assemblies[0].boards.find((b) => b.id === 'le').width = 1300   // the batten 100 mm longer
  const r = impactReport(before, after, t, 'de')
  const changed = Object.fromEntries(r.outputs.map((o) => [o.output, o.items.map((i) => i.name)]))
  assert.deepEqual(changed.cutList, ['Regal 5 Leiste'])
  assert.deepEqual(changed.dxf, ['Regal 5 Leiste'])
  assert.equal(changed.barPlan.length, 1)
  assert.deepEqual(changed.nesting, [], 'the batten is on a bar, not on a sheet')
  assert.deepEqual(changed.drillings, [])
  assert.deepEqual(r.design, ['Leiste: Breite 1200 → 1300'])
  assert.ok(impactLines(r, t).includes('Zuschnittliste ändert sich (1):'))

  const recoloured = structuredClone(before)
  recoloured.assemblies[0].boards[0].color = '#112233'
  const c = impactReport(before, recoloured, t, 'de')
  assert.deepEqual(c.outputs.filter((o) => o.changed).map((o) => o.output), [])
  assert.deepEqual(c.checks.filter((x) => x.changed).map((x) => x.check), [])
  assert.equal(c.design.length, 1)
})

test('impact: a release changes no output, only the release check', async () => {
  const { useProjectStore } = await app('renderer/src/store/useProjectStore.ts')
  const before = musterregal()
  useProjectStore.getState().loadProject(structuredClone(before))
  useProjectStore.getState().setReleased(true)
  const after = useProjectStore.getState().project
  const r = impactReport(before, after, t, 'de')
  assert.deepEqual(r.outputs.filter((o) => o.changed).map((o) => o.output), [])
  assert.deepEqual(r.checks.filter((x) => x.changed).map((x) => [x.check, x.before, x.after]), [['release', 'draft', 'released']])
})

async function files(t2) {
  const dir = await mkdtemp(join(tmpdir(), 'abrichten-check-'))
  t2.after(() => rm(dir, { recursive: true, force: true }))
  const a = join(dir, 'Musterregal.abrichten.json')
  const b = join(dir, 'Musterregal-neu.abrichten.json')
  const p = musterregal()
  await writeFile(a, projectFileContent(p))
  const q = structuredClone(p)
  q.assemblies[0].boards.find((x) => x.id === 'le').width = 1300
  await writeFile(b, projectFileContent(q))
  return { dir, a, b }
}

test('scripts/check-project.mjs: the format, the load report and the cross-checks of a file; the impact of two files', async (t2) => {
  const { a, b } = await files(t2)
  const r = await checkProject(a)
  assert.equal(r.ok, true, JSON.stringify(r.error))
  assert.deepEqual([r.format.version, r.format.readOnly], [2, false])
  assert.equal(r.lines[0], 'Dateiformat 2 · diese App liest und schreibt Format 2')
  assert.deepEqual(r.loadReport, [])
  assert.equal(r.crossCheck.differences, 0)
  const i = await impactOfFiles(a, b)
  assert.equal(i.ok, true)
  assert.deepEqual(i.impact.outputs.find((o) => o.output === 'cutList').items.map((x) => x.name), ['Regal 5 Leiste'])
  const bad = await checkProject(join(a, '..', 'fehlt.abrichten.json'))
  assert.deepEqual([bad.ok, bad.error.code], [false, 'invalid-file'])
})

test('scripts/check-project.mjs --write-for 1: a copy without the format field, never over the file, refused for a newer one', async (t2) => {
  const { dir, a } = await files(t2)
  const out = join(dir, 'Musterregal (Format 1).abrichten.json')
  const r = await writeForFormat(a, 1, out)
  assert.equal(r.ok, true, JSON.stringify(r.error))
  assert.equal('formatVersion' in JSON.parse(await readFile(out, 'utf8')), false)
  assert.deepEqual(r.leftOut, [])
  const same = await writeForFormat(a, 1, a)
  assert.deepEqual([same.ok, same.error.code], [false, 'same-file'])
  const newer = join(dir, 'neu.abrichten.json')
  await writeFile(newer, JSON.stringify({ ...JSON.parse(await readFile(a, 'utf8')), formatVersion: 3 }, null, 2))
  const refused = await writeForFormat(newer, 1, join(dir, 'x.abrichten.json'))
  assert.deepEqual([refused.ok, refused.error.code], [false, 'newer-format'])
  assert.match(refused.error.message, /Dateiformat 3/)
})
