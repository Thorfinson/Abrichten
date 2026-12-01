import { test, expect, type Page } from '@playwright/test'
import { bootWithSample, selectBoard, showAllCardFields } from './helpers'

/**
 * Stock forms per material and where a part comes from (decisions 0134, 0135): a stone top is the supplier's cut by
 * its category, never part of a sheet; chipboard gets its own sheet size in the materials panel and is nested on it;
 * a part from stock on hand is listed apart in the order list, which groups by where the parts come from.
 * Invented kitchen run "Musterzeile".
 */

async function loadRun(page: Page): Promise<void> {
  await page.evaluate(() => {
    const p = (id: string, name: string, materialId: string, width: number, height: number, depth: number) =>
      ({ id, name, width, height, depth, position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, materialId, color: '#d2b48c' })
    window.__projectStore.getState().loadProject({
      id: 'p-run', name: 'Musterzeile', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
      assemblies: [{ id: 'a', name: 'Zeile', visible: true, joints: [], boards: [
        p('platte', 'Arbeitsplatte', 'granit', 1200, 30, 600), p('boden', 'Boden', 'spanplatte', 800, 18, 560), p('fach', 'Fachboden', 'spanplatte', 800, 18, 500)] }]
    })
  })
}

test('stone is a supplier cut; chipboard on its own sheet size; stock on hand apart, grouped by origin', async ({ page }) => {
  await bootWithSample(page)
  await loadRun(page)

  // the materials panel: granite by its category, chipboard given its own sheet size
  await page.evaluate(() => window.__uiStore.getState().setShowMaterialsPanel(true))
  const materials = page.getByRole('dialog', { name: 'Materialien' })
  // the lines of how a material is bought show when the project states it; else one control per row opens them (MaterialsPanel)
  for (const id of ['granit', 'spanplatte']) await materials.getByTestId(`material-row-${id}`).getByTestId('material-supply').click()
  await expect(materials.getByTestId('stock-granit').getByTestId('stock-summary')).toHaveText('Bezugsform nach Kategorie: Zuschnitt beim Lieferanten')
  const chip = materials.getByTestId('stock-spanplatte')
  await chip.getByTestId('stock-edit').click()
  await chip.getByRole('textbox', { name: /Plattenlänge .* von Bezugsform 1/ }).fill('2500')
  await chip.getByRole('textbox', { name: 'Plattenbreite von Bezugsform 1' }).fill('1250')
  await chip.getByTestId('stock-save').click()
  await expect(chip.getByTestId('stock-summary')).toHaveText('Bezugsform: Platten 2500 × 1250 mm')
  expect(await page.evaluate(() => window.__projectStore.getState().project.materialStock)).toEqual({ spanplatte: [{ kind: 'sheet', lengthMm: 2500, widthMm: 1250 }] })
  await page.keyboard.press('Escape')

  // the sheet layout: the chipboard on its 2500 × 1250 sheet, the stone top named as the supplier's
  await page.evaluate(() => window.__uiStore.getState().setShowNestingPanel(true))
  const nesting = page.getByRole('dialog', { name: 'Plattenbelegung' })
  // one folded line with its count, which opens to the part (decision 0394; it was a paragraph of names)
  await expect(nesting.getByTestId('nesting-left-out-supplierCut-toggle')).toHaveText(/^Zuschnitt beim Lieferanten: 1\s*›$/)
  await expect(nesting.getByTestId('nesting-left-out-supplierCut')).toHaveAttribute('title', '1 Teil vom Lieferanten zugeschnitten, in der Bestellliste')
  await nesting.getByTestId('nesting-left-out-supplierCut-toggle').click()
  await expect(nesting.getByTestId('nesting-left-out-supplierCut').getByTestId('nesting-left-out-part')).toContainText('Arbeitsplatte')
  await expect(nesting).toContainText('2500 × 1250')
  await page.keyboard.press('Escape')

  // the shelf comes from stock on hand
  await selectBoard(page, 'a', 'fach')
  // not said yet: the field waits under "+ N more" (decision 0251)
  await showAllCardFields(page)
  await page.getByTestId('part-origin').getByRole('combobox', { name: 'Herkunft' }).selectOption('stock')

  await page.evaluate(() => window.__uiStore.getState().setShowOrderListPanel(true))
  const order = page.getByRole('dialog', { name: 'Bestellliste' })
  await expect(order.getByTestId('order-line-supplier')).toContainText('Granit')
  await expect(order.getByTestId('order-line-supplier')).toContainText('Teil 1200 × 600 × 30 mm')
  await expect(order.getByTestId('order-line-stock')).toContainText('aus Lager')
  await expect(order.getByTestId('order-line-sheet')).toContainText('Platte 2500 × 1250 × 18 mm')
  await order.getByTestId('order-group-by').selectOption('origin')
  await expect(order.getByTestId('order-section-stock')).toBeVisible()
  await expect(order.getByTestId('order-section-purchase')).toBeVisible()
  await expect(order.getByTestId('order-section-supplier')).toBeVisible()
})
