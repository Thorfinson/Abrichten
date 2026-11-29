// Whether a line of the order list is ready to order, and one-off material (decision 0204). Before, the list said as
// a whole that it is a draft, and the parts after a site survey stood apart; no line said whether it can be ordered
// as it stands, and a material that cannot be bought again looked like any other. Known answers on an invented
// "Musterregal":
//  - a plain line is ready; a consumable is an estimate, never ready;
//  - open, with what it waits for: a part after a site survey, a part that fits on no sheet, an item not known, stock
//    on hand that is short;
//  - the design module (handed over as utils/partNotes, never read by the list): an entry not OK yet on a part opens
//    every line that part is in — its sheet, the hardware it carries, the screws of its joint — in the entry's words;
//    a requirement that is met opens nothing; an entries file that cannot be read makes the lines unknown, not ready;
//  - a one-off form marks the order line, the sheets of the layout and the bar group; loading keeps only `true`.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { app, translator } from '../../scripts/lib/app.mjs'
import { srcPath } from './src-paths.mjs'

const order = await app('renderer/src/utils/orderList.ts')
const { orderText, orderListCsv, orderListPrintHtml } = await app('renderer/src/utils/orderListDocument.ts')
const { nestBoards } = await app('renderer/src/utils/nesting.ts')
const { planBars, DEFAULT_BAR_SETTINGS } = await app('renderer/src/utils/barCutting.ts')
const { barRawText } = await app('renderer/src/utils/cutListDocument.ts')
const { nestingSheetSvg } = await app('renderer/src/utils/nestingDocument.ts')
const { cleanStockForm } = await app('renderer/src/utils/stockForms.ts')
const { releaseMarkOf } = await app('renderer/src/utils/releaseText.ts')
const t = await translator('de')

const board = (id, w, h, d, extra = {}) => ({ id, name: id, width: w, height: h, depth: d, position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 },
  materialId: 'multiplex-birke', color: '#eeddcc', ...extra })
const griff = { id: 'griff', name: 'Mustergriff', nameEn: 'Sample handle', category: 'handle', unitPrice: 4, articleNo: 'G-1' }
const project = (boards, extra = {}) => ({
  id: 'p', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  customHardware: [griff], assemblies: [{ id: 'a', name: 'Musterregal', visible: true, joints: [], boards }], ...extra
})
const settings = order.DEFAULT_ORDER_SETTINGS
const line = (list, key) => list.lines.find((l) => l.key === key)
const states = (list) => Object.fromEntries(list.lines.map((l) => [l.key, l.state.state]))

test('a plain line is ready to order; a consumable is an estimate', () => {
  const boards = [board('Boden', 800, 18, 300, { finish: { kind: 'oiled' } }), board('Seite', 18, 700, 300)]
  const list = order.orderList(project(boards), settings, 'de')
  assert.equal(line(list, 'sheet:multiplex-birke:18').state.state, 'ready')
  const oil = list.lines.find((l) => l.group === 'consumable')
  assert.ok(oil, 'the oiled shelf gives a consumable line')
  assert.deepEqual(oil.state, { state: 'estimate', why: [] })
  assert.ok(list.notes.includes('state'), 'the list says what ready means')
  const x = orderText(t, 'de')
  assert.equal(order.orderLineCells(line(list, 'sheet:multiplex-birke:18'), x).state, 'bestellreif')
  assert.equal(order.orderLineCells(oil, x).state, 'Schätzung')
})

