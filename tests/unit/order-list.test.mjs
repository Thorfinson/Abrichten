// The order list (spec 04, backlog "Order list"). Before, hardware reached the cost list as count × price only, and
// nothing listed what to buy by article number, with the couplings and rods bought with a runner, next to the sheets
// and bars the cut list and the sheet layout plan. Now utils/orderList groups hardware by article number with its
// accessories (per piece of the item, a share rounded up), and lists the sheets of the layout, the bars of the bar
// plan, the fasteners and the parts bought ready, each with unit, quantity and price where the app has one, "no
// price" otherwise. Invented "Musterregal", invented runner and prices.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { readFile } from 'node:fs/promises'
import { srcPath } from './src-paths.mjs'

registerHooks({
  resolve(spec, ctx, next) {
    try { return next(spec, ctx) } catch (e) {
      if (spec.startsWith('.') && !/\.\w+$/.test(spec)) return next(spec + '.ts', ctx)
      throw e
    }
  }
})
const order = await import('../../src/renderer/src/utils/orderList.ts')

const board = (id, w, h, d, extra = {}) => ({ id, name: id, width: w, height: h, depth: d, position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 },
  materialId: 'multiplex-birke', color: '#eeddcc', ...extra })
const runner = { id: 'ms', name: 'Musterschiene', nameEn: 'Sample runner', category: 'slides', unitPrice: 20, manufacturer: 'Muster', articleNo: 'MS-450',
  accessories: [{ name: 'Kupplung', articleNo: 'K-2', quantity: 2, unitPrice: 0.8 }, { name: 'Gleichlaufstange', quantity: 0.5 }] }
const drawer = (n) => board(`Kastenboden ${n}`, 500, 16, 450, { hardware: [{ hardwareId: 'ms', quantity: 1 }] })
const project = (drawers = 2, extra = {}) => ({
  id: 'p', name: 'Musterregal', displayUnit: 'mm', language: 'de', customHardware: [runner], materialPrices: {},
  assemblies: [{ id: 'a', name: 'Musterregal', visible: true, joints: [], boards: Array.from({ length: drawers }, (_, i) => drawer(i + 1)) }],
  ...extra
})
const settings = order.DEFAULT_ORDER_SETTINGS
const hardware = (list) => list.lines.filter((l) => l.group === 'hardware')

test('one order line with accessories: the runner by its article number, its couplings and rods', () => {
  const list = order.orderList(project(2), settings, 'de')
  assert.deepEqual(hardware(list).map((l) => ({ art: l.articleNo, name: l.name, qty: l.qty, price: l.unitPrice, total: l.total, for: l.forItems })), [
    { art: 'MS-450', name: 'Musterschiene', qty: 2, price: 20, total: 40, for: undefined },
    { art: undefined, name: 'Gleichlaufstange', qty: 1, price: undefined, total: undefined, for: ['Musterschiene'] },
    { art: 'K-2', name: 'Kupplung', qty: 4, price: 0.8, total: 3.2, for: ['Musterschiene'] }
  ])
  assert.ok(list.notes.includes('noPrice'), 'the rod has no price: the total is too low, and said so')
  assert.equal(list.notes.includes('rounded'), false)
})

test('a share per piece is rounded up to whole pieces, and the list says so', () => {
  const list = order.orderList(project(3), settings, 'de')
  const rod = hardware(list).find((l) => l.name === 'Gleichlaufstange')
  assert.deepEqual({ qty: rod.qty, exact: rod.exactQty }, { qty: 2, exact: 1.5 })
  assert.ok(list.notes.includes('rounded'))
})

test('two items with the same article number are one line; an unknown item has no price', () => {
  const twin = { ...runner, id: 'ms-2', name: 'Musterschiene (zweite)', accessories: [] }
  const p = project(1, { customHardware: [runner, twin] })
  p.assemblies[0].boards.push(board('Kasten 2', 500, 16, 450, { hardware: [{ hardwareId: 'ms-2', quantity: 3 }, { hardwareId: 'weg', quantity: 2 }] }))
  const list = order.orderList(p, settings, 'de')
  const ms = hardware(list).find((l) => l.articleNo === 'MS-450')
  assert.deepEqual({ qty: ms.qty, total: ms.total, also: ms.alsoNames }, { qty: 4, total: 80, also: ['Musterschiene (zweite)'] })
  const gone = hardware(list).find((l) => l.key === 'hw:weg')
  assert.deepEqual({ qty: gone.qty, missing: gone.missing, total: gone.total }, { qty: 2, missing: true, total: undefined })
  assert.ok(list.notes.includes('missing'))
})

