import { test, expect } from '@playwright/test'
import { bootWithSample } from './helpers'

/**
 * The design system of the window (UI review 2026-11-29, 7; decisions 0296–0299): text can be copied where it is
 * read — the tables, the dialogs —, while the strips that take clicks and drags keep selection off.
 */
test('a table cell can be selected and copied; the toolbar, the view tabs and the canvas cannot', async ({ page }) => {
  await bootWithSample(page)
  const userSelect = (selector: string) => page.locator(selector).first().evaluate((el) => getComputedStyle(el).userSelect)
  expect(await userSelect('[data-testid="toolbar"]')).toBe('none')
  expect(await userSelect('[role="tablist"]')).toBe('none')
  expect(await userSelect('[data-canvas-area] canvas')).toBe('none')
  // the root colour is the chrome's (a text without its own colour was the light theme's dark grey)
  expect(await page.locator('#root > div').first().evaluate((el) => getComputedStyle(el).color)).toBe('rgb(244, 244, 245)')

  await page.evaluate(() => window.__uiStore.getState().setShowCuttingList(true))
  const cell = page.getByRole('dialog').locator('td').filter({ hasText: /[A-Za-zÄÖÜäöü]{3}/ }).first()
  await expect(cell).toBeVisible()
  expect(await cell.evaluate((el) => getComputedStyle(el).userSelect)).not.toBe('none')
  await cell.click({ clickCount: 3 })
  expect((await page.evaluate(() => window.getSelection()?.toString() ?? '')).trim().length).toBeGreaterThan(0)
})