test('open, with what the line waits for: a site survey, a part in no count, an item not known, stock that is short', () => {
  const boards = [
    board('Passleiste', 600, 18, 80, { origin: 'survey' }), board('Riese', 3000, 18, 2500),
    board('Tür', 400, 18, 600, { hardware: [{ hardwareId: 'weg', quantity: 2 }] }),
    board('Rest 1', 1200, 12, 600, { origin: 'stock' })
  ]
  const list = order.orderList(project(boards, { stockOnHand: [] }), settings, 'de')
  const p = project(boards, { stockOnHand: [{ kind: 'sheet', materialId: 'multiplex-birke', thicknessMm: 12, qty: 1 }] })
  p.assemblies[0].boards.push(board('Rest 2', 2700, 12, 2000, { origin: 'stock' }))
  const short = order.orderList(p, settings, 'de')
  assert.deepEqual(line(list, 'survey:multiplex-birke:600x80x18').state, { state: 'open', why: ['survey'] })
  assert.deepEqual(line(list, 'sheet:multiplex-birke:18').state, { state: 'open', why: ['notCounted'] }, 'the giant fits on no sheet')
  assert.deepEqual(line(list, 'hw:weg').state, { state: 'open', why: ['missing'] })
  assert.deepEqual(line(short, 'stock:sheet:multiplex-birke:12').state, { state: 'open', why: ['stockShort'] })
  const x = orderText(t, 'de')
  assert.equal(order.orderLineCells(line(list, 'survey:multiplex-birke:600x80x18'), x).state, 'offen: nach dem Aufmaß')
  assert.equal(order.orderLineCells(line(list, 'sheet:multiplex-birke:18'), x).state, 'offen: Teile nicht gezählt')
})

test('an entry of the design module that is not OK yet opens every line its part is in, in the entry\'s words', () => {
  const boards = [board('Boden', 800, 18, 300, { hardware: [{ hardwareId: 'griff', quantity: 1 }] }), board('Seite', 18, 700, 300), board('Leiste', 1500, 45, 45, { materialId: 'fichte' })]
  const p = project(boards)
  p.assemblies[0].joints = [{ id: 'j', type: 'screw', boardA: 'Boden', boardB: 'Seite', position: { x: 0, y: 0, z: 0 },
    fasteners: [{ id: 'f', type: 'wood_screw', diameter: 4, length: 40, quantity: 4, headType: 'countersunk', material: 'steel' }] }]
  const open = { notes: new Map([['Boden', { checks: [], notOk: [{ kind: 'unchecked', text: 'ungeprüft: E3' }] }]]) }
  const list = order.orderList(p, settings, 'de', open)
  assert.deepEqual(states(list), { 'art:G-1': 'open', 'sheet:multiplex-birke:18': 'open', 'bar:fichte:45:45': 'ready', 'f:wood_screw:4:40:countersunk:steel': 'open' })
  assert.deepEqual(line(list, 'art:G-1').state, { state: 'open', why: ['entries'], entries: ['ungeprüft: E3'] })
  assert.equal(order.orderLineCells(line(list, 'art:G-1'), orderText(t, 'de')).state, 'offen: ungeprüft: E3')
  // a requirement on the part that is met opens nothing; one that is not met does
  const met = { notes: new Map([['Boden', { checks: [{ entry: 'E2', text: 'E2 Boden mindestens 18 mm', result: 'met', resultText: 'erfüllt (18 mm)' }], notOk: [] }]]) }
  assert.equal(line(order.orderList(p, settings, 'de', met), 'sheet:multiplex-birke:18').state.state, 'ready')
  const notMet = { notes: new Map([['Boden', { checks: [{ entry: 'E2', text: 'E2 Boden mindestens 19 mm', result: 'notMet', resultText: 'nicht erfüllt (18 mm)' }], notOk: [] }]]) }
  assert.deepEqual(line(order.orderList(p, settings, 'de', notMet), 'sheet:multiplex-birke:18').state.entries, ['E2 Boden mindestens 19 mm: nicht erfüllt (18 mm)'])
  // the entries file cannot be read: the list cannot tell, and does not say ready
  const unreadable = order.orderList(p, settings, 'de', { notes: new Map(), problem: 'Einträge nicht lesbar' })
  assert.deepEqual(line(unreadable, 'sheet:multiplex-birke:18').state, { state: 'unknown', why: [], problem: 'Einträge nicht lesbar' })
  assert.equal(order.orderLineCells(line(unreadable, 'sheet:multiplex-birke:18'), orderText(t, 'de')).state, 'unbekannt: Einträge nicht lesbar')
})

