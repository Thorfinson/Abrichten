import { test, expect } from '@playwright/test'
import { bootWithSample, selectBoard } from './helpers'

/**
 * The drawer and hinge calculators say what they do not know in the palette's words (decision 0181). Before, the
 * drawer calculator opened with a red error for an optional input not given yet; the hinge calculator showed a guide
 * overlay in the same bold blue as the firm cup bore, and that the mounting plate's holes are not in the drilling list
 * in 10 px grey. Now a missing optional input is a neutral prompt beside its field, a rule the runner does not name is
 * not known (violet), what does not fit is critical; a guide value is in the colour of an estimate, the gap in the
 * drilling list a warning line; lengths have the decimal comma and a space before "mm". Invented data on the sample.
 */

test('drawer calculator: a missing optional input is a prompt beside its field, never red', async ({ page }) => {
  await bootWithSample(page)
  await page.evaluate(() => window.__uiStore.getState().setShowDrawerCalcPanel(true))
  const dialog = page.getByRole('dialog', { name: /Schublade/ })
  // no runner, no clear depth: the box length waits for it, asked beside the field
  const prompt = dialog.getByTestId('drawer-prompt')
  await expect(prompt).toHaveText('Für die Kastenlänge: lichte Tiefe eingeben')
  await expect(prompt).toHaveClass(/text-chrome-secondary/)
  await expect(dialog.getByTestId('drawer-issues')).toHaveCount(0)
  await expect(dialog.locator('.text-danger, .text-danger-text, [class*="state-critical"]')).toHaveCount(0)
  await dialog.getByLabel(/^Lichte Tiefe/).fill('450')
  await expect(prompt).toHaveCount(0)
  await expect(dialog.getByTestId('drawer-fits')).toBeVisible()

  // a catalogue runner names no deduction per side: not known, in violet; the box height is asked for at its field
  await dialog.getByLabel(/^Führung$/).selectOption('blum-tandem-450')
  await expect(dialog.getByTestId('drawer-issues').locator('[data-kind="noWidthRule"]')).toHaveClass(/text-state-unknown-soft/)
  await expect(dialog.getByTestId('drawer-prompt')).toHaveText(/^Für die Kastenhöhe: eingeben/)

  // what does not fit is critical
  await dialog.getByLabel(/^Führung$/).selectOption('')
  await dialog.getByLabel(/^Lichte Breite/).fill('20')
  await expect(dialog.getByTestId('drawer-issues').locator('[data-kind="tooNarrow"]')).toHaveClass(/text-state-critical-soft/)
  await expect(dialog.getByTestId('drawer-issues').locator('[data-kind="tooNarrow"]')).toContainText('20 mm')
})

test('hinge calculator: a guide value looks like an estimate, the drilling list gap is a warning, units spaced', async ({ page }) => {
  const { assemblyId } = await bootWithSample(page)
  const doorId = await page.evaluate((a) => window.__projectStore.getState().addBoard(a, {
    name: 'Mustertür', width: 564, height: 700, depth: 19, position: { x: 18, y: 10, z: 300 }, rotation: { x: 0, y: 0, z: 0 },
    materialId: 'multiplex-birke', color: '#E8D5B7'
  } as any), assemblyId)
  await selectBoard(page, assemblyId, doorId)
  await page.evaluate(() => window.__uiStore.getState().setShowHingeCalcPanel(true))
  const dialog = page.getByRole('dialog', { name: /Scharnier/ })

  const overlay = dialog.getByTestId('hinge-overlay')
  await expect(overlay).toContainText('17 mm Überschlag')
  await expect(overlay).toContainText('Richtwert')
  await expect(overlay).toHaveClass(/text-state-warning-soft/)
  // the firm bore stays as it was, with the decimal comma and spaced units
  await expect(dialog.getByTestId('hinge-cup')).toHaveText(/^Ø 35 mm × \d+(,\d)? mm tief$/)
  await expect(dialog.getByTestId('hinge-cup')).not.toHaveClass(/state-warning/)
  const gap = dialog.getByTestId('hinge-plate-not-listed')
  await expect(gap).toContainText('stehen nicht in der Bohrliste')
  await expect(gap).toHaveClass(/text-state-warning-soft/)
  await expect(gap).toHaveClass(/text-\[11px\]/)
  await expect(dialog.getByTestId('hinge-position').first()).toHaveText(/^\d+(,\d)? mm$/)
  // the unit once beside the thickness, as beside the height
  await expect(dialog.locator('label', { hasText: /^Türdicke$/ })).toHaveCount(1)

  // fewer hinges than the rule of thumb gives: a warning, not the craft accent
  await dialog.locator('label', { hasText: /^Anzahl Scharniere$/ }).locator('xpath=following-sibling::input').fill('1')
  await expect(dialog.getByTestId('hinge-rule')).toHaveClass(/bg-state-warning\/15/)
  await expect(dialog.getByTestId('hinge-rule')).not.toHaveClass(/accent/)
})
