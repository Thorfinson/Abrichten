import { test, expect, type Page } from '@playwright/test'
import { fakeDesignMain, PROJECT_PATH } from './design-fixture'
import { bootWithSample } from './helpers'

/**
 * The order list, the sheet layout and the shop drawings after the UI review of 2026-11-30 (decisions 0331, 0333).
 *
 * - The order list: a line is one line — the item's short name with the size it is ordered in, the unit alone, "Kein
 *   Preis" once, the state as a dot with a number; the whole description unfolds under the line; the lines that wait
 *   for a design entry are said once above. 20 lines in view at 1440 × 900. The print keeps every cell.
 * - The sheet layout: a piece's big label is its part's number as the cutting list has it; one measure, the waste,
 *   per sheet, per material and in total.
 * - The shop drawings: the panel starts with the first part's sheet at a size one can read; its holes are a table;
 *   "Alle Teile" is the overview; "PDF drucken" prints every part, "Dieses Blatt drucken" the one shown.
 *
 * Invented data: a cabinet "Musterschrank" with thirty fittings whose names carry remarks, and a shelf "Musterregal".
 */
test.use({ viewport: { width: 1440, height: 900 } })

const stubPrint = (page: Page) => page.evaluate(() => {
  const w = window as any
  w.__printed = []
  const desc = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, 'contentWindow')!
  Object.defineProperty(HTMLIFrameElement.prototype, 'contentWindow', {
    configurable: true,
    get() { const win = desc.get!.call(this); if (win && this.getAttribute('sandbox') !== '') win.print = () => w.__printed.push(win.document.documentElement.outerHTML); return win }
  })
})

// ── the order list ───────────────────────────────────────────────────────────
const REMARK = '(Artikel und Preis offen, Maße vorläufig, ohne Herstellerblatt)'
const fittings = Array.from({ length: 30 }, (_, i) => ({
  id: `hw${i + 1}`, name: `Musterbeschlag ${i + 1} mit Dämpfung und Kupplung ${REMARK}`, nameEn: `Sample fitting ${i + 1}`, category: 'handle', unitPrice: i % 3 === 0 ? 0 : 2.5
}))
const panel = (i: number, thickness: number) => ({
  id: `p${i}`, name: `Musterseite ${i}`, width: 600, height: 700, depth: thickness, position: { x: i * 40, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 },
  materialId: 'multiplex', color: '#d2b48c', hardware: [{ hardwareId: `hw${i}`, quantity: 1 }]
})
const cabinet = {
  id: 'musterschrank', name: 'Musterschrank', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  customHardware: fittings,
  assemblies: [{ id: 'schrank', name: 'Schrank', visible: true, joints: [], boards: Array.from({ length: 30 }, (_, i) => panel(i + 1, i < 15 ? 18 : 24)) }]
}
// an entry that names the ten first parts: their lines wait for it
const entries = {
  format: 'abrichten-entwurf', version: 1, project: { id: 'musterschrank' }, lastEntryNo: 1,
  entries: [{ id: 'E1', kind: 'decision', statement: 'Seiten aus Multiplex', status: 'proposed', links: cabinet.assemblies[0].boards.slice(0, 10).map((p) => ({ kind: 'part', id: p.id })) }]
}
async function startCabinet(page: Page): Promise<void> {
  await fakeDesignMain(page, JSON.stringify(entries, null, 2))
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  await page.waitForFunction(() => (window as any).__projectStore && (window as any).__designStore)
  await page.evaluate((p) => window.__projectStore.getState().loadProject(p), cabinet)
  await page.evaluate((path) => window.__uiStore.setState({ projectFile: { path, target: path, hash: 'h' } }), PROJECT_PATH)
  await page.waitForFunction(() => (window as any).__designFake.reads > 0)
}
/** The list's lines as a reader sees them: how many lie wholly in view below the head, and the tallest */
const lines = (page: Page, holder: string) => page.evaluate((holder) => {
  const root = document.querySelector(holder)!
  const table = root.querySelector('[data-testid="order-table"]')!
  let scroller: Element = table.parentElement!
  while (!/(auto|scroll)/.test(getComputedStyle(scroller).overflowY)) scroller = scroller.parentElement!
  const rows = [...table.querySelectorAll('tr[data-testid^="order-line-"]')]
  const top = Math.max(scroller.getBoundingClientRect().top, table.querySelector('thead')!.getBoundingClientRect().bottom)
  const bottom = scroller.getBoundingClientRect().bottom
  return {
    rows: rows.length,
    inView: rows.filter((r) => { const b = r.getBoundingClientRect(); return b.top >= top - 1 && b.bottom <= bottom + 1 }).length,
    tallest: Math.max(...rows.map((r) => r.getBoundingClientRect().height))
  }
}, holder)

