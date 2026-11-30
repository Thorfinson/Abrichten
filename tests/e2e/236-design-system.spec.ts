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

test('the calculators are the one dialog: Tab stays inside, the close is the one ×, Esc closes', async ({ page }) => {
  await bootWithSample(page)
  for (const [setter, name] of [['setShowDrawerCalcPanel', /Schubladen|Drawer/], ['setShowHingeCalcPanel', /Scharnier|Hinge/]] as const) {
    await page.evaluate((s) => (window.__uiStore.getState() as any)[s](true), setter)
    const dialog = page.getByRole('dialog', { name })
    await expect(dialog).toBeVisible()
    // focus moves in and Tab never walks into the window behind
    for (let i = 0; i < 25; i++) {
      await page.keyboard.press('Tab')
      expect(await dialog.evaluate((d) => d.contains(document.activeElement)), `${setter}: Tab ${i}`).toBe(true)
    }
    // one size of the four (sm 480, md 640, lg 900, xl 1180)
    expect([480, 640, 900, 1180]).toContain(Math.round((await dialog.boundingBox())!.width))
    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
  }
})
