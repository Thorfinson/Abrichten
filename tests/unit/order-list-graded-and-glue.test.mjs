// Three points reported from use of the order list, on an invented "Musterregal":
//  1. A graded solid wood (Project.materialGrades, decision 0154) did not show its grade on its line, so a graded batten
//     was ordered like any spruce. Now every line of the material names the class and the source of the grading, in the
//     window's cells, the print and the CSV; a grade on a panel (kept, not applied) is not named.
//  2. The foot note said "not in the list: edge banding, glue, finishes, drilling" also when glue and oil stood in the
//     consumables above it. Now it names only what really is not in the list.
//  3. Glue was estimated over every glued joint, also between stone, tile or metal parts, which take no wood glue. Now
//     wood glue is estimated only where both parts are wood-based; the others are counted as bonded otherwise, and the
//     foot note names their adhesive as not estimated.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { app, translator } from '../../scripts/lib/app.mjs'

const order = await app('renderer/src/utils/orderList.ts')
const { orderText, orderListCsv, orderListPrintHtml } = await app('renderer/src/utils/orderListDocument.ts')
const { consumables, gluedOtherwise } = await app('renderer/src/utils/consumables.ts')
const { releaseMarkOf } = await app('renderer/src/utils/releaseText.ts')
const t = await translator('de')
const en = await translator('en')

const part = (id, w, h, d, x, y, z, extra = {}) => ({ id, name: id, width: w, height: h, depth: d, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 },
  materialId: 'multiplex-birke', color: '#eeddcc', ...extra })
const glued = (id, a, b) => ({ id, type: 'glued', boardA: a, boardB: b, position: { x: 0, y: 0, z: 0 }, fasteners: [] })
const project = (boards, joints = [], extra = {}) => ({
  id: 'p', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  assemblies: [{ id: 'a', name: 'Musterregal', visible: true, joints, boards }], ...extra
})
const settings = order.DEFAULT_ORDER_SETTINGS
const line = (list, key) => list.lines.find((l) => l.key === key)
const docs = (p, list, lang = 'de', tr = t) => {
  const ctx = { t: tr, lang, release: releaseMarkOf(p, tr, lang), csvDelimiter: ';' }
  const fields = { sheetW: '2800', sheetH: '2070', kerf: '3', bar: '4000' }
  return { csv: orderListCsv(list, fields, ctx), html: orderListPrintHtml(p, list, fields, ctx) }
}

test('a graded solid wood names its class and source on its line: cells, print and CSV', () => {
  const boards = [part('Leiste 1', 1500, 45, 45, 0, 0, 0, { materialId: 'fichte' }), part('Brett', 800, 18, 300, 0, 100, 0, { materialId: 'fichte' }), part('Boden', 800, 18, 300, 0, 200, 0)]
  const grades = { fichte: { strengthClass: 'C24', source: 'visuell sortiert, Händler' }, 'multiplex-birke': { strengthClass: 'C16' } }
  const p = project(boards, [], { materialGrades: grades })
  const list = order.orderList(p, settings, 'de')
  const bars = line(list, 'bar:fichte:45:45'), solidSheet = line(list, 'sheet:fichte:18'), ply = line(list, 'sheet:multiplex-birke:18')
  assert.deepEqual(bars.grade, grades.fichte)
  assert.deepEqual(solidSheet.grade, grades.fichte, 'the spruce board cut from a sheet is graded timber too')
  assert.equal(ply.grade, undefined, 'a grade on a panel is kept but not applied: not named')
  const x = orderText(t, 'de')
  assert.equal(order.orderLineCells(bars, x).name, 'Fichte, Sortierklasse: C24 (visuell sortiert, Händler)')
  assert.equal(order.orderLineCells(ply, x).name, 'Multiplex Birke')
  const { csv, html } = docs(p, list)
  assert.match(csv, /"Fichte, Sortierklasse: C24 \(visuell sortiert, Händler\)";1;"Stange 4000 × 45 × 45 mm"/)
  assert.match(html, /<td>Fichte, Sortierklasse: C24 \(visuell sortiert, Händler\)<\/td><td class="r">1<\/td><td>Stange 4000 × 45 × 45 mm<\/td>/)
  // ungraded stock says that its class is not known; without a grade the line is as before
  const unknown = order.orderList(project(boards, [], { materialGrades: { fichte: { strengthClass: 'unknown' } } }), settings, 'de')
  assert.equal(order.orderLineCells(line(unknown, 'bar:fichte:45:45'), x).name, 'Fichte, Sortierklasse: Festigkeitsklasse unbekannt')
  assert.equal(order.orderLineCells(line(order.orderList(project(boards), settings, 'de'), 'bar:fichte:45:45'), x).name, 'Fichte')
  assert.match(order.orderLineCells(bars, orderText(en, 'en')).name, /grade: C24/)
})

