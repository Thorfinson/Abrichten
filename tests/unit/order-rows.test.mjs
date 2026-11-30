// A line of the order list on the screen is one line (decision 0331, utils/orderRows): the item's short name — without
// its remarks in brackets, cut at a word — with the size it is ordered in; the unit alone; a price that is not there
// said once, in the unit price, the total then empty; and what an open line waits for as items of one marker. The
// print and the CSV keep their cells: the whole description, the unit with its size, "Kein Preis" in both price
// columns. Invented data: a shelf "Musterregal" with a door, a handle whose price is open and two hinges.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { app, translator } from '../../scripts/lib/app.mjs'

const { orderList, orderLineCells, DEFAULT_ORDER_SETTINGS } = await app('renderer/src/utils/orderList.ts')
const { orderText, orderListCsv, orderListPrintHtml, orderFieldsOf } = await app('renderer/src/utils/orderListDocument.ts')
const { orderRowView, orderOpenItems, orderLineHasEntries, unitSize, unitWord, ORDER_NAME_MAX } = await app('renderer/src/utils/orderRows.ts')
const { chipLines } = await app('renderer/src/utils/stateChipItems.ts')
const { releaseMarkOf } = await app('renderer/src/utils/releaseText.ts')
const de = await translator('de'), en = await translator('en')

