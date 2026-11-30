import { test, expect, type Page } from '@playwright/test'
import { bootWithSample, selectBoard, showAllCardFields } from './helpers'

/**
 * Raw and finished sizes, and stock on hand of a material the supplier cuts (decision 0202, W29): spruce battens get a
 * planing allowance in the materials panel, the order list then orders the raw section and names the finished one; a
 * stone top that comes from stock on hand leaves the supplier's cut order. Invented kitchen run "Musterzeile".
 */

async function loadRun(page: Page): Promise<void> {
  await page.evaluate(() => {
    const p = (id: string, name: string, materialId: string, width: number, height: number, depth: number, x: number) =>
      ({ id, name, width, height, depth, position: { x, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, materialId, color: '#d2b48c' })
    window.__projectStore.getState().loadProject({
      id: 'p-run', name: 'Musterzeile', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
      assemblies: [{ id: 'a', name: 'Zeile', visible: true, joints: [], boards: [
        p('platte', 'Arbeitsplatte', 'granit', 1200, 30, 600, 0),
        p('l1', 'Leiste 1', 'fichte', 45, 45, 1480, 2000), p('l2', 'Leiste 2', 'fichte', 45, 45, 1480, 2100)] }]
    })
  })
}

test('battens bought rough are ordered at their raw section; a stone top from stock is not ordered', async ({ page }) => {
  await bootWithSample(page)
  await loadRun(page)

  await page.evaluate(() => window.__uiStore.getState().setShowOrderListPanel(true))
  const order = page.getByRole('dialog', { name: 'Bestellliste' })
  // as planned: bars of the finished section, the stone top in the supplier's cut order
  await expect(order.getByTestId('order-line-bar')).toContainText('× 45 × 45 mm')
  await expect(order.getByTestId('order-line-supplier')).toContainText('Granit')
  await page.keyboard.press('Escape')

  // the spruce is bought rough: 5 mm on the section, 30 mm per piece
  await page.evaluate(() => window.__uiStore.getState().setShowMaterialsPanel(true))
  const materials = page.getByRole('dialog', { name: 'Materialien' })
  // the lines of how a material is bought show when the project states it; else one control per row opens them (MaterialsPanel)
  await materials.getByTestId('material-row-fichte').getByTestId('material-supply').click()
  const spruce = materials.getByTestId('stock-fichte')
  await spruce.getByTestId('stock-edit').click()
  const kinds = spruce.getByRole('combobox')
  const count = await kinds.count()
  let bar = -1
  for (let i = 0; i < count; i++) if (await kinds.nth(i).inputValue() === 'bar') bar = i
  expect(bar, 'spruce comes as bars by its category').toBeGreaterThanOrEqual(0)
  await spruce.getByRole('textbox', { name: `Hobelzugabe von Bezugsform ${bar + 1}` }).fill('5')
  await spruce.getByRole('textbox', { name: `Längenzugabe je Stück von Bezugsform ${bar + 1}` }).fill('30')
  await spruce.getByTestId('stock-save').click()
  await expect(spruce.getByTestId('stock-summary')).toContainText('Hobelzugabe 5 mm')
  const stock = await page.evaluate(() => window.__projectStore.getState().project.materialStock!.fichte)
  expect(stock.find((f) => f.kind === 'bar')).toMatchObject({ allowanceMm: 5, lengthAllowanceMm: 30 })
  await page.keyboard.press('Escape')

  // the stone top comes from stock on hand
  await selectBoard(page, 'a', 'platte')
  // not said yet: the field waits under "+ N more" (decision 0251)
  await showAllCardFields(page)
  await page.getByTestId('part-origin').getByRole('combobox', { name: 'Herkunft' }).selectOption('stock')

  await page.evaluate(() => window.__uiStore.getState().setShowOrderListPanel(true))
  await expect(order.getByTestId('order-line-bar')).toContainText('× 50 × 50 mm')
  await expect(order.getByTestId('order-line-bar')).toContainText('roh; fertig 45 × 45 mm, Hobelzugabe 5 mm, je Stück + 30 mm')
  await expect(order.getByTestId('order-line-supplier')).toHaveCount(0)
  await expect(order.getByTestId('order-line-stock')).toContainText('Granit')
  await expect(order.getByTestId('order-line-stock')).toContainText('Teil 1200 × 600 × 30 mm')
  await expect(order).toContainText('der Werkstoff wird nicht bestellt')
  await expect(order).toContainText('Stangenware mit Hobelzugabe')
  await page.keyboard.press('Escape')

  // the bar plan, an output of its own (decision 0383), says what the bars are bought and cut at
  await page.evaluate(() => window.__uiStore.getState().setShowBarPlanPanel(true))
  const bars = page.getByRole('dialog', { name: 'Stangenplan' })
  await expect(bars).toContainText('roh 50 × 50 mm (Hobelzugabe 5 mm), je Stück 30 mm länger abgelängt')
})
