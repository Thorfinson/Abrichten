import { test, expect, type Locator, type Page } from '@playwright/test'
import { bootWithSample } from './helpers'

/**
 * The workshop settings change in the manufacturing workspace (decision 0320): the sheet layout's fields are live there,
 * the order list's read-only line shows the new sheet at once, and a change after a release makes the outputs a draft
 * again — the band says so without a reload, the column's release card names the workshop settings. The rest of the
 * design stays read only, releasing too, and its hint names the manufacturing workspace, not the assembly. In the
 * assembly workspace the fields stay greyed. In the manufacturing workspace the outputs are docked beside the model,
 * regions and no dialogs (decision 0328). Invented shelf "Musterregal", released first through the store.
 */

async function loadMusterregal(page: Page): Promise<void> {
  await page.evaluate(() => {
    const b = (id: string, name: string, x: number, width: number, height: number, depth: number) =>
      ({ id, name, width, height, depth, position: { x, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', color: '#d2b48c' })
    window.__projectStore.getState().loadProject({
      id: 'p-musterregal', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
      assemblies: [{ id: 'regal', name: 'Regal', visible: true, joints: [], boards: [
        b('links', 'Seite links', 0, 18, 700, 300), b('rechts', 'Seite rechts', 582, 18, 700, 300),
        b('boden', 'Boden', 18, 564, 18, 300), b('fach', 'Fachboden', 18, 564, 18, 280)] }]
    })
  })
}
/** A docked output closes with the × of its header */
const closeOutput = (pane: Locator) => pane.getByTestId('output-close').click()

test('in the manufacturing workspace the sheet layout changes the workshop settings; a release then no longer holds', async ({ page }) => {
  await bootWithSample(page)
  await loadMusterregal(page)
  await page.evaluate(() => window.__projectStore.getState().setReleased(true))
  await page.getByTestId('workspace-manufacturing').click()
  const band = page.getByTestId('manufacturing-release')
  await expect(band).toHaveAttribute('data-state', 'released')
  const column = page.getByTestId('manufacturing-column')

  // the sheet layout, opened from the column: its fields are live, with no read-only hint
  await column.getByTestId('manufacturing-out-nesting').click()
  const nesting = page.getByRole('region', { name: /Plattenbelegung|Sheet layout/ })
  await expect(nesting.getByTestId('nesting-preview').locator('svg')).toBeVisible()
  const width = nesting.getByLabel(/Plattenbreite|Sheet Width/i)
  await expect(width).toBeEnabled()
  await expect(nesting.getByTestId('workshop-saved')).not.toContainText(/nur zum Lesen|Read only/)
  await width.fill('2500')
  await width.press('Enter')
  await expect.poll(() => page.evaluate(() => window.__projectStore.getState().project.workshopSettings)).toEqual({ sheetWidthMm: 2500 })
  await expect(nesting).toContainText(/2500 × 2070 mm/)
  // the release no longer holds, and says why — in the dialog's mark and, at once, in the band and the column
  await expect(nesting.getByTestId('release-mark')).toHaveAttribute('data-state', 'void')
  await expect(nesting.getByTestId('release-changes')).toContainText('Werkstatt-Einstellungen (Platte, Stab)')
  await expect(band).toHaveAttribute('data-state', 'void')
  await expect(band).toContainText('Entwurf – nicht freigegeben')
  await expect(column.getByTestId('manufacturing-release-card')).toContainText('Seit der Freigabe geändert: Werkstatt-Einstellungen (Platte, Stab)')
  await closeOutput(nesting)

  // the order list's one line shows the new sheet, and its "ändern" opens the sheet layout, where the fields work
  await column.getByTestId('manufacturing-out-order').click()
  const order = page.getByRole('region', { name: /Bestellliste|Order List/ })
  await expect(order.getByTestId('workshop-line')).toContainText('Platte 2500 × 2070 mm')
  await expect(order.getByTestId('order-section-sheet')).toContainText(/2500 × 2070/)
  await order.getByTestId('workshop-change').click()
  await expect(order).toHaveCount(0)
  await expect(nesting).toBeVisible()
  await expect(nesting.getByLabel(/Plattenbreite|Sheet Width/i)).toBeEnabled()
  await closeOutput(nesting)

  // the rest of the design stays read only here: a part does not change, and releasing waits for the design workspace,
  // with a hint that names this workspace
  await page.evaluate(() => window.__projectStore.getState().updateBoard('regal', 'boden', { width: 500 }))
  expect(await page.evaluate(() => window.__projectStore.getState().project.assemblies[0].boards[2].width)).toBe(564)
  await column.getByTestId('manufacturing-open-release').click()
  const locked = page.getByTestId('release-locked')
  await expect(locked).toHaveText(/^In der Fertigung nur zum Lesen – ändern im Entwurf \((Ctrl\+1|⌘1)\)$/)
  await expect(locked).not.toContainText(/Montage|assembly/i)
  await expect(page.getByTestId('release-start')).toBeDisabled()
  await page.keyboard.press('Escape')
  await expect(locked).toHaveCount(0)
})

test('in the assembly workspace the sheet layout\'s fields stay greyed, with the assembly workspace\'s hint', async ({ page }) => {
  await bootWithSample(page)
  await loadMusterregal(page)
  await page.evaluate(() => window.__uiStore.getState().setWorkspace('assembly'))
  await page.evaluate(() => window.__uiStore.getState().setShowNestingPanel(true))
  const nesting = page.getByRole('dialog', { name: /Plattenbelegung|Sheet layout/ })
  await expect(nesting.getByLabel(/Plattenbreite|Sheet Width/i)).toBeDisabled()
  await expect(nesting.getByTestId('workshop-saved')).toHaveText(/^In der Montage nur zum Lesen – ändern im Entwurf \((Ctrl\+1|⌘1)\)$/)
  await page.evaluate(() => window.__projectStore.getState().setWorkshopSettings({ sheetWidthMm: 2500 }))
  expect(await page.evaluate(() => window.__projectStore.getState().project.workshopSettings)).toBeUndefined()
})
