import { test, expect, type Page } from '@playwright/test'
import { bootWithSample, getBoard } from './helpers'

/**
 * The outputs checked against each other, and what the unsaved changes do to them, in the window (decision 0172): two
 * commands of the palette open one dialog with what utils/outputCrossCheck and utils/impactReport give, the same as
 * scripts/check-project.mjs writes: the cross-checks as a table, a row per check (decision 0330), the impact as lines.
 */

async function command(page: Page, query: string, label: string): Promise<void> {
  await page.evaluate(() => window.__uiStore.getState().setShowCommandPalette(true))
  await page.locator('[aria-modal="true"] input[type=text]').fill(query)
  await page.getByText(label, { exact: true }).click()
}

test('the outputs agree on the sample; a wider part changes the outputs that list it', async ({ page }) => {
  const { assemblyId, firstBoardId } = await bootWithSample(page)
  await command(page, 'Ausgaben gegeneinander', 'Ausgaben gegeneinander prüfen')
  const lines = page.getByTestId('file-checks-lines')
  const table = page.getByTestId('file-checks-table')
  await expect(page.getByTestId('file-checks-summary')).toHaveText('Alle Ausgaben stimmen überein: dieselben Teile, Maße und Mengen.')
  await expect(table.locator('[data-check="dxfParts"] td')).toHaveText(['Zuschnittliste', 'DXF', 'dieselben Teile im selben Maß', /^[1-9]\d*$/, 'gleich'])
  await page.getByTestId('file-checks').getByRole('button', { name: 'Schließen', exact: true }).last().click()
  await expect(page.getByTestId('file-checks')).toHaveCount(0)

  // an unsaved change: the impact names the part in the outputs that list it
  const w = (await getBoard(page, firstBoardId)).width
  await page.evaluate(({ a, b, w }) => window.__projectStore.getState().updateBoard(a, b, { width: w + 10 }), { a: assemblyId, b: firstBoardId, w })
  await command(page, 'Auswirkung', 'Auswirkung der ungespeicherten Änderungen')
  await expect(lines).toContainText('Am Entwurf ändert sich 1 Angabe(n):')
  await expect(lines).toContainText('Zuschnittliste ändert sich')
  // and back to the outputs against each other from the same dialog
  await page.getByTestId('file-checks').getByRole('button', { name: 'Ausgaben gegeneinander' }).click()
  await expect(table.locator('[data-check="parts"] td')).toHaveText(['Zuschnittliste', 'Plattenzuschnitt', 'jedes gesägte Teil einmal, im Zuschnittmaß', /^[1-9]\d*$/, 'gleich'])
})
