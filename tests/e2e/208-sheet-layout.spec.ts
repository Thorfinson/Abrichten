import { test, expect } from '@playwright/test'
import { bootWithSample } from './helpers'

/**
 * The sheet layout (decision 0268): the yield and the waste are figures in neutral text, never the critical red; the
 * one-sheet export says that it writes the sheet shown, and printing every sheet is the main action; the draft mark
 * stands once on the screen. On the app's own sample cabinet.
 */
test('neutral figures, the shown sheet as SVG, every sheet in one print, the mark once', async ({ page }) => {
  await bootWithSample(page)
  await page.evaluate(() => {
    const w = window as any
    w.__printed = []
    const desc = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, 'contentWindow')!
    Object.defineProperty(HTMLIFrameElement.prototype, 'contentWindow', {
      configurable: true,
      get() { const win = desc.get!.call(this); if (win && this.getAttribute('sandbox') !== '') win.print = () => w.__printed.push(win.document.documentElement.outerHTML); return win }
    })
  })
  await page.evaluate(() => window.__uiStore.getState().setShowNestingPanel(true))
  const nesting = page.getByRole('dialog', { name: /Plattenbelegung|Sheet layout/ })
  await expect(nesting.getByTestId('nesting-preview').locator('svg')).toBeVisible()

  // the yield: a figure in the reader's numbers, in no state colour
  const yieldText = nesting.getByTestId('nesting-yield')
  await expect(yieldText).toHaveText(/^\d+,\d %$/)
  await expect(yieldText).not.toHaveClass(/state-|danger|success|accent/)
  await expect(nesting.locator('[class*="text-danger"], [class*="text-success"], [class*="bg-success"], [class*="bg-danger"]')).toHaveCount(0)

  // the mark once: in the dialog's bar, not on the sheet shown
  await expect(nesting.getByTestId('release-mark')).toHaveCount(1)
  await expect(nesting.getByTestId('nesting-preview')).not.toContainText(/Entwurf|Draft/)

  // the one-sheet export says what it writes; printing all sheets is the primary action
  await expect(nesting.getByRole('button', { name: /^(Diese Platte als SVG|This sheet as SVG)$/ })).toHaveAttribute('title', /nur die gezeigte Platte|only the sheet shown/)
  const sheets = Number((await nesting.getByRole('status').innerText()).match(/(\d+) (Platten|Sheets)/i)?.[1])
  await nesting.getByRole('button', { name: /^(Alle Platten drucken|Print all sheets)$/ }).click()
  await expect.poll(() => page.evaluate(() => (window as any).__printed.length)).toBe(1)
  const html = await page.evaluate(() => (window as any).__printed[0] as string)
  expect((html.match(/data-nesting-sheet/g) ?? []).length).toBe(sheets)
  expect(html).toMatch(/Entwurf – nicht freigegeben/)
})
