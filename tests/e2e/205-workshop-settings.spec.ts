import { test, expect, type Page } from '@playwright/test'
import { bootWithSample } from './helpers'

/**
 * One set of workshop settings, kept in the project (decision 0265): the sheet edited in the sheet layout and the bars
 * in the bar plan (decision 0383), shown in one line in the order list and the workshop binder, where each half's
 * "change" opens its place; the printed binder lays out the sheet tuned on screen; the setting is saved with the
 * project, a release holds it, and in the assembly workspace it is read only (in the manufacturing workspace it
 * changes, decision 0320, spec 260). On the app's own sample cabinet.
 */

const ui = (page: Page, fn: string, on = true) => page.evaluate(([f, v]) => (window.__uiStore.getState() as any)[f](v), [fn, on] as const)

test.describe('Workshop settings', () => {
  test('the sheet tuned in the sheet layout, the bars in the bar plan, read by the order list and the binder, saved in the project', async ({ page }) => {
    await bootWithSample(page)
    await ui(page, 'setShowNestingPanel')
    const nesting = page.getByRole('dialog', { name: /Plattenbelegung|Sheet layout/ })
    await expect(nesting.getByTestId('nesting-preview').locator('svg')).toBeVisible()
    const width = nesting.getByLabel(/Plattenbreite|Sheet Width/i)
    await width.fill('2500')
    await width.press('Enter')
    // the sheet layout holds the sheet only: the bars are edited where the bar plan is read (decision 0383)
    await expect(nesting.getByTestId('workshop-barStockMm')).toHaveCount(0)
    await expect(nesting.getByTestId('workshop-saved')).not.toContainText(/Stangenplan|bar plan/)
    await expect(nesting).toContainText(/2500 × 2070 mm/)
    // a value that is no number is not taken: the width that holds shows again
    await width.fill('')
    await width.press('Tab')
    await expect(width).toHaveValue('2500')
    await nesting.getByRole('button', { name: /^(Schließen|Close)$/ }).last().click()

    // the bar plan: the bar's length, kerf and trim, and no sheet field
    await ui(page, 'setShowBarPlanPanel')
    const bars = page.getByRole('dialog', { name: /Stangenplan|Bar plan/ })
    await expect(bars.getByLabel(/Plattenbreite|Sheet Width/i)).toHaveCount(0)
    await expect(bars.getByTestId('workshop-saved')).toContainText(/Stangenplan, Bestellliste und Werkstattmappe|The bar plan, the order list and the workshop binder/)
    await bars.getByTestId('workshop-barStockMm').fill('3000')
    await bars.getByTestId('workshop-barStockMm').press('Enter')
    // saved in the project, only what differs from the start values
    await expect.poll(() => page.evaluate(() => window.__projectStore.getState().project.workshopSettings)).toEqual({ sheetWidthMm: 2500, barStockMm: 3000 })
    await bars.getByRole('button', { name: /^(Schließen|Close)$/ }).last().click()

    // the order list: one line, the sheets of the layout
    await ui(page, 'setShowOrderListPanel')
    const order = page.getByRole('dialog', { name: /Bestellliste|Order List/ })
    await expect(order.getByTestId('workshop-line')).toContainText(/Platte 2500 × 2070 mm · Schnittfuge 3 mm/)
    await expect(order.getByTestId('workshop-line')).toContainText(/Stange 3000 mm/)
    await expect(order.getByTestId('order-section-sheet')).toContainText(/2500 × 2070/)
    await expect(order.getByLabel(/Plattenbreite|Sheet Width/i)).toHaveCount(0)
    // the sheet's "change" leaves the order list for the sheet layout, the bars' for the bar plan
    await order.getByTestId('workshop-change').click()
    await expect(order).toHaveCount(0)
    await expect(nesting).toBeVisible()
    await nesting.getByRole('button', { name: /^(Schließen|Close)$/ }).last().click()
    await ui(page, 'setShowOrderListPanel')
    await order.getByTestId('workshop-change-bars').click()
    await expect(order).toHaveCount(0)
    await expect(bars).toBeVisible()
    await expect(bars.getByTestId('workshop-barStockMm')).toHaveValue('3000')
    await bars.getByRole('button', { name: /^(Schließen|Close)$/ }).last().click()

    // the binder lays out the same sheet, and has no sheet fields of its own
    await ui(page, 'setShowBinderPanel')
    const binder = page.getByRole('dialog', { name: 'Werkstattmappe' })
    await expect(binder.getByTestId('workshop-line')).toContainText(/Platte 2500 × 2070 mm/)
    await expect(binder.getByLabel(/Plattenbreite|Schnittfuge/)).toHaveCount(0)
    await expect(page.frameLocator('iframe[title="Vorschau der Werkstattmappe"]').locator('[data-section="nesting"]')).toContainText('Platte 2500 × 2070 mm, Schnittfuge 3 mm')
    await expect(binder.getByTestId('workshop-line')).toContainText(/Stange 3000 mm/)
    await binder.getByRole('button', { name: /^(Schließen|Close)$/ }).last().click()

    // the cut list holds no bar plan and no line of the bars any more
    await ui(page, 'setShowCuttingList')
    const cut = page.getByRole('dialog', { name: /Zuschnittliste|Cutting List/ })
    await expect(cut.getByTestId('cut-table')).toBeVisible()
    await expect(cut.getByTestId('bar-plan')).toHaveCount(0)
    await expect(cut.getByTestId('workshop-line')).toHaveCount(0)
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