const LONG = 'Musterauszug 500 mit Dämpfung, Paar mit Kupplung (Artikel und Preis offen, Maße vorläufig) für den Musterschrank'
const board = (id, name, extra = {}) => ({ id, name, width: 600, height: 700, depth: 18, position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', color: '#d2b48c', ...extra })
const project = {
  id: 'mr', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '', updatedAt: '',
  materialPrices: { spanplatte: 10 },
  customHardware: [
    { id: 'griff', name: 'Griff Muster (Farbe offen)', nameEn: 'Sample handle (colour open)', category: 'handle', unitPrice: 0 },
    { id: 'band', name: 'Topfband Muster', nameEn: 'Sample hinge', category: 'hinge', unitPrice: 4.5 },
    { id: 'auszug', name: LONG, nameEn: LONG, category: 'slides', unitPrice: 0 }
  ],
  assemblies: [{ id: 'r', name: 'Regal', visible: true, joints: [], boards: [
    board('tur', 'Mustertür', { hardware: [{ hardwareId: 'griff', quantity: 1 }, { hardwareId: 'band', quantity: 2 }, { hardwareId: 'auszug', quantity: 1 }] })
  ] }]
}
const x = orderText(de, 'de')
const list = orderList(project, DEFAULT_ORDER_SETTINGS, 'de')
const line = (name) => list.lines.find((l) => l.name.startsWith(name))
const view = (l) => orderRowView(l, x, de, 'de', de('order.noPrice'))

test('the name: short, without its remarks in brackets, cut at a word — the whole description stays one step away', () => {
  const handle = view(line('Griff Muster'))
  assert.equal(handle.name, 'Griff Muster')
  assert.equal(handle.full, orderLineCells(line('Griff Muster'), x).name, 'what unfolds is the print\'s name cell')
  assert.match(handle.full, /Griff Muster \(Farbe offen\)/)
  const runner = view(line('Musterauszug'))
  assert.ok(runner.name.length <= ORDER_NAME_MAX + 1, `one line: ${runner.name.length} characters`)
  assert.equal(runner.name, 'Musterauszug 500 mit Dämpfung, Paar mit Kupplung für den…')
  assert.ok(!runner.name.includes('('), 'no remark in brackets')
  assert.ok(runner.full.includes('(Artikel und Preis offen, Maße vorläufig)'))
})

test('the unit holds the unit only; a sheet\'s size belongs to its name', () => {
  const sheet = list.lines.find((l) => l.group === 'sheet')
  const v = view(sheet)
  assert.equal(v.unit, 'Platte')
  assert.match(v.name, / · 2800 × 2070 × 18 mm$/)
  assert.equal(v.fullUnit, 'Platte 2800 × 2070 × 18 mm', 'the print\'s unit keeps its size')
  assert.equal(orderLineCells(sheet, x).unit, 'Platte 2800 × 2070 × 18 mm')
  // every kind of unit
  assert.equal(unitSize({ kind: 'bar', lengthMm: 4000, widthMm: 45, thicknessMm: 45 }, 'de'), '4000 × 45 × 45 mm')
  assert.equal(unitSize({ kind: 'cut', lengthMm: 1200, widthMm: 600, thicknessMm: 6.5 }, 'de'), '1200 × 600 × 6,5 mm')
  assert.equal(unitSize({ kind: 'cut', lengthMm: 1200, widthMm: 600, thicknessMm: 6.5 }, 'en'), '1200 × 600 × 6.5 mm')
  assert.equal(unitSize({ kind: 'area', thicknessMm: 4 }, 'de'), '4 mm')
  assert.equal(unitSize({ kind: 'piece' }, 'de'), '')
  assert.deepEqual(['piece', 'sheet', 'bar', 'area', 'cut'].map((kind) => unitWord({ kind }, de)), ['Stück', 'Platte', 'Stange', 'm²', 'Teil'])
  assert.deepEqual(['piece', 'sheet', 'bar', 'area', 'cut'].map((kind) => unitWord({ kind }, en)), ['piece', 'sheet', 'bar', 'm²', 'part'])
  assert.equal(unitWord({ kind: 'amount', unit: 'kg' }, de), 'kg')
  // a quantity in the reader's numbers on the screen; the print's cell keeps the number
  const cork = { ...sheet, qty: 1.24, unit: { kind: 'area', thicknessMm: 3 } }
  assert.equal(view(cork).qty, '1,24')
  assert.equal(orderRowView(cork, orderText(en, 'en'), en, 'en', 'No price').qty, '1.24')
  assert.equal(orderLineCells(cork, x).qty, 1.24)
  assert.equal(v.qty, '1')
})

test('no price is said once: in the unit price, and the total is empty', () => {
  const handle = view(line('Griff Muster'))
  assert.equal(handle.unitPrice, 'Kein Preis')
  assert.equal(handle.total, '')
  assert.equal(handle.priced, false)
  assert.equal(orderRowView(line('Griff Muster'), orderText(en, 'en'), en, 'en', en('order.noPrice')).unitPrice, 'No price')
  const hinge = view(line('Topfband'))
  assert.equal(hinge.priced, true)
  assert.match(hinge.unitPrice, /4,50/)
  assert.match(hinge.total, /9,00/)
  // a line from stock on hand says that, once
  const stock = orderRowView({ ...line('Topfband'), group: 'stock', unitPrice: undefined, total: undefined }, x, de, 'de', 'Kein Preis')
  assert.equal(stock.unitPrice, 'aus Lager')
  assert.equal(stock.total, '')
})

test('what an open line waits for: the reasons the list knows of, then the entries on its parts, each once', () => {
  const notes = { notes: new Map([['tur', { checks: [{ entry: 'E2', text: 'E2 Tür mindestens 18 mm', result: 'notMet', resultText: 'nicht erfüllt (16 mm)' }], notOk: [{ kind: 'unchecked', text: 'ungeprüft: E1', ids: ['E1'] }] }]]) }
  const open = { state: { state: 'open', why: ['survey', 'entries'], entries: ['x'] }, partIds: ['tur', 'tur'] }
  const lines = chipLines(orderOpenItems(open, notes, de), (id) => ({ E1: 'Tür aus Multiplex' })[id])
  assert.deepEqual(lines.map((l) => [l.label, l.note, l.state]), [
    ['nach dem Aufmaß', '', 'warning'], ['E2', 'nicht erfüllt (16 mm)', 'critical'], ['E1 Tür aus Multiplex', 'ungeprüft', 'unknown']
  ])
  assert.equal(orderLineHasEntries(open), true)
  assert.equal(orderLineHasEntries({ state: { state: 'open', why: ['survey'] } }), false)
  assert.equal(orderLineHasEntries({ state: { state: 'ready', why: [] } }), false)
  assert.deepEqual(orderOpenItems({ state: { state: 'ready', why: [] }, partIds: ['tur'] }, notes, de), [], 'a ready line waits for nothing')
})

test('the print and the CSV are what they were: the whole description, the unit with its size, no price in both columns', () => {
  const ctx = { t: de, lang: 'de', release: releaseMarkOf(project, de, 'de'), csvDelimiter: ';' }
  const csv = orderListCsv(list, orderFieldsOf(list), ctx)
  assert.match(csv, /"Griff Muster \(Farbe offen\)";1;"Stück";"Kein Preis";"Kein Preis"/)
  assert.match(csv, /"Platte 2800 × 2070 × 18 mm"/)
  assert.ok(csv.includes(LONG))
  const html = orderListPrintHtml(project, list, orderFieldsOf(list), ctx)
  assert.match(html, /<td>Griff Muster \(Farbe offen\)<\/td><td class="r">1<\/td><td>Stück<\/td><td class="r">Kein Preis<\/td><td class="r">Kein Preis<\/td>/)
  assert.match(html, /<td>Platte 2800 × 2070 × 18 mm<\/td>/)
})
