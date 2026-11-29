import { test, expect } from '@playwright/test'
import { bootWithSample } from './helpers'

/**
 * Settings and the shortcut overview (notes panels 31 and 33; decision 0280):
 *  - every setting applies at once, so the dialog closes with one "Schließen" and offers no "Abbrechen" that would
 *    pretend to undo what already applied; it has no fixed height;
 *  - the shortcuts have one place, the overview: the settings keep no list of their own and open it;
 *  - the overview is a dialog like every other, with a close button, its keys in one column so the labels line up,
 *    and three columns of about the same length.
 */
test('the settings apply at once and close with one button; their shortcut list is a link to the overview', async ({ page }) => {
  await bootWithSample(page)
  await page.evaluate(() => window.__uiStore.getState().setSettingsOpen(true))
  const settings = page.getByRole('dialog', { name: /^(Einstellungen|Settings)$/ })
  await expect(settings).toBeVisible()
  // one way out, and it says what it is
  await expect(settings.getByRole('button', { name: /^(Abbrechen|Cancel)$/ })).toHaveCount(0)
  await expect(settings.getByRole('button', { name: /^(Übernehmen|Apply)$/ })).toHaveCount(0)
  await expect(settings.getByTestId('settings-applies')).toHaveText('Jede Einstellung gilt sofort.')
  // no section of shortcuts of its own, which said Ctrl+A selects all while the overview says the whole assembly
  await expect(settings.getByRole('navigation').getByRole('button')).toHaveText(['Allgemein', 'Export', 'KI / API'])
  await expect(settings).not.toContainText('Alles auswählen')
  // sized to what it holds: no fixed 520 px with empty space under two settings
  const height = (await settings.boundingBox())!.height
  expect(height).toBeLessThan(520)
  // the input device: said for someone who uses the app for the first time, without "as before"
  await expect(settings.getByTestId('settings-input-hint')).not.toContainText('wie bisher')
  await expect(settings.getByTestId('settings-input-hint')).toContainText('Wähle Maus oder Trackpad')

  // a delimiter chosen is written at once, and stays when the dialog is closed with its one button
  await settings.getByRole('button', { name: /^Export$/ }).click()
  await settings.getByRole('button', { name: 'Komma ,' }).click()
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('abrichten-settings') ?? '{}').csvDelimiter)).toBe(',')
  await settings.getByRole('button', { name: 'Schließen' }).last().click()
  await expect(settings).toHaveCount(0)
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('abrichten-settings') ?? '{}').csvDelimiter)).toBe(',')

  // the link to the overview: the settings close, the overview opens
  await page.evaluate(() => window.__uiStore.getState().setSettingsOpen(true))
  await settings.getByRole('button', { name: 'Allgemein' }).click()
  await settings.getByTestId('settings-shortcuts').click()
  await expect(settings).toHaveCount(0)
  await expect(page.getByRole('dialog', { name: 'Tastaturkürzel' })).toBeVisible()
})

test('the shortcut overview is a dialog with a close button, its labels in one line and its columns balanced', async ({ page }) => {
  await bootWithSample(page)
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  await page.keyboard.press('?')
  const overview = page.getByRole('dialog', { name: 'Tastaturkürzel' })
  await expect(overview).toBeVisible()
  // the overview says Ctrl+A selects the whole assembly: the one place that says it
  await expect(overview.getByText('Ganze Baugruppe wählen', { exact: true })).toBeVisible()
  // every label of a column starts at the same x, however wide its key ("Ctrl+Klick", "⇧Alt + Ziehen")
  const starts = await overview.getByTestId('shortcut-label').evaluateAll((els) => els.map((e) => {
    const r = e.getBoundingClientRect()
    return { col: Math.round(e.closest('.grid-cols-3 > div')!.getBoundingClientRect().left), x: Math.round(r.left) }
  }))
  const byColumn = new Map<number, Set<number>>()
  for (const s of starts) byColumn.set(s.col, (byColumn.get(s.col) ?? new Set()).add(s.x))
  expect(byColumn.size).toBe(3)
  for (const xs of byColumn.values()) expect(xs.size, 'one start per column').toBe(1)
  // the columns end within a few rows of each other
  // (grid items stretch to the row: measure where each column's content ends)
  const bottoms = await overview.locator('.grid-cols-3 > div').evaluateAll((els) => els.map((e) => e.lastElementChild!.getBoundingClientRect().bottom - e.getBoundingClientRect().top))
  expect(Math.max(...bottoms) - Math.min(...bottoms)).toBeLessThan(160)
  // a close button, as every dialog has
  await overview.getByRole('button', { name: 'Schließen' }).last().click()
  await expect(overview).toHaveCount(0)
  expect(await page.evaluate(() => window.__uiStore.getState().showShortcutsOverlay)).toBe(false)
})
