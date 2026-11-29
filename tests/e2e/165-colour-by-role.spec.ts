import { test, expect } from '@playwright/test'
import { bootWithSample } from './helpers'

/**
 * The model coloured by role (decision 0208): a box in the manufacturing workspace's band switches the 3D view to the colours
 * of the part roles and back, the command palette does the same in every workspace, and the project is not changed.
 */
test('the band of the manufacturing workspace and the command palette colour the model by role', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await bootWithSample(page)
  const updatedAt = await page.evaluate(() => window.__projectStore.getState().project.updatedAt)

  await page.evaluate(() => window.__uiStore.getState().setWorkspace('manufacturing'))
  const box = page.getByTestId('manufacturing-band').getByRole('checkbox', { name: 'Nach Bauteilart färben' })
  await expect(box).not.toBeChecked()
  await box.check()
  await expect(box).toBeChecked()
  expect(await page.evaluate(() => window.__uiStore.getState().colorByRole)).toBe(true)
  // the canvas keeps drawing, and the project is as it was
  await expect(page.locator('canvas').first()).toBeVisible()
  expect(await page.evaluate(() => window.__projectStore.getState().project.updatedAt)).toBe(updatedAt)

  // the command palette switches it back, here from the design workspace
  await page.evaluate(() => window.__uiStore.getState().setWorkspace('design'))
  await page.evaluate(() => window.__uiStore.getState().setShowCommandPalette(true))
  await page.getByPlaceholder('Werkzeuge, Rechner, Einstellungen …').fill('Bauteilart einf')
  await page.locator('#command-palette-list').getByText('Modell nach Bauteilart einfärben umschalten').click()
  await expect.poll(() => page.evaluate(() => window.__uiStore.getState().colorByRole)).toBe(false)
  expect(errors).toEqual([])
})
