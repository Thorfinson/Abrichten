import { test, expect, type Page } from '@playwright/test'
import { bootWithSample } from './helpers'

/**
 * The statics overview, level 1 of the statics view (decision 0082), as the UI review of 2026-11-29 asked for it
 * (5.1; decision 0293), on the sample cabinet with its loose shelf laid in without the shelf pins it has:
 *  - it is a dialog like every other (components/ui/Dialog): focus stays in it, the shared ×, closed with a secondary
 *    button (it is read-only); levels 2 and 3 keep their docked panel with the same ×;
 *  - the crumbs show what can be reached: only "1 Hält es?" at level 1, all three once a part is chosen.
 */

const open = (page: Page) => page.evaluate(() => window.__uiStore.getState().setShowStaticSummary(true))
const row = (page: Page, id: string) => page.getByTestId('static-row').and(page.locator(`[data-board-id="${id}"]`))
const focusPanel = (page: Page) => page.getByTestId('static-focus')
/** The sample with its loose shelf laid in without the shelf pins it has: nothing holds it */
async function bootWithLooseShelf(page: Page): Promise<void> {
  await bootWithSample(page)
  await page.evaluate(() => window.__projectStore.getState().updateBoard('asm-1', 'b-einlegeboden', { hardware: [] }))
}
const focusInDialog = (page: Page) => page.evaluate(() => !!document.activeElement?.closest('[role="dialog"][aria-modal="true"]'))

test('level 1 is a dialog like every other: focus stays in it, the shared ×, closed with a secondary button', async ({ page }) => {
  await bootWithLooseShelf(page)
  await open(page)
  const dialog = page.getByRole('dialog', { name: 'Statik-Übersicht' })
  await expect(dialog.getByTestId('static-answer')).toBeVisible()
  await expect(dialog).toHaveAttribute('aria-modal', 'true')
  // Tab and Shift+Tab go round inside it, never to the window behind (it said aria-modal without holding the focus)
  for (let i = 0; i < 30; i++) {
    await page.keyboard.press('Tab')
    expect(await focusInDialog(page), `Tab ${i + 1}`).toBe(true)
  }
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press('Shift+Tab')
    expect(await focusInDialog(page), `Shift+Tab ${i + 1}`).toBe(true)
  }
  // the × of every dialog, and a secondary "Schließen" in the footer (it was a primary blue button)
  const closes = dialog.getByRole('button', { name: 'Schließen', exact: true })
  await expect(closes).toHaveCount(2)
  await expect(closes.first()).toHaveClass(/h-7 w-7/)
  await expect(closes.last()).toHaveClass(/bg-chrome-surface/)
  await expect(closes.last()).not.toHaveClass(/bg-action/)
  await closes.last().click()
  await expect(dialog).toHaveCount(0)
  expect(await page.evaluate(() => window.__uiStore.getState().showStaticSummary)).toBe(false)
})

test('the crumbs show what can be reached: only "1 Hält es?" at level 1, all three once a part is chosen', async ({ page }) => {
  await bootWithLooseShelf(page)
  await open(page)
  await expect(page.getByTestId('static-crumb-1')).toHaveText('1 Hält es?')
  await expect(page.getByTestId('static-crumb-1')).toHaveAttribute('aria-current', 'step')
  // no greyed-out levels ahead, as in a locked wizard
  await expect(page.getByTestId('static-crumb-2')).toHaveCount(0)
  await expect(page.getByTestId('static-crumb-3')).toHaveCount(0)
  await row(page, 'b-einlegeboden').click()
  await expect(focusPanel(page)).toHaveAttribute('data-level', '2')
  await expect(page.getByTestId('static-crumb-1')).toBeEnabled()
  await expect(page.getByTestId('static-crumb-2')).toHaveAttribute('aria-current', 'step')
  await expect(page.getByTestId('static-crumb-3')).toBeEnabled()
  await page.getByTestId('static-crumb-3').click()
  await expect(focusPanel(page)).toHaveAttribute('data-level', '3')
  // the docked levels keep their place beside the model, with the × of every dialog
  const close = focusPanel(page).getByRole('button', { name: 'Schließen', exact: true })
  await expect(close).toHaveClass(/h-7 w-7/)
  await expect(close).toHaveClass(/focus-visible:ring-2/)
  await close.click()
  await expect(focusPanel(page)).toHaveCount(0)
  expect(await page.evaluate(() => window.__uiStore.getState().showStaticSummary)).toBe(false)
})
