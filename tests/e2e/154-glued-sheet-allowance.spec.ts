import { test, expect, type Page } from '@playwright/test'
import { bootWithSample } from './helpers'

/**
 * A planing allowance for boards cut from glued sheets (decision 0205): the beech of four boards gets a glued sheet of
 * its own size with an allowance on the thickness and per part, typed with its stock form; the sheet layout then lays
 * the rough parts out and says so, and the order list orders the raw thickness and names the finished one. Invented
 * shelf unit "Musterregal".
 */

async function loadBoards(page: Page): Promise<void> {
  await page.evaluate(() => {
    const b = (n: number) => ({ id: `b${n}`, name: `Brett ${n}`, width: 990, height: 18, depth: 290, position: { x: 0, y: n * 40, z: 0 }, rotation: { x: 0, y: 0, z: 0 },
      materialId: 'buche', color: '#c8a070' })
    window.__projectStore.getState().loadProject({
      id: 'p-regal', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
      materialStock: { buche: [{ kind: 'sheet', lengthMm: 2000, widthMm: 600 }] },
      assemblies: [{ id: 'a', name: 'Regal', visible: true, joints: [], boards: [1, 2, 3, 4].map(b) }]
    })
  })
}

test('a glued sheet planed to thickness: the layout lays the rough parts out, the order names raw and finished', async ({ page }) => {
  await bootWithSample(page)
  await loadBoards(page)

  // at the finished size the four boards fit one sheet of 18 mm
  await page.evaluate(() => window.__uiStore.getState().setShowOrderListPanel(true))
  const order = page.getByRole('dialog', { name: 'Bestellliste' })
  const sheets = order.getByTestId('order-line-sheet')
  // the quantity by its column: the article number column, empty in every line, is left out on the screen (decision 0267)
  await expect(sheets.locator('td[data-col="qty"]')).toHaveText('1')
  await expect(sheets).toContainText('Platte 2000 × 600 × 18 mm')
  await page.keyboard.press('Escape')

  // the beech is glued up 3 mm thicker, and each board cut out 10 mm longer and wider
  await page.evaluate(() => window.__uiStore.getState().setShowMaterialsPanel(true))
  const beech = page.getByRole('dialog', { name: 'Materialien' }).getByTestId('stock-buche')
  await beech.getByTestId('stock-edit').click()
  await beech.getByRole('textbox', { name: 'Hobelzugabe von Bezugsform 1' }).fill('3')
  await beech.getByRole('textbox', { name: 'Zugabe je Teil von Bezugsform 1' }).fill('10')
  await beech.getByTestId('stock-save').click()
  await expect(beech.getByTestId('stock-summary')).toContainText('Hobelzugabe 3 mm je Teil + 10 mm in Länge und Breite')
  expect(await page.evaluate(() => window.__projectStore.getState().project.materialStock!.buche)).toEqual([{ kind: 'sheet', lengthMm: 2000, widthMm: 600, allowanceMm: 3, lengthAllowanceMm: 10 }])
  await page.keyboard.press('Escape')

  // one rough board a sheet now: four sheets of 21 mm, the finished thickness named
  await page.evaluate(() => window.__uiStore.getState().setShowOrderListPanel(true))
  await expect(sheets.locator('td[data-col="qty"]')).toHaveText('4')
  await expect(sheets).toContainText('Platte 2000 × 600 × 21 mm')
  await expect(sheets).toContainText('roh; fertig 18 mm dick, Hobelzugabe 3 mm, je Teil + 10 mm in Länge und Breite')
  await expect(order.getByTestId('order-notes')).toContainText('Platten mit Hobelzugabe')
  await page.keyboard.press('Escape')

  await page.evaluate(() => window.__uiStore.getState().setShowNestingPanel(true))
  await expect(page.getByTestId('nesting-rough')).toContainText('Platte 21 mm dick, auf 18 mm gehobelt')
  await expect(page.getByTestId('nesting-rough')).toContainText('jedes Teil liegt 10 mm länger und breiter')
})
