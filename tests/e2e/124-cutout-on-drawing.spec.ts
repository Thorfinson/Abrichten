import { test, expect, type Page } from '@playwright/test'
import { bootWithSample } from './helpers'

/**
 * Edit cutouts on the part drawing (decision 0158): in the shop drawings, one part chosen, its drawing shows the
 * outline and holes as the DXF cuts them; a hole is dragged to a new place (one change when let go) and keeps the edge
 * it is measured from; its distance typed below moves it there. Invented shelf "Musterregal" with a cable hole.
 */

async function loadShelf(page: Page): Promise<void> {
  await page.evaluate(() => {
    window.__projectStore.getState().loadProject({
      id: 'p-draw', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
      assemblies: [{ id: 'a', name: 'Regal', visible: true, joints: [], boards: [
        { id: 'fach', name: 'Fachboden', width: 600, height: 18, depth: 300, position: { x: 0, y: 300, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', color: '#d2b48c',
          cutouts: [{ id: 'kabel', x: 100, z: 100, width: 80, depth: 60, uFrom: 'max' }] }
      ] }]
    })
  })
}

test('drag a hole on the part drawing: it moves on the part and keeps its reference edge; typing its distance places it', async ({ page }) => {
  await bootWithSample(page)
  await loadShelf(page)
  await page.evaluate(() => window.__uiStore.getState().setShowShopDrawingsPanel(true))
  const dialog = page.getByRole('dialog', { name: 'Werkstattzeichnung' })
  await dialog.getByTestId('shop-drawings-part').selectOption('fach')
  await dialog.getByTestId('shop-edit-cutouts').click()
  const drawing = dialog.getByTestId('cutout-drawing')
  await expect(drawing.getByTestId('drawing-outline')).toBeVisible()
  const hole = drawing.getByTestId('drawing-cutout-1')
  const box = (await hole.boundingBox())!
  const outline = (await drawing.getByTestId('drawing-outline').boundingBox())!
  // the part is 600 mm wide on the drawing: px per mm
  const scale = outline.width / 600
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width / 2 - 50 * scale, box.y + box.height / 2, { steps: 5 })
  await page.mouse.up()
  const moved = await page.evaluate(() => window.__projectStore.getState().project.assemblies[0].boards[0].cutouts[0])
  // 50 mm to the left: 50 mm further from the right edge it is measured from
  expect(moved.uFrom).toBe('max')
  expect(Math.round(moved.x)).toBeGreaterThanOrEqual(148)
  expect(Math.round(moved.x)).toBeLessThanOrEqual(152)
  expect(moved.z).toBe(100)
  // typed: 120 from the right
  await hole.click()
  await drawing.getByTestId('drawing-u').fill('120')
  await drawing.getByTestId('drawing-u').press('Enter')
  expect(await page.evaluate(() => window.__projectStore.getState().project.assemblies[0].boards[0].cutouts[0].x)).toBe(120)
  // one undo step per change (the shop drawings closed first: under a panel the shortcuts wait)
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await page.keyboard.press('Control+z')
  expect(Math.round(await page.evaluate(() => window.__projectStore.getState().project.assemblies[0].boards[0].cutouts[0].x))).toBeGreaterThanOrEqual(148)
})
