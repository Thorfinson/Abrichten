import { test, expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'

/**
 * The order list never reads complete when it is not (decision 0267): an article without a price — none given, or 0 —
 * reads "Kein Preis", never €0,00, and a sum that has such a line reads "mind. … – unvollständig" in the unknown colour,
 * on the screen, in print and in the CSV; a column empty in every line is left out on the screen; the workshop settings
 * are one line, the consumables and the stock on hand fold behind one "ändern". Invented data: a shelf "Musterregal" with
 * a handle whose price is open (0) and a hinge with a price.
 */
const board = (id: string, name: string, [x, y, z]: number[], [w, h, d]: number[], extra: Record<string, unknown> = {}) => ({
  id, name, width: w, height: h, depth: d, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', color: '#d2b48c', ...extra
})
const project = () => ({
  id: 'musterregal', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  customHardware: [
    { id: 'griff', name: 'Griff Muster (Preis offen)', nameEn: 'Handle', category: 'handle', unitPrice: 0 },
    { id: 'band', name: 'Topfband Muster', nameEn: 'Hinge', category: 'hinge', unitPrice: 4.5 }
  ],
  assemblies: [{ id: 'regal', name: 'Regal', visible: true, joints: [], boards: [
    board('sl', 'Seite links', [0, 0, 0], [18, 700, 300]),
    board('sr', 'Seite rechts', [582, 0, 0], [18, 700, 300]),
    board('tur', 'Tür', [0, 0, 300], [600, 700, 18], { hardware: [{ hardwareId: 'griff', quantity: 1 }, { hardwareId: 'band', quantity: 2 }] })
  ] }]
})

async function start(page: Page): Promise<void> {
  await page.addInitScript(() => { try { localStorage.setItem('abrichten-welcomed', '1') } catch { /* */ } })
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  await page.waitForFunction(() => (window as any).__projectStore)
  await page.evaluate((p) => window.__projectStore.getState().loadProject(p), project())
}
const catchPrints = (page: Page) => page.evaluate(() => {
  const w = window as any
  w.__printed = []
  const desc = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, 'contentWindow')!
  Object.defineProperty(HTMLIFrameElement.prototype, 'contentWindow', {
    configurable: true,
    get() { const win = desc.get!.call(this); if (win && this.getAttribute('sandbox') !== '') win.print = () => w.__printed.push(win.document.documentElement.outerHTML); return win }
  })
})

test('no price is "Kein Preis", and a sum with such a line says it is at least that and incomplete', async ({ page }) => {
  await start(page)
  await catchPrints(page)
  await page.evaluate(() => window.__uiStore.getState().setShowOrderListPanel(true))
  const order = page.getByRole('dialog', { name: 'Bestellliste' })
  const handle = order.getByTestId('order-line-hardware').filter({ hasText: 'Griff Muster' })
  // said once per line, in the unit price; the total of such a line is empty (decision 0331; it stood in both cells)
  await expect(handle.locator('td[data-col="unitPrice"]')).toHaveText('Kein Preis')
  await expect(handle.locator('td[data-col="total"]')).toHaveText('')
  await expect(order.getByTestId('order-line-hardware').filter({ hasText: 'Topfband Muster' }).locator('td[data-col="total"]')).toHaveText(/9,00/)
  // the sum: at least, incomplete, in the colour of "not known"
  const total = order.getByTestId('order-total')
  await expect(total).toHaveText(/^mind\. [\d.]+,\d\d\s€ – unvollständig$/)
  await expect(total).toHaveAttribute('data-incomplete', 'true')
  await expect(total).toHaveClass(/text-state-unknown/)
  // no article numbers anywhere: no column of dashes
  await expect(order.getByRole('columnheader', { name: 'Artikelnummer' })).toHaveCount(0)

  // the print and the CSV say the same
  await order.getByRole('button', { name: 'PDF drucken' }).click()
  await expect.poll(() => page.evaluate(() => (window as any).__printed.length)).toBe(1)
  const html = await page.evaluate(() => (window as any).__printed[0] as string)
  // the print writes the space before the euro sign as &nbsp; (the locale's currency format, decision 0299)
  expect(html).toMatch(/mind\. [\d.]+,\d\d(?:\s|&nbsp;)€ – unvollständig/)
  expect(html).not.toMatch(/(?<![\d.])0,00(?:\s|&nbsp;)€/)
  const download = page.waitForEvent('download')
  await order.getByRole('button', { name: 'Als CSV exportieren' }).click()
  const csv = await readFile((await (await download).path())!, 'utf8')
  expect(csv).toMatch(/mind\. [\d.]+,\d\d\s€ – unvollständig/)
  expect(csv).not.toMatch(/(?<![\d.])0,00\s€/)
})

test('the settings are one line; the consumables and the stock on hand fold behind one "ändern"', async ({ page }) => {
  await start(page)
  await page.evaluate(() => window.__uiStore.getState().setShowOrderListPanel(true))
  const order = page.getByRole('dialog', { name: 'Bestellliste' })
  await expect(order.getByTestId('workshop-line')).toContainText('Platte 2800 × 2070 mm')
  const more = order.getByTestId('order-more')
  await expect(more).toContainText(/Verbrauchsmaterial:\s*Richtwerte/)
  await expect(order.getByTestId('consumable-fields')).toHaveCount(0)
  await more.getByRole('button', { name: /ändern/ }).click()
  await expect(order.getByTestId('consumable-fields')).toBeVisible()
  // one verb for the same kind of action
  await expect(order.getByTestId('consumable-edit')).toHaveText('ändern')
})
