// The cut list lists what is sawn (decision 0384). Its panel held four lists: the sawn parts, the parts not sawn, the
// fasteners and the bar plan. The bar plan is an output of its own (decision 0383, bar-plan-output.test.mjs); here:
//  - the fasteners stand in the order list only. That holds because the order list has every one of them at the same
//    count: checked row by row on an invented cabinet with every kind of fastener — two heads and two materials of one
//    screw, one size in two joints, stated positions, a bracket fixed into each part, a count that is no whole number,
//    an unticked assembly — on the app's sample, and on the published example where it is there;
//  - the cut list's builder, print and CSV hold no fastener; the parts not sawn stay in all three, so no part is
//    missing silently — on the screen as one folded line with their number, on paper listed as before;
//  - the cross-check of the fasteners holds the order list against the joints of the model, since no second output
//    lists them: an order list that lost a line, has a wrong count or a line too many is named;
//  - the workshop binder has the order list as a section (decision 0391), so its cut list section holds no fastener
//    either: binder-lists.test.mjs.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { app, translator } from '../../scripts/lib/app.mjs'
import { srcPath } from './src-paths.mjs'

const { validateProject } = await app('renderer/src/utils/validateProject.ts')
const { cutList, cutListCsv, cutListPrintHtml, DEFAULT_CUT_LIST_VIEW } = await app('renderer/src/utils/cutListDocument.ts')
const { orderList, orderSettingsOf, orderLineCells } = await app('renderer/src/utils/orderList.ts')
const { orderText, orderListCsv, orderListPrintHtml, orderFieldsOf } = await app('renderer/src/utils/orderListDocument.ts')
const { fastenerSummary } = await app('renderer/src/utils/usage.ts')
const { activeJoints } = await app('renderer/src/utils/activeParts.ts')
const { crossCheckOutputs, crossCheckLines, CROSS_CHECKS } = await app('renderer/src/utils/outputCrossCheck.ts')
const { binderHtml } = await app('renderer/src/utils/binder.ts')
const { binderOptions, dayDate } = await app('renderer/src/utils/documentSet.ts')
const { releaseMarkOf } = await app('renderer/src/utils/releaseText.ts')
const { workshopOf } = await app('renderer/src/utils/workshopSettings.ts')
const { DEFAULT_ROWS } = await app('renderer/src/utils/drillings.ts')
const de = await translator('de')
const en = await translator('en')

const ROOT = srcPath('../../src/renderer/src/', import.meta.url)
const read = (rel) => readFile(join(ROOT, rel), 'utf8')