test('order list: one line a line, the description unfolds, no price once, the unit alone, 20 lines in view', async ({ page }) => {
  await startCabinet(page)
  await stubPrint(page)
  await page.evaluate(() => window.__uiStore.getState().setShowOrderListPanel(true))
  const order = page.getByRole('dialog', { name: 'Bestellliste' })
  await expect(order.getByTestId('order-line-hardware')).toHaveCount(30)

  const box = await lines(page, '[role="dialog"]')
  expect(box.tallest, 'one line a line').toBeLessThanOrEqual(24)
  expect(box.inView, 'lines in view at 1440 × 900 (14 before)').toBeGreaterThanOrEqual(20)

  // the name: short — no remark in brackets, cut at a word — on one line; the whole description a tooltip away
  const first = order.getByTestId('order-line-hardware').filter({ hasText: 'Musterbeschlag 1 mit' }).first()
  const name = first.getByTestId('order-name')
  await expect(name).toHaveText('Musterbeschlag 1 mit Dämpfung und Kupplung')
  await expect(name).toHaveAttribute('title', `Musterbeschlag 1 mit Dämpfung und Kupplung ${REMARK}`)
  // … and it unfolds under the line, and folds again
  const detail = first.getByTestId('order-detail')
  await expect(detail).toBeHidden()
  await first.getByRole('button', { name: 'Ganze Beschreibung zeigen' }).click()
  await expect(detail).toBeVisible()
  await expect(detail).toContainText(REMARK)
  await first.getByRole('button', { name: 'Beschreibung zuklappen' }).click()
  await expect(detail).toBeHidden()

  // no price: said once, in the unit price; the total is empty. A priced line has both
  await expect(first.locator('td[data-col="unitPrice"]')).toHaveText('Kein Preis')
  await expect(first.locator('td[data-col="total"]')).toHaveText('')
  const priced = order.getByTestId('order-line-hardware').filter({ hasText: 'Musterbeschlag 2 mit' }).first()
  await expect(priced.locator('td[data-col="unitPrice"]')).toHaveText(/2,50/)
  await expect(priced.locator('td[data-col="total"]')).toHaveText(/2,50/)
  // the sum's rule stays (decisions 0267, 0272)
  await expect(order.getByTestId('order-total')).toHaveText(/^mind\. .* – unvollständig$/)

  // the unit holds the unit only; a sheet's size belongs to its name
  const sheet = order.getByTestId('order-line-sheet').first()
  await expect(sheet.locator('td[data-col="unit"]')).toHaveText('Platte')
  await expect(sheet.getByTestId('order-name')).toHaveText(/ · 2800 × 2070 × (18|24) mm$/)
  await expect(first.locator('td[data-col="unit"]')).toHaveText('Stück')

  // the open design entries: said once above the list; in the line a dot and a number, no word, no frame
  await expect(order.getByTestId('order-design-summary')).toHaveText(/^\d+ von \d+ Zeilen haben offene Entwurfseinträge$/)
  const mark = first.getByTestId('order-state-count')
  await expect(mark).toHaveText('1')
  await expect(mark).toHaveAttribute('title', /E1 Seiten aus Multiplex – ungeprüft/)
  expect(await mark.evaluate((el) => getComputedStyle(el).borderTopWidth), 'no chip frame').toBe('0px')
  // a line that waits for nothing says so calmly
  const ready = order.getByTestId('order-line-hardware').filter({ hasText: 'Musterbeschlag 20 mit' }).first()
  await expect(ready.getByTestId('order-state')).toHaveText('bestellreif')
  // the marker unfolds the line to what it waits for
  await mark.click()
  await expect(first.getByTestId('order-detail-waits')).toContainText('E1 Seiten aus Multiplex – ungeprüft')
  await mark.click()
  // only the lines with open entries
  const open = Number(await order.getByTestId('order-design-summary').getAttribute('data-open'))
  await order.getByTestId('order-open-only').check()
  await expect(order.locator('tr[data-testid^="order-line-"]')).toHaveCount(open)
  await order.getByTestId('order-open-only').uncheck()

  // the print keeps every cell: the whole description, the unit with its size, no price in both columns — and every
  // line, whatever the screen filters
  await order.getByTestId('order-open-only').check()
  await order.getByRole('button', { name: 'PDF drucken' }).click()
  await expect.poll(() => page.evaluate(() => (window as any).__printed.length)).toBe(1)
  const html = await page.evaluate(() => (window as any).__printed[0] as string)
  expect(html).toContain(`<td>Musterbeschlag 1 mit Dämpfung und Kupplung ${REMARK}</td><td class="r">1</td><td>Stück</td><td class="r">Kein Preis</td><td class="r">Kein Preis</td>`)
  expect(html).toMatch(/<td>Platte 2800 × 2070 × (18|24) mm<\/td>/)
  expect((html.match(/Musterbeschlag \d+ mit/g) ?? []).length).toBe(30)
})