test('sheets from the sheet layout and bars from the bar plan; a sheet priced from the price per m²', () => {
  const p = project(2, { materialPrices: { 'multiplex-birke': 50 } })
  p.assemblies[0].boards.push(board('Leiste', 1200, 45, 45, { materialId: 'fichte' }), board('Leiste 2', 1200, 45, 45, { materialId: 'fichte' }))
  p.assemblies.push({ id: 'off', name: 'Variante', visible: false, joints: [], boards: [board('Weg', 2000, 18, 1000)] })
  const list = order.orderList(p, { ...settings, sheetWidthMm: 2500, sheetHeightMm: 1250 }, 'de')
  const sheet = list.lines.find((l) => l.group === 'sheet')
  assert.deepEqual({ qty: sheet.qty, unit: sheet.unit, price: sheet.unitPrice, total: sheet.total, from: sheet.priceFrom },
    { qty: 1, unit: { kind: 'sheet', widthMm: 2500, heightMm: 1250, thicknessMm: 16 }, price: 156.25, total: 156.25, from: 'project' }, 'the unticked variant is not ordered')
  const bar = list.lines.find((l) => l.group === 'bar')
  assert.deepEqual({ qty: bar.qty, unit: bar.unit, total: bar.total }, { qty: 1, unit: { kind: 'bar', lengthMm: 4000, widthMm: 45, thicknessMm: 45 }, total: undefined })
  assert.ok(list.notes.includes('barNoPrice') && list.notes.includes('sheetPrice'))
  assert.equal(list.total, 40 + 3.2 + 156.25)
})

test('fasteners and parts bought ready are listed; print and CSV read "no price" where there is none', () => {
  const p = project(1)
  p.assemblies[0].boards.push(board('Backofen', 600, 600, 550, { role: 'appliance', partNo: 3 }))
  p.assemblies[0].joints = [{ id: 'j', type: 'screw', boardA: 'Kastenboden 1', boardB: 'Backofen', position: { x: 0, y: 0, z: 0 },
    fasteners: [{ id: 'f', type: 'wood_screw', diameter: 4, length: 30, quantity: 6, headType: 'countersunk', material: 'steel' }] }]
  const list = order.orderList(p, settings, 'de')
  assert.deepEqual(list.lines.filter((l) => l.group === 'fastener').map((l) => [l.qty, l.fastener.type]), [[6, 'wood_screw']])
  assert.deepEqual(list.lines.filter((l) => l.group === 'item').map((l) => [l.name, l.qty]), [['Backofen', 1]])
  const x = {
    group: { hardware: 'Beschläge', sheet: 'Platten', bar: 'Stangen', fastener: 'Verbindungsmittel', item: 'Kaufteile' },
    unit: (u) => u.kind, money: (v) => `${v.toFixed(2)} €`, noPrice: 'Kein Preis', missing: 'fehlt', guide: 'Richtwert',
    forItems: (n) => `zu ${n}`, alsoNames: (n) => `auch ${n}`, notCounted: (n) => `${n} nicht gezählt`, rounded: (e) => `von ${e}`,
    fastener: (f) => `${f.type} ${f.diameter} × ${f.length}`, notes: Object.fromEntries(['noPrice', 'missing', 'mixedPrice', 'guidePrice', 'sheetPrice', 'barNoPrice', 'unplaced', 'tooLong', 'rounded', 'onePiece', 'notListed', 'state'].map((k) => [k, `N:${k}`])),
    state: (s) => `S:${s.state}`
  }
  // every line has a last cell for its state (decision 0204): the header, the lines and the total row have eight cells
  const rows = order.orderCsvRows(list, x, { group: 'Gruppe', articleNo: 'Art.-Nr.', name: 'Bezeichnung', qty: 'Menge', unit: 'Einheit', unitPrice: 'Einzelpreis', total: 'Gesamt', state: 'Stand' }, 'Summe')
  assert.deepEqual(rows[0], ['Gruppe', 'Art.-Nr.', 'Bezeichnung', 'Menge', 'Einheit', 'Einzelpreis', 'Gesamt', 'Stand'])
  assert.deepEqual(rows[1], ['Beschläge', 'MS-450', 'Musterschiene · Muster', 1, 'piece', '20.00 €', '20.00 €', 'S:ready'])
  assert.ok(rows.some((r) => r[2] === 'Gleichlaufstange (zu Musterschiene; von 0.5)' && r[3] === 1 && r[5] === 'Kein Preis' && r[6] === 'Kein Preis'), JSON.stringify(rows))
  assert.ok(rows.some((r) => r[2] === 'wood_screw 4 × 30' && r[6] === 'Kein Preis'))
  assert.ok(rows.some((r) => r[0] === 'Kaufteile' && /Backofen \(.*Backofen\)/.test(r[2])), 'a bought part names its label')
  assert.ok(rows.some((r) => r[0] === 'N:noPrice'))
  const { body, notes } = order.orderPrintParts(list, x)
  assert.match(body, /<tr class="g"><td colspan="7">Beschläge<\/td><\/tr>/)
  assert.match(body, /Kein Preis/)
  assert.match(notes, /N:noPrice/)
  assert.match(body, /Gleichlaufstange[^<]*<\/td><td class="r">1<\/td><td>piece<\/td><td class="r">Kein Preis<\/td><td class="r">Kein Preis<\/td>/, 'a missing price is never 0')
})