const board = (id, name, w, h, d, pos, extra = {}) => ({ id, name, width: w, height: h, depth: d, position: { x: pos[0], y: pos[1], z: pos[2] }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', color: '#d2b48c', ...extra })
const f = (id, type, diameter, length, quantity, headType = 'countersunk', material = 'steel', extra = {}) => ({ id, type, diameter, length, quantity, headType, material, ...extra })
/** An invented cabinet "Musterschrank" with every kind of fastener, an appliance and a bought part */
const musterschrank = () => validateProject({
  id: 'ms', name: 'Musterschrank', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  assemblies: [
    { id: 'k', name: 'Korpus', shortName: 'Korpus', visible: true, boards: [
      board('sl', 'Seite links', 19, 720, 400, [0, 0, 0]), board('sr', 'Seite rechts', 19, 720, 400, [581, 0, 0]),
      board('bo', 'Boden', 562, 19, 400, [19, 0, 0]), board('de', 'Deckel', 562, 19, 400, [19, 701, 0]),
      board('rw', 'Rückwand', 600, 720, 8, [0, 0, -8]), board('le', 'Leiste', 562, 40, 60, [19, 600, 0], { materialId: 'fichte' }),
      board('ge', 'Mustergerät', 560, 700, 380, [700, 0, 0], { role: 'appliance', materialId: 'stahl' }),
      board('gl', 'Musterglasboden', 560, 6, 300, [19, 300, 0], { role: 'bought', materialId: 'glas' })
    ], joints: [
      { id: 'j1', type: 'screw', boardA: 'bo', boardB: 'sl', position: { x: 9, y: 9, z: 200 }, fasteners: [f('a', 'wood_screw', 4, 40, 3), f('b', 'dowel_pin', 8, 40, 2)] },
      { id: 'j2', type: 'screw', boardA: 'bo', boardB: 'sr', position: { x: 590, y: 9, z: 200 }, fasteners: [f('c', 'wood_screw', 4, 40, 3), f('d', 'wood_screw', 4, 40, 2, 'pan'), f('e', 'wood_screw', 4, 40, 2, 'countersunk', 'stainless')] },
      { id: 'j3', type: 'screw', boardA: 'de', boardB: 'sl', position: { x: 9, y: 710, z: 200 }, fasteners: [f('g', 'confirmat', 7, 50, 2, 'countersunk', 'steel', { positions: [50, 350] }), f('h', 'cam_lock', 15, 12, 2)] },
      { id: 'j4', type: 'screw', boardA: 'de', boardB: 'sr', position: { x: 590, y: 710, z: 200 }, fasteners: [f('i', 'pocket_screw', 4, 32, 2, 'pan'), f('j', 'biscuit', 4, 56, 1.5)] },
      { id: 'j5', type: 'screw', boardA: 'rw', boardB: 'bo', position: { x: 300, y: 9, z: 0 }, fasteners: [f('k', 'nail', 1.4, 25, 12), f('l', 'nail', 1.4, 25, 6, 'countersunk', 'brass')] },
      { id: 'j6', type: 'screw', boardA: 'le', boardB: 'sl', position: { x: 19, y: 620, z: 30 }, fasteners: [f('m', 'angle_bracket', 4, 16, 6, 'pan', 'steel', { fastenFrom: 'each', intoA: 2 }), f('n', 'flat_connector', 4, 16, 4), f('o', 'joist_hanger', 4, 40, 8, 'pan', 'aluminium')] }
    ] },
    { id: 'v', name: 'Variante', shortName: 'Var', visible: false, boards: [board('va', 'Seite', 19, 720, 400, [900, 0, 0]), board('vb', 'Boden', 562, 19, 400, [919, 0, 0])],
      joints: [{ id: 'jv', type: 'screw', boardA: 'vb', boardB: 'va', position: { x: 909, y: 9, z: 200 }, fasteners: [f('z', 'wood_screw', 5, 60, 9)] }] }
  ]
})
const sample = async () => validateProject(JSON.parse(await readFile(new URL('../../src/renderer/src/assets/sample-project.json', import.meta.url), 'utf8')))
/** The published example, where the folder is there (it is the one project git takes, and a checkout may leave it out) */
const example = async () => {
  try { return validateProject(JSON.parse(await readFile(new URL('../../projects/example-kitchen/example-kitchen.abrichten.json', import.meta.url), 'utf8'))) } catch { return null }
}

/**
 * The joints' fasteners as bought (the rows the cut list listed) against the order list's fastener lines, row by row:
 * every row has its line, the line says its kind, head, size and material, and orders the same count (a count that is
 * no whole number rounded up, with the exact need said); no line without a row. Gives the rows and the pieces.
 */
function sameFasteners(project, t, lang) {
  const rows = fastenerSummary(activeJoints(project).map((a) => a.joint))
  const lines = orderList(project, orderSettingsOf(project), lang).lines.filter((l) => l.group === 'fastener')
  const x = orderText(t, lang)
  const byKey = new Map(lines.map((l) => [l.key, l]))
  const mm = (v) => v.toLocaleString(lang, { maximumFractionDigits: 1, useGrouping: false })
  let pieces = 0
  for (const r of rows) {
    const key = `f:${r.type}:${r.diameter}:${r.length}:${r.headType ?? ''}:${r.material ?? ''}`
    const line = byKey.get(key)
    assert.ok(line, `${project.name}: no order line for ${key}`)
    byKey.delete(key)
    const cells = orderLineCells(line, x)
    for (const word of [t(`joints.f_${r.type}`), r.headType ? t(`montage.head_${r.headType}`) : '', `${mm(r.diameter)} × ${mm(r.length)}`, r.material ? t(`cutting.fmat_${r.material}`) : ''].filter(Boolean)) {
      assert.ok(String(cells.name).includes(word), `${project.name}: the line "${cells.name}" does not say "${word}"`)
    }
    assert.equal(cells.qty, Math.ceil(r.qty - 1e-9), `${project.name}: ${key}`)
    if (!Number.isInteger(r.qty)) assert.equal(line.exactQty, r.qty, `${project.name}: ${key} says its exact need`)
    pieces += r.qty
  }
  assert.deepEqual([...byKey.keys()], [], `${project.name}: order lines without a fastener of a joint`)
  return { rows: rows.length, pieces }
}

test('the order list holds every fastener of the joints, at the same count, row by row', async () => {
  for (const [t, lang] of [[de, 'de'], [en, 'en']]) {
    // 13 kinds as bought: the unticked variant's screws do not count, the two joints' 4 × 40 are one row of 6
    assert.deepEqual(sameFasteners(musterschrank(), t, lang), { rows: 13, pieces: 55.5 })
    assert.deepEqual(sameFasteners(await sample(), t, lang), { rows: 2, pieces: 24 })
    const kitchen = await example()
    if (kitchen) assert.ok(sameFasteners(kitchen, t, lang).rows > 0)
  }
  // a count that is no whole number: the order list orders the next whole one and says the need
  const lamello = orderList(musterschrank(), orderSettingsOf(musterschrank()), 'de').lines.find((l) => l.fastener?.type === 'biscuit')
  assert.deepEqual([lamello.qty, lamello.exactQty], [2, 1.5])
  assert.match(orderLineCells(lamello, orderText(de, 'de')).name, /^Lamello 4 × 56 \(aufgerundet von 1,5\)$/)
})

test('the cut list holds no fastener: not in its builder, its print or its CSV; the order list\'s documents hold them', () => {
  const p = musterschrank()
  const list = cutList(p, DEFAULT_CUT_LIST_VIEW, de, 'de')
  assert.equal('fastenerRows' in list, false)
  const release = releaseMarkOf(p, de, 'de')
  const ctx = { t: de, lang: 'de', release, csvDelimiter: ';' }
  const csv = cutListCsv(p, list, ctx)
  const print = cutListPrintHtml(p, list, ctx)
  for (const doc of [csv, print]) assert.doesNotMatch(doc, /Verbindungsmittel|Holzschraube|Confirmat|Lamello|Senkkopf|Edelstahl/)
  const order = orderList(p, orderSettingsOf(p), 'de')
  for (const doc of [orderListCsv(order, orderFieldsOf(order), ctx), orderListPrintHtml(p, order, orderFieldsOf(order), ctx)]) {
    assert.match(doc, /Verbindungsmittel/)
    assert.match(doc, /Holzschraube Senkkopf 4 × 40 Edelstahl/)
    assert.match(doc, /Lamello 4 × 56/)
  }
})

test('the parts not sawn stay in the cut list, so none is missing silently: as items of the builder, listed in print and CSV', () => {
  const p = musterschrank()
  const list = cutList(p, DEFAULT_CUT_LIST_VIEW, de, 'de')
  assert.deepEqual(list.rawRows.map((r) => r.name), ['Seite links', 'Seite rechts', 'Boden', 'Deckel', 'Rückwand', 'Leiste'])
  assert.deepEqual(list.itemRows.map((r) => [r.label, r.name, r.role]), [['Korpus 7', 'Mustergerät', 'appliance'], ['Korpus 8', 'Musterglasboden', 'bought']])
  const ctx = { t: de, lang: 'de', release: releaseMarkOf(p, de, 'de'), csvDelimiter: ';' }
  const csv = cutListCsv(p, list, ctx)
  assert.match(csv, /"Nicht gesägt: Einbaugeräte und Kaufteile";"Baugruppe";"Name";"B × H × T \(mm\)";"Bauteilart"\n"Korpus 7";"Korpus";"Mustergerät";"560 × 700 × 380";"Einbaugerät"\n"Korpus 8";"Korpus";"Musterglasboden";"560 × 6 × 300";"Kaufteil"/)
  const print = cutListPrintHtml(p, list, ctx)
  assert.match(print, /<h2>Nicht gesägt: Einbaugeräte und Kaufteile<\/h2>/)
  assert.match(print, /<td>Korpus 7<\/td><td>Mustergerät<\/td><td>Korpus<\/td><td>560 × 700 × 380<\/td><td>Einbaugerät<\/td>/)
  // the one line of the screen says how many there are, in both languages
  assert.equal(de('cutting.itemsCount', { count: 2 }), 'Nicht gesägt: 2 Einbaugeräte und Kaufteile')
  assert.equal(de('cutting.itemsCount', { count: 1 }), 'Nicht gesägt: 1 Einbaugerät oder Kaufteil')
  assert.equal(en('cutting.itemsCount', { count: 2 }), 'Not sawn: 2 appliances and bought parts')
  assert.equal(en('cutting.itemsCount', { count: 1 }), 'Not sawn: 1 appliance or bought part')
})

test('the fasteners are checked where they stand: the order list against the joints of the model', () => {
  const p = musterschrank()
  assert.deepEqual(CROSS_CHECKS.find((c) => c.id === 'fasteners'), { id: 'fasteners', a: 'joints', b: 'orderList' })
  assert.deepEqual(CROSS_CHECKS.filter((c) => c.a === 'cutList' || c.b === 'cutList').map((c) => c.id), ['parts', 'items', 'dxfParts', 'dxfOutline'], 'what the cut list still holds')
  const report = crossCheckOutputs(p, de, 'de')
  const check = report.checks.find((c) => c.id === 'fasteners')
  assert.deepEqual([check.a, check.b, check.compared, check.differences.length], ['joints', 'orderList', 13, 0])
  assert.ok(crossCheckLines(report, de).includes('Verbindungen des Modells und Bestellliste, Verbindungsmittel wie gekauft: gleich (13 geprüft)'))
  assert.ok(crossCheckLines(crossCheckOutputs(p, en, 'en'), en).includes('the model\'s joints and order list, the fasteners as bought: the same (13 checked)'))
  // an order list that lost the dowels, orders a screw too few and has a line of its own
  const drifted = crossCheckOutputs(p, de, 'de', undefined, { orderList: (project, settings, lang) => {
    const list = orderList(project, settings, lang)
    const lines = list.lines.filter((l) => l.fastener?.type !== 'dowel_pin').map((l) => (l.fastener?.type === 'confirmat' ? { ...l, qty: l.qty - 1 } : l))
    return { ...list, lines: [...lines, { ...list.lines.find((l) => l.group === 'fastener'), key: 'f:nail:9:99::steel' }] }
  } })
  assert.deepEqual(drifted.checks.find((c) => c.id === 'fasteners').differences, [
    { what: 'count', part: 'Confirmat 7 × 50', key: 'f:confirmat:7:50:countersunk:steel', expected: '2', found: '1' },
    { what: 'missing', part: 'Holzdübel 8 × 40', key: 'f:dowel_pin:8:40::', expected: '2' },
    { what: 'extra', part: 'f:nail:9:99::steel', key: 'f:nail:9:99::steel' }
  ])
  // the parts not sawn are still checked between the cut list and the order list
  const items = report.checks.find((c) => c.id === 'items')
  assert.deepEqual([items.a, items.b, items.compared, items.differences.length], ['cutList', 'orderList', 2, 0])
})

test('the window: the cut list\'s panel draws the sawn parts and one folded line of what is not sawn, no fasteners', async () => {
  const panel = await read('components/panels/CuttingList.tsx')
  assert.doesNotMatch(panel, /fastenerRows|fastener-row|cutting\.fasteners|joints\.fastener/)
  assert.match(panel, /const \[itemsOpen, setItemsOpen\] = useState\(false\)/, 'folded until the person opens it')
  assert.match(panel, /<FoldButton open=\{itemsOpen\} onToggle=\{\(\) => setItemsOpen\(!itemsOpen\)\} testId="cut-items-toggle">\{ot\('cutting\.itemsCount', \{ count: itemRows\.length \}\)\}<\/FoldButton>/)
  assert.match(panel, /\{itemsOpen && \(/)
  // the line stands under the list's own scroll box, so it is in view however long the list is
  const table = panel.indexOf('data-testid="cut-table"')
  const scrollEnd = table + panel.slice(table).search(/<\/div>\s*\{\/\* What is not sawn/)
  assert.ok(table > 0 && scrollEnd > table, 'the fold comes after the list\'s scroll box, not inside it')
  assert.match(panel, /<section className="shrink-0 border-t border-chrome-border[^"]*" data-testid="cut-items"/)
  // one list in the table: the panel holds no second heading of a list
  assert.doesNotMatch(panel, /SECTION_LABEL_CLASS/)
})

test('the workshop binder\'s cut list section holds no fastener either: they stand in its order list section', () => {
  const p = musterschrank()
  const w = workshopOf(p)
  const release = releaseMarkOf(p, de, 'de')
  const binder = (sections) => binderHtml(p, binderOptions(p, { sections, date: dayDate('2026-01-02'), sheet: w.sheet, bars: w.bars, rows: DEFAULT_ROWS, planSections: [], revision: '' }, de, 'de'), { t: de, lang: 'de', release })
  assert.doesNotMatch(binder(['cutList']), /Verbindungsmittel|Holzschraube|Confirmat|Lamello|Senkkopf|Edelstahl/)
  assert.match(binder(['orderList']), /<td>Holzschraube Senkkopf 4 × 40 Edelstahl[^<]*<\/td><td class="r">2<\/td>/)
})