test('order list docked in manufacturing: 20 lines in view', async ({ page }) => {
  await startCabinet(page)
  await page.getByTestId('workspace-manufacturing').click()
  await page.getByTestId('manufacturing-out-order').click()
  const pane = page.getByRole('region', { name: 'Bestellliste' })
  await expect(pane.getByTestId('order-line-hardware')).toHaveCount(30)
  const box = await lines(page, '[data-testid="output-pane"]')
  expect(box.tallest, 'one line a line').toBeLessThanOrEqual(24)
  expect(box.inView, 'lines in view, docked at 1440 × 900 (10 before)').toBeGreaterThanOrEqual(20)
})

// ── the sheet layout and the shop drawings ────────────────────────────────────
const shelfBoard = (id: string, name: string, [x, y, z]: number[], [w, h, d]: number[]) => ({
  id, name, width: w, height: h, depth: d, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', color: '#d2b48c'
})
const screws = (id: string, a: string, b: string, position: { x: number; y: number; z: number }) => ({ id, type: 'screw', boardA: a, boardB: b, position,
  fasteners: [{ id: `${id}f`, type: 'wood_screw', diameter: 4, length: 40, quantity: 2, headType: 'countersunk', material: 'steel' }] })
const shelf = {
  id: 'musterregal', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  // the assembly's name is longer than its short word: a piece's label is "Regal 3", never "Regal Werkstatt"
  assemblies: [{ id: 'regal', name: 'Regal Werkstatt', visible: true, boards: [
    shelfBoard('sl', 'Musterseite links', [0, 0, 0], [18, 700, 300]), shelfBoard('sr', 'Musterseite rechts', [582, 0, 0], [18, 700, 300]),
    shelfBoard('bo', 'Musterboden', [18, 0, 0], [564, 18, 300]), shelfBoard('de', 'Musterdeckel', [0, 700, 0], [600, 18, 300])
  ], joints: [screws('j1', 'bo', 'sl', { x: 18, y: 9, z: 150 }), screws('j2', 'bo', 'sr', { x: 582, y: 9, z: 150 }), screws('j3', 'de', 'sl', { x: 9, y: 700, z: 150 }), screws('j4', 'de', 'sr', { x: 591, y: 700, z: 150 })] }]
}
async function startShelf(page: Page): Promise<void> {
  await bootWithSample(page)
  await page.evaluate((p) => window.__projectStore.getState().loadProject(p), shelf)
}

