import { test, expect } from '@playwright/test'
import { bootWithSample } from './helpers'

/**
 * The workshop binder's dialog as every output dialog (decision 0269): the release mark and the way to the release gate
 * in its bar; the sections by the one name of each document (the dialog's title key); "nur dieser", "Alle" and "Keine"
 * as real buttons; the workshop settings as one line (decision 0265). On the app's own sample cabinet.
 */
test('the release mark in the bar, one name per section, real buttons', async ({ page }) => {
  await bootWithSample(page)
  await page.evaluate(() => window.__uiStore.getState().setShowBinderPanel(true))
  const binder = page.getByRole('dialog', { name: 'Werkstattmappe' })
  const mark = binder.getByTestId('release-mark')
  await expect(mark).toHaveAttribute('data-state', 'draft')
  await expect(mark).toContainText('Entwurf – nicht freigegeben')

  // the sections say the documents' own names, the same as their dialogs
  const options = binder.getByTestId('binder-options')
  for (const name of ['Zuschnittliste', 'Plattenbelegung', 'Stangenplan', 'Werkstattzeichnungen', 'Bohrliste', 'Bestellliste', 'Plansatz']) {
    await expect(options.getByRole('checkbox', { name })).toBeVisible()
  }
  await expect(options).not.toContainText('Teilzeichnungen')
  const preview = page.frameLocator('iframe[title="Vorschau der Werkstattmappe"]')
  await expect(preview.locator('[data-section="drawings"] h1')).toHaveText('Werkstattzeichnungen')
  await expect(preview.locator('[data-section="drillings"] h1')).toHaveText('Bohrliste')
  await expect(preview.locator('[data-section="orderList"] h1')).toHaveText('Bestellliste')

  // real buttons: one section alone, none, all
  await options.getByRole('button', { name: 'Werkstattzeichnungen: nur dieser' }).click()
  await expect(options.getByRole('checkbox', { name: 'Werkstattzeichnungen' })).toBeChecked()
  await expect(options.getByRole('checkbox', { name: 'Bohrliste' })).not.toBeChecked()
  await options.getByRole('button', { name: 'Keine', exact: true }).click()
  await expect(binder.getByRole('button', { name: 'Mappe drucken' })).toBeDisabled()
  await options.getByRole('button', { name: 'Alle', exact: true }).click()
  await expect(options.getByRole('checkbox', { name: 'Etiketten', exact: false }).first()).toBeChecked()

  // the way to the release gate, as from every other output
  await mark.getByTestId('release-open').click()
  await expect(page.getByRole('dialog', { name: /Freigabe|Release/ })).toBeVisible()
})
