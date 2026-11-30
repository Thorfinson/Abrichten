import { test, expect, type Page } from '@playwright/test'
import { bootWithSample } from './helpers'

/**
 * One set of workshop settings, kept in the project (decision 0265): edited in the sheet layout, shown in one line in the
 * cut list's bar plan, the order list and the workshop binder, whose "change" opens the sheet layout; the printed binder
 * lays out the sheet tuned on screen; the setting is saved with the project, a release holds it, and in the
 * assembly workspace it is read only (in the manufacturing workspace it changes, decision 0320, spec 260). On the app's
 * own sample cabinet.
 */

const ui = (page: Page, fn: string, on = true) => page.evaluate(([f, v]) => (window.__uiStore.getState() as any)[f](v), [fn, on] as const)

test.describe('Workshop settings', () => {
  test('tuned in the sheet layout, read by the order list and the binder, saved in the project', async ({ page }) => {
    await bootWithSample(page)
    await ui(page, 'setShowNestingPanel')
    const nesting = page.getByRole('dialog', { name: /Plattenbelegung|Sheet layout/ })
    await expect(nesting.getByTestId('nesting-preview').locator('svg')).toBeVisible()
    const width = nesting.getByLabel(/Plattenbreite|Sheet Width/i)
    await width.fill('2500')
    await width.press('Enter')
    await nesting.getByTestId('workshop-barStockMm').fill('3000')
    await nesting.getByTestId('workshop-barStockMm').press('Enter')
    // saved in the project, only what differs from the start values
    await expect.poll(() => page.evaluate(() => window.__projectStore.getState().project.workshopSettings)).toEqual({ sheetWidthMm: 2500, barStockMm: 3000 })
    await expect(nesting).toContainText(/2500 × 2070 mm/)
    // a value that is no number is not taken: the width that holds shows again
    await width.fill('')
    await width.press('Tab')
    await expect(width).toHaveValue('2500')
    await nesting.getByRole('button', { name: /^(Schließen|Close)$/ }).last().click()

    // the order list: one line, the sheets of the layout
    await ui(page, 'setShowOrderListPanel')
    const order = page.getByRole('dialog', { name: /Bestellliste|Order List/ })
    await expect(order.getByTestId('workshop-line')).toContainText(/Platte 2500 × 2070 mm · Schnittfuge 3 mm/)
    await expect(order.getByTestId('workshop-line')).toContainText(/Stange 3000 mm/)
    await expect(order.getByTestId('order-section-sheet')).toContainText(/2500 × 2070/)
    await expect(order.getByLabel(/Plattenbreite|Sheet Width/i)).toHaveCount(0)
    // "change" leaves the order list for the sheet layout
    await order.getByTestId('workshop-change').click()
    await expect(order).toHaveCount(0)
    await expect(nesting).toBeVisible()
    await nesting.getByRole('button', { name: /^(Schließen|Close)$/ }).last().click()

    // the binder lays out the same sheet, and has no sheet fields of its own
    await ui(page, 'setShowBinderPanel')
    const binder = page.getByRole('dialog', { name: 'Werkstattmappe' })
    await expect(binder.getByTestId('workshop-line')).toContainText(/Platte 2500 × 2070 mm/)
    await expect(binder.getByLabel(/Plattenbreite|Schnittfuge/)).toHaveCount(0)
    await expect(page.frameLocator('iframe[title="Vorschau der Werkstattmappe"]').locator('[data-section="nesting"]')).toContainText('Platte 2500 × 2070 mm, Schnittfuge 3 mm')
    await binder.getByRole('button', { name: /^(Schließen|Close)$/ }).last().click()

    // the cut list's bar plan says the bar length in its line
    await ui(page, 'setShowCuttingList')
    const cut = page.getByRole('dialog', { name: /Zuschnittliste|Cutting List/ })
    const plan = cut.getByTestId('bar-plan')
    if (await plan.count()) await expect(plan.getByTestId('workshop-line')).toContainText(/Stange 3000 mm/)
  })

  test('a release holds them, and the assembly workspace reads them only', async ({ page }) => {
    await bootWithSample(page)
    await page.evaluate(() => window.__projectStore.getState().setReleased(true))
    await ui(page, 'setShowNestingPanel')
    const nesting = page.getByRole('dialog', { name: /Plattenbelegung|Sheet layout/ })
    await expect(nesting.getByTestId('release-mark')).toHaveAttribute('data-state', 'released')
    const kerf = nesting.getByLabel(/^(Schnittfuge \(mm\)|Kerf \(mm\))$/).first()
    await kerf.fill('4')
    await kerf.press('Enter')
    // a change of the settings voids the release and is named
    await expect(nesting.getByTestId('release-mark')).toHaveAttribute('data-state', 'void')
    await expect(nesting.getByTestId('release-changes')).toContainText(/Werkstatt-Einstellungen|workshop settings/)
    await nesting.getByRole('button', { name: /^(Schließen|Close)$/ }).last().click()

    // in the assembly workspace the fields are greyed and the store refuses a change
    await page.evaluate(() => window.__uiStore.getState().setWorkspace('assembly'))
    await ui(page, 'setShowNestingPanel')
    await expect(nesting.getByLabel(/Plattenbreite|Sheet Width/i)).toBeDisabled()
    await page.evaluate(() => window.__projectStore.getState().setWorkshopSettings({ sheetWidthMm: 1000 }))
    expect(await page.evaluate(() => window.__projectStore.getState().project.workshopSettings)).toEqual({ sheetKerfMm: 4 })
  })
})