test('sheet layout: a piece\'s big label is its part\'s number, and the waste is the one measure', async ({ page }) => {
  await startShelf(page)
  // the labels the cutting list gives the parts
  await page.evaluate(() => window.__uiStore.getState().setShowCuttingList(true))
  const cut = page.getByRole('dialog', { name: 'Zuschnittliste' })
  const labels = Object.fromEntries(await cut.getByTestId('cut-row').evaluateAll((rows) => rows.map((r) => [r.querySelector('[data-testid="cut-name"]')!.textContent, r.querySelector('[data-testid="cut-label"]')!.textContent])))
  expect(labels).toEqual({ 'Musterseite links': 'Regal 1', 'Musterseite rechts': 'Regal 2', Musterboden: 'Regal 3', Musterdeckel: 'Regal 4' })
  await page.keyboard.press('Escape')

  await page.evaluate(() => window.__uiStore.getState().setShowNestingPanel(true))
  const nesting = page.getByRole('dialog', { name: 'Plattenbelegung' })
  const picture = nesting.getByTestId('nesting-preview').locator('svg')
  await expect(picture).toBeVisible()
  // on the sheet: the label in bold, as large as the piece allows; the part's name the small line under it
  const texts = await picture.locator('text').evaluateAll((els) => els.map((e) => ({ text: (e.textContent ?? '').replace(' ↺', ''), size: Number(e.getAttribute('font-size')), bold: e.getAttribute('font-weight') === 'bold' })))
  for (const [name, label] of Object.entries(labels)) {
    const big = texts.find((x) => x.text === label), small = texts.find((x) => x.text === name)
    expect(big?.bold, `${label} is the big label`).toBe(true)
    expect(small, `${name} is the small line`).toBeTruthy()
    expect(big!.size).toBeGreaterThan(small!.size * 1.5)
  }
  expect(texts.some((x) => x.text.includes('Regal Werkstatt')), 'the assembly\'s name is not on the sheet').toBe(false)

  // one measure: the waste — in total, of the sheet shown, beside its material and beside each sheet; no "Effizienz"
  await expect(nesting.getByRole('status')).toHaveText(/^Gesamt: 1 Platten · Verschnitt \d+,\d %$/)
  const total = await nesting.getByTestId('nesting-waste').innerText()
  await expect(nesting.getByTestId('nesting-sheet-waste')).toHaveText(total)   // one sheet: its waste is the total's
  await expect(nesting.getByTestId('nesting-group-waste')).toHaveText(new RegExp(`^· Verschnitt ${Math.round(Number(total.replace(' %', '').replace(',', '.')))} %$`))
  await expect(nesting.getByRole('navigation').getByRole('button', { name: /^Platte 1/ })).toContainText(/Verschnitt \d+ %/)
  await expect(nesting).not.toContainText(/Effizienz|Efficiency/)
  // a figure, not a state: no state colour on it (decision 0268)
  await expect(nesting.getByTestId('nesting-waste')).not.toHaveClass(/state-|danger|success|accent/)
  await expect(nesting.getByTestId('nesting-sheet-waste')).not.toHaveClass(/state-|danger|success|accent/)
})

