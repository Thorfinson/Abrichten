// The order list never reads complete when it is not (decision 0267). Before, a hardware item whose price is open —
// written as 0, since the item's price field cannot be left empty — read €0,00 per piece and €0,00 in total, and the
// sum stood as a plain total beside lines that had no price. Known answers on an invented shelf "Musterregal": a door
// with a handle whose price is 0 and two hinges at 4,50 each.
//  - a price of 0, or none, is no price: the line reads "Kein Preis", and the note "lines without a price" is said;
//  - a sum with such a line reads "mind. €… – unvollständig" in the CSV and the print (marked there too), and a list
//    whose every line has a price reads the plain sum.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { app } from '../../scripts/lib/app.mjs'

const { orderList, orderLineCells, orderTotalText, orderTotalIncomplete, givenPrice, DEFAULT_ORDER_SETTINGS } = await app('renderer/src/utils/orderList.ts')
const { orderText, orderListCsv, orderListPrintHtml, orderFieldsOf } = await app('renderer/src/utils/orderListDocument.ts')
const { translateFrom } = await app('renderer/src/services/contactText.ts')

const t = translateFrom(JSON.parse(await readFile(new URL('../../src/renderer/src/i18n/de.json', import.meta.url), 'utf8')))
const release = { state: 'draft', title: 'Entwurf – nicht freigegeben', changes: [], line: 'Entwurf – nicht freigegeben' }
const board = (id, name, extra = {}) => ({ id, name, width: 600, height: 700, depth: 18, position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', color: '#d2b48c', ...extra })
const project = (handlePrice) => ({
  id: 'mr', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '', updatedAt: '',
  materialPrices: { spanplatte: 10 },
  customHardware: [
    { id: 'griff', name: 'Griff Muster', nameEn: 'Handle', category: 'handle', unitPrice: handlePrice },
    { id: 'band', name: 'Topfband Muster', nameEn: 'Hinge', category: 'hinge', unitPrice: 4.5 }
  ],
  assemblies: [{ id: 'r', name: 'Regal', visible: true, joints: [], boards: [board('tur', 'Tür', { hardware: [{ hardwareId: 'griff', quantity: 1 }, { hardwareId: 'band', quantity: 2 }] })] }]
})

test('a price of 0 or none is no price, never €0,00', () => {
  assert.equal(givenPrice(0), undefined)
  assert.equal(givenPrice(undefined), undefined)
  assert.equal(givenPrice(-1), undefined)
  assert.equal(givenPrice(4.5), 4.5)
  const list = orderList(project(0), DEFAULT_ORDER_SETTINGS, 'de')
  const handle = list.lines.find((l) => l.name === 'Griff Muster')
  assert.equal(handle.unitPrice, undefined)
  assert.equal(handle.total, undefined)
  const cells = orderLineCells(handle, orderText(t, 'de'))
  assert.equal(cells.unitPrice, 'Kein Preis')
  assert.equal(cells.total, 'Kein Preis')
  assert.ok(list.notes.includes('noPrice'))
})

test('a sum with a line without a price says it is a lower bound, in the CSV and the print', () => {
  const x = orderText(t, 'de')
  const list = orderList(project(0), DEFAULT_ORDER_SETTINGS, 'de')
  assert.equal(orderTotalIncomplete(list), true)
  // money in the locale's currency format: "66,96 €" in German (decision 0299)
  assert.match(orderTotalText(list, x), /^mind\. [\d.]+,\d\d\s€ – unvollständig$/)
  const ctx = { t, lang: 'de', release, csvDelimiter: ';' }
  const csv = orderListCsv(list, orderFieldsOf(list), ctx)
  assert.match(csv, /"mind\. [\d.]+,\d\d\s€ – unvollständig"/)
  assert.doesNotMatch(csv, /(?<![\d.])0,00\s€/)
  const html = orderListPrintHtml({ name: 'Musterregal' }, list, orderFieldsOf(list), ctx)
  assert.match(html, /<td class="u" data-incomplete>mind\. [\d.]+,\d\d\s€ – unvollständig<\/td>/)
  // every line priced: the plain sum
  const priced = orderList(project(2), DEFAULT_ORDER_SETTINGS, 'de')
  assert.equal(orderTotalIncomplete(priced), false)
  assert.match(orderTotalText(priced, x), /^[\d.]+,\d\d\s€$/)
})