test('the foot note names only what really is not in the list', () => {
  const shelf = part('Boden', 564, 18, 300, 18, 300, 0), rail = part('Leiste', 564, 20, 20, 18, 280, 0), top = part('Deckel', 600, 18, 300, 0, 720, 0)
  const note = (p) => { const list = order.orderList(p, settings, 'de'); return { list, text: order.orderNotes(list, orderText(t, 'de')).find((n) => n.startsWith('Nicht in der Liste')) } }
  // nothing glued, nothing finished: neither is in the list
  const plain = note(project([shelf, rail, top]))
  assert.deepEqual(plain.list.notListed.map((n) => n.what), ['edgeBanding', 'glue', 'finish', 'drilling'])
  assert.equal(plain.text, 'Nicht in der Liste: Kantenband, Leim, Oberflächenmittel, Bohrbilder.')
  // glue estimated, no finish
  const withGlue = note(project([shelf, rail, top], [glued('j', 'Boden', 'Leiste')]))
  assert.ok(withGlue.list.lines.some((l) => l.consumable?.kind === 'glue'))
  assert.equal(withGlue.text, 'Nicht in der Liste: Kantenband, Oberflächenmittel, Bohrbilder.')
  // glue and oil both stand in the consumables: neither is named as missing
  const both = note(project([shelf, rail, { ...top, finish: { kind: 'oiled' } }], [glued('j', 'Boden', 'Leiste')]))
  assert.deepEqual(both.list.lines.filter((l) => l.group === 'consumable').map((l) => l.consumable.kind).sort(), ['finish', 'glue'])
  assert.equal(both.text, 'Nicht in der Liste: Kantenband, Bohrbilder.')
  const { csv, html } = docs(project([shelf, rail, { ...top, finish: { kind: 'oiled' } }], [glued('j', 'Boden', 'Leiste')]), both.list)
  assert.ok(csv.includes('"Nicht in der Liste: Kantenband, Bohrbilder."'))
  assert.ok(html.includes('<p>Nicht in der Liste: Kantenband, Bohrbilder.</p>'))
  assert.ok(!/Nicht in der Liste:[^<"]*Leim/.test(csv + html))
})

test('wood glue only where both parts are wood-based; what is bonded otherwise is named as not estimated', () => {
  const shelf = part('Boden', 564, 18, 300, 18, 300, 0), rail = part('Leiste', 564, 20, 20, 18, 280, 0)
  const frame = part('Rahmen', 600, 40, 40, 0, 700, 0, { materialId: 'stahl' }), tile = part('Fliese', 600, 10, 300, 0, 740, 0, { materialId: 'granit' })
  const strange = part('Unbekannt', 564, 18, 300, 18, 500, 0, { materialId: 'gibt-es-nicht' }), post = part('Pfosten', 40, 200, 40, 18, 518, 0)
  const customMaterials = [{ id: 'stahl', name: 'Stahl', nameEn: 'Steel', category: 'metal', density: 7850, eModul: 210000, bendingStrength: 235, defaultThickness: [3], color: '#888888', grain: false }]
  const p = project([shelf, rail, frame, tile, strange, post], [glued('holz', 'Boden', 'Leiste'), glued('fliese', 'Rahmen', 'Fliese'), glued('halb', 'Leiste', 'Rahmen'), glued('fremd', 'Unbekannt', 'Pfosten')], { customMaterials })
  const glue = consumables(p).find((c) => c.kind === 'glue')
  // only the shelf on its rail: 564 × 20 mm = 0.01128 m²
  assert.deepEqual([glue.count, glue.basis], [1, 0.0113])
  assert.equal(gluedOtherwise(p), 3, 'metal on tile, wood on metal, and a material that is not known')
  const list = order.orderList(p, settings, 'de')
  assert.deepEqual(list.notListed.at(-1), { what: 'otherAdhesive', count: 3 })
  const text = order.orderNotes(list, orderText(t, 'de')).find((n) => n.startsWith('Nicht in der Liste'))
  assert.equal(text, 'Nicht in der Liste: Kantenband, Oberflächenmittel, Bohrbilder, der Kleber für 3 geklebte Verbindungen, deren Teile nicht beide aus Holz sind (Stein, Fliese, Glas, Metall: kein Holzleim, nicht geschätzt).')
  // only parts that take no wood glue: no glue line at all, and glue is not in the list
  const stone = project([frame, tile], [glued('fliese', 'Rahmen', 'Fliese')], { customMaterials })
  assert.equal(consumables(stone).some((c) => c.kind === 'glue'), false)
  assert.deepEqual(order.orderList(stone, settings, 'de').notListed.map((n) => n.what), ['edgeBanding', 'glue', 'finish', 'drilling', 'otherAdhesive'])
  // all wood: nothing bonded otherwise
  assert.equal(gluedOtherwise(project([shelf, rail], [glued('holz', 'Boden', 'Leiste')])), 0)
})