test('the state is a cell of its own in the print and the CSV, with the note that says what ready means', () => {
  const p = project([board('Passleiste', 600, 18, 80, { origin: 'survey' }), board('Boden', 800, 18, 300)])
  const list = order.orderList(p, settings, 'de')
  const ctx = { t, lang: 'de', release: releaseMarkOf(p, t, 'de'), csvDelimiter: ';' }
  const fields = { sheetW: '2800', sheetH: '2070', kerf: '3', bar: '4000' }
  const csv = orderListCsv(list, fields, ctx).split('\n')
  assert.match(csv[0], /;"Stand"$/)
  assert.ok(csv.some((r) => /;"offen: nach dem Aufmaß"$/.test(r)), csv.join('\n'))
  assert.ok(csv.some((r) => /;"bestellreif"$/.test(r)))
  const html = orderListPrintHtml(p, list, fields, ctx)
  assert.match(html, /<th>Stand<\/th>/)
  assert.match(html, /<td class="o">offen: nach dem Aufmaß<\/td>/)
  assert.match(html, /<td>bestellreif<\/td>/)
  assert.match(html, /„bestellreif“ heißt/)
})

test('a one-off form marks its order line, its sheets and its bars; loading keeps only true', () => {
  const boards = [board('Boden', 800, 18, 300), board('Leiste', 1500, 45, 45, { materialId: 'fichte' }), board('Platte', 1200, 30, 600, { materialId: 'granit' })]
  const stock = { 'multiplex-birke': [{ kind: 'sheet', oneOff: true }], fichte: [{ kind: 'bar', oneOff: true }], granit: [{ kind: 'supplierCut', oneOff: true }] }
  const p = project(boards, { materialStock: stock })
  const list = order.orderList(p, settings, 'de')
  assert.deepEqual(list.lines.filter((l) => l.oneOff).map((l) => l.group).sort(), ['bar', 'sheet', 'supplier'])
  assert.ok(list.notes.includes('oneOff'))
  assert.match(order.orderLineCells(line(list, 'sheet:multiplex-birke:18'), orderText(t, 'de')).name, /Einzelstück: nicht nachkaufbar/)
  assert.equal(order.orderList(project(boards), settings, 'de').lines.some((l) => l.oneOff), false)
  // where it is cut: every sheet of the layout and the bar group say so
  const nest = nestBoards(boards, 2800, 2070, 3, false, undefined, { stock })
  const g = nest.groups.find((x) => x.materialId === 'multiplex-birke')
  assert.equal(g.oneOff, true)
  assert.match(nestingSheetSvg(g, 0, new Map(), t, releaseMarkOf(p, t, 'de')), /Einzelstück: Es gibt keine zweite Platte/)
  const bars = planBars([{ name: 'Leiste', materialId: 'fichte', length: 1500, width: 45, thickness: 45 }], DEFAULT_BAR_SETTINGS, undefined, stock)
  assert.equal(bars[0].oneOff, true)
  assert.match(barRawText(bars[0], t), /Einzelstück: es gibt keinen zweiten Stab/)
  assert.deepEqual(cleanStockForm({ kind: 'sheet', oneOff: true }), [{ kind: 'sheet', oneOff: true }])
  assert.deepEqual(cleanStockForm({ kind: 'sheet', oneOff: 'ja' }), [{ kind: 'sheet' }])
  assert.deepEqual(cleanStockForm({ kind: 'bar', oneOff: false }), [{ kind: 'bar' }])
})

test('guard: the order list reads the design module only as part notes', async () => {
  for (const file of ['utils/orderList.ts', 'utils/orderListDocument.ts']) {
    const text = await readFile(srcPath(`../../src/renderer/src/${file}`, import.meta.url), 'utf8')
    assert.ok(!/from '[^']*design\//.test(text), `${file} imports the design module`)
  }
})