test('shop drawings: the first part\'s sheet at a size one can read, its holes a table, every part one choice away', async ({ page }) => {
  await startShelf(page)
  await stubPrint(page)
  await page.evaluate(() => window.__uiStore.getState().setShowShopDrawingsPanel(true))
  const dialog = page.getByRole('dialog', { name: 'Werkstattzeichnungen' })
  const picker = dialog.getByTestId('shop-drawings-part')
  const frame = dialog.locator('iframe')
  const sheet = page.frameLocator('iframe[title="Vorschau der Werkstattzeichnungen"]')

  // it starts with the first part: one sheet, not 4 thumbnails
  await expect(picker).toHaveValue('sl')
  await expect(sheet.locator('[data-part-sheet]')).toHaveCount(1)
  await expect(sheet.getByRole('heading', { name: 'Musterregal – Regal 1 Musterseite links' })).toBeVisible()
  // … enlarged for the screen: as wide as the preview, more than the paper's size
  const zoom = Number(await frame.getAttribute('data-zoom'))
  expect(zoom).toBeGreaterThanOrEqual(1.4)
  expect(await frame.getAttribute('srcdoc')).toContain(`<style data-preview>@media screen{html{zoom:${zoom}}}</style>`)
  // the side stands 700 mm tall: drawn about 620 px high on paper, more than 800 px on the screen
  const drawn = await sheet.locator('[data-part-sheet] svg').first().evaluate((svg) => svg.getBoundingClientRect().height)
  expect(drawn, 'the drawing is larger than on paper').toBeGreaterThan(800)

  // on the sheet the holes are a table — number, hole, X, Y, where, source — read down its columns
  const table = sheet.locator('table[data-drillings]')
  await expect(table.locator('th')).toHaveText(['Loch', 'Bohrung', 'X (mm)', 'Y (mm)', 'Wo', 'Herkunft'])
  await expect(table.locator('tr[data-drilling]')).toHaveCount(4)
  await expect(table.locator('tr[data-drilling]').first().locator('td')).toHaveText(['1', 'Durchgangsloch Ø 4 × durch (18), Senkung Ø 8', '50', '9', 'Fläche links', 'Holzschraube · Schraubenverbindung mit Regal 3 Musterboden'])
  const line = await table.locator('tr[data-drilling]').first().evaluate((tr) => tr.getBoundingClientRect().height)
  expect(line, 'a row of the table at a readable size (7 px prose before)').toBeGreaterThanOrEqual(15)

  // larger and smaller, and back to the preview's width
  await dialog.getByRole('button', { name: 'Größer' }).click()
  await expect(frame).toHaveAttribute('data-zoom', String(Math.floor(zoom / 0.25 + 1e-9) * 0.25 + 0.25))
  await dialog.getByTestId('shop-zoom-fit').click()
  await expect(frame).toHaveAttribute('data-zoom', String(zoom))

  // the picker chooses another part's sheet
  await picker.selectOption('de')
  await expect(sheet.getByRole('heading', { name: 'Musterregal – Regal 4 Musterdeckel' })).toBeVisible()
  await expect(sheet.locator('tr[data-drilling]')).toHaveCount(4)
  // "Dieses Blatt drucken" prints the sheet shown — the paper's page, without the screen's enlargement
  await dialog.getByRole('button', { name: 'Dieses Blatt drucken' }).click()
  await expect.poll(() => page.evaluate(() => (window as any).__printed.length)).toBe(1)
  const one = await page.evaluate(() => (window as any).__printed[0] as string)
  expect((one.match(/data-part-sheet/g) ?? []).length).toBe(1)
  expect(one).toContain('Regal 4 Musterdeckel')
  expect(one).not.toContain('data-preview')
  // "PDF drucken" prints every part, also while one sheet is shown
  await dialog.getByRole('button', { name: 'PDF drucken' }).click()
  await expect.poll(() => page.evaluate(() => (window as any).__printed.length)).toBe(2)
  const all = await page.evaluate(() => (window as any).__printed[1] as string)
  expect((all.match(/<svg xmlns/g) ?? []).length).toBe(4)
  expect((all.match(/data-part-sheet/g) ?? []).length).toBe(0)

  // "Alle Teile": the overview as before — cards, a line per hole, at the paper's size
  await picker.selectOption('')
  await expect(sheet.locator('[data-part-sheet]')).toHaveCount(0)
  await expect(sheet.locator('svg')).toHaveCount(4)
  await expect(sheet.locator('div[data-drilling]')).toHaveCount(16)
  await expect(sheet.locator('table[data-drillings]')).toHaveCount(0)
  await expect(frame).toHaveAttribute('data-zoom', '1')
  expect(await frame.getAttribute('srcdoc')).not.toContain('data-preview')
  await expect(dialog.getByRole('button', { name: 'Dieses Blatt drucken' })).toHaveCount(0)
  await expect(dialog.getByTestId('shop-drawings-sheets')).toBeVisible()
})
