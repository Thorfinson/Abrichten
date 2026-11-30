import { test, expect } from '@playwright/test'
import { bootWithSample } from './helpers'

/**
 * The shop drawings (decision 0271): the part picker and "one part per page" in a toolbar above the preview, so the
 * footer is one row of actions; the checkbox in the shared check style; one name in the dialog, its preview and the
 * binder (decision 0269). On the app's own sample cabinet at 1600 × 1000.
 */
test.use({ viewport: { width: 1600, height: 1000 } })

test('the choices above the preview, the footer one row, one name', async ({ page }) => {
  await bootWithSample(page)
  await page.evaluate(() => window.__uiStore.getState().setShowShopDrawingsPanel(true))
  const dialog = page.getByRole('dialog', { name: 'Werkstattzeichnungen' })
  await expect(dialog).toBeVisible()
  const toolbar = dialog.getByTestId('shop-drawings-toolbar')
  await expect(toolbar.getByTestId('shop-drawings-part')).toBeVisible()
  // the panel starts with the first part's sheet (decision 0333): "one part per page" belongs to the view of all parts
  await expect(toolbar.getByTestId('shop-drawings-sheets')).toHaveCount(0)
  await toolbar.getByTestId('shop-drawings-part').selectOption('')
  await expect(toolbar.getByTestId('shop-drawings-sheets')).toHaveClass(/accent-action/)
  // the footer holds the actions only, in one row
  const footer = dialog.locator(':scope > div').last()
  await expect(footer.getByTestId('shop-drawings-part')).toHaveCount(0)
  const height = await footer.evaluate((el) => el.getBoundingClientRect().height)
  expect(height, 'one row').toBeLessThan(64)
  await expect(footer.getByRole('button', { name: 'Als DXF exportieren' })).toBeVisible()
  // one name: the preview heads its drawings as the dialog is titled
  await expect(page.frameLocator('iframe[title="Vorschau der Werkstattzeichnungen"]').getByRole('heading', { name: 'Werkstattzeichnungen' })).toBeVisible()
  // one part chosen: "one part per page" is no choice then, the cutout editor is
  await toolbar.getByTestId('shop-drawings-part').selectOption({ index: 1 })
  await expect(toolbar.getByTestId('shop-drawings-sheets')).toHaveCount(0)
  await expect(toolbar.getByTestId('shop-edit-cutouts')).toBeVisible()
})