test('guard: the panel prints and exports through orderList, and keeps no rule of its own', async () => {
  const text = await readFile(srcPath('../../src/renderer/src/components/panels/OrderListPanel.tsx', import.meta.url), 'utf8')
  assert.match(text, /orderList\(project,/)
  // print and CSV through the one builder a script calls too (utils/orderListDocument), which takes the cells from orderList
  assert.match(text, /orderListCsv\(list, fields,/)
  assert.match(text, /orderListPrintHtml\(project, list, fields,/)
  assert.doesNotMatch(text, /nestBoards|planBars|hardwareById/)
  const doc = await readFile(srcPath('../../src/renderer/src/utils/orderListDocument.ts', import.meta.url), 'utf8')
  assert.match(doc, /orderCsvRows\(list, orderText\(/)
  assert.match(doc, /orderPrintParts\(list, text\)/)
  assert.doesNotMatch(doc, /nestBoards|planBars|hardwareById/)
})

// "A list states its model version" (backlog, decision 0202): the print and the CSV name the model state the list was
// made from, the fingerprint a release of that state would keep; another model, another fingerprint.
test('the list states the model it was made from, in the print and the CSV', async () => {
  const { orderListCsv, orderListPrintHtml, orderModelLine } = await import('../../src/renderer/src/utils/orderListDocument.ts')
  const { releaseSnapshot } = await import('../../src/renderer/src/utils/release.ts')
  const p = project(2)
  const list = order.orderList(p, settings, 'de')
  assert.match(list.model, /^[0-9a-f]{8,}$/)
  assert.equal(list.model, releaseSnapshot(p).fingerprint, 'the fingerprint a release of this state would keep')
  assert.notEqual(order.orderList(project(3), settings, 'de').model, list.model, 'one drawer more is another model')
  assert.equal(order.orderList(structuredClone(p), { ...settings, kerfMm: 4 }, 'en').model, list.model, 'the same model, whatever the list is made for')
  const t = (k, o) => (o ? `${k} ${JSON.stringify(o)}` : k)
  const ctx = { t, lang: 'de', release: { state: 'draft', title: 'Entwurf', changes: [], line: 'Entwurf' }, csvDelimiter: ';' }
  const fields = { sheetW: '2800', sheetH: '2070', kerf: '3', bar: '4000' }
  assert.equal(orderModelLine(t, list), `order.model {"hash":"${list.model}"}`)
  assert.ok(orderListCsv(list, fields, ctx).includes(list.model))
  assert.match(orderListPrintHtml(p, list, fields, ctx), new RegExp(`data-order-model>order\.model \{&quot;hash&quot;:&quot;${list.model}&quot;\}<`))
})
