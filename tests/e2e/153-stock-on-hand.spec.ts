import { test, expect, type Page } from '@playwright/test'
import { bootWithSample } from './helpers'

/**
 * Stock on hand as quantities set against the need (decision 0203): the order list states two sheets on hand, orders
 * the rest of the five the layout takes and says its need; the manufacturing workspace shows the quantity and does
 * not change it. Invented shelf unit "Musterregal".
 */

async function loadShelves(page: Page): Promise<void> {
  await page.evaluate(() => {
    const shelf = (n: number) => ({ id: `b${n}`, name: `Boden ${n}`, width: 1200, height: 18, depth: 600, position: { x: 0, y: n * 40, z: 0 }, rotation: { x: 0, y: 0, z: 0 },
      materialId: 'multiplex-birke', color: '#eeddcc' })
    window.__projectStore.getState().loadProject({
      id: 'p-regal', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
      assemblies: [{ id: 'a', name: 'Regal', visible: true, joints: [], boards: Array.from({ length: 30 }, (_, i) => shelf(i + 1)) }]
    })
  })
}

test('two sheets on hand of five needed: the order list orders three and says its need', async ({ page }) => {
  await bootWithSample(page)
  await loadShelves(page)

  await page.evaluate(() => window.__uiStore.getState().setShowOrderListPanel(true))
  const order = page.getByRole('dialog', { name: 'Bestellliste' })
  const sheets = order.getByTestId('order-line-sheet')
  await expect(sheets.locator('td').nth(2)).toHaveText('5')
  await expect(order.getByTestId('stock-on-hand-summary')).toHaveText('nichts angegeben')

  // half a sheet is refused with a sentence; two sheets are kept in the project
  await order.getByTestId('stock-on-hand-edit').click()
  const field = order.getByRole('textbox', { name: /^Auf Lager: Multiplex Birke/ })
  await field.fill('1,5')
  await order.getByTestId('stock-on-hand-save').click()
  await expect(order.getByRole('alert')).toContainText('eine ganze Zahl über 0')
  await field.fill('2')
  await order.getByTestId('stock-on-hand-save').click()
  expect(await page.evaluate(() => window.__projectStore.getState().project.stockOnHand)).toEqual([{ kind: 'sheet', materialId: 'multiplex-birke', thicknessMm: 18, qty: 2 }])

  await expect(sheets.locator('td').nth(2)).toHaveText('3')
  await expect(sheets).toContainText('Bedarf 5, 2 auf Lager')
  await expect(order.getByTestId('stock-on-hand-summary')).toContainText('2 Platten')
  await expect(order.getByTestId('order-notes')).toContainText('Der Lagerbestand ist gegen den Bedarf gerechnet')
  await page.keyboard.press('Escape')

  // the manufacturing workspace reads it: shown, not changed there
  await page.evaluate(() => window.__uiStore.getState().setWorkspace('manufacturing'))
  await page.evaluate(() => window.__uiStore.getState().setShowOrderListPanel(true))
  await expect(order.getByTestId('stock-on-hand-summary')).toContainText('2 Platten')
  await expect(order.getByTestId('stock-on-hand-edit')).toHaveCount(0)
  await expect(sheets.locator('td').nth(2)).toHaveText('3')
})
