import { test, expect, type Page } from '@playwright/test'
import { bootWithSample, setView, selectBoard } from './helpers'

/**
 * Statics, wave 5, what only the window shows:
 *  - a part's deflection limit is set in the properties card beside its weight (decision 0163): a case, or its own span/N;
 *    level 3 of the summary says which limit was used;
 *  - level 3 lists how each support is known (decision 0162): the sample's shelf on four catalogue shelf pins is proven
 *    against their capacity, the sides stand on the floor taken as rigid;
 *  - a part without support says why, and the summary row names it (decision 0164).
 */

const shelfOf = (page: Page) => page.evaluate(() => window.__projectStore.getState().project.assemblies[0].boards.find((b: any) => b.id === 'b-einlegeboden'))
const overlayOn = (page: Page) => page.evaluate(() => { const ui = window.__uiStore.getState(); if (!ui.showStaticOverlay) ui.toggleStaticOverlay() })
const level3 = async (page: Page, id: string): Promise<void> => {
  await page.evaluate(() => window.__uiStore.getState().setShowStaticSummary(true))
  await page.getByTestId('static-row').and(page.locator(`[data-board-id="${id}"]`)).click()
  await page.getByTestId('static-to-level3').click()
  await expect(page.getByTestId('static-focus')).toHaveAttribute('data-level', '3')
}

test('the deflection limit of a part: a case or its own span/N in the properties card, and level 3 says which', async ({ page }) => {
  const { assemblyId } = await bootWithSample(page)
  await setView(page, '3d')
  await overlayOn(page)
  await selectBoard(page, assemblyId, 'b-einlegeboden')
  const limit = page.getByTestId('board-deflection-limit')
  await expect(limit).toHaveValue('')
  await limit.selectOption('shelf')
  await expect.poll(async () => (await shelfOf(page)).deflectionLimit).toBe('shelf')
  // its own limit: span/N, a number field beside the choice
  await limit.selectOption('own')
  const own = page.getByTestId('board-deflection-own')
  await expect(own).toHaveValue('400')
  await own.fill('800')
  await own.press('Enter')
  await expect.poll(async () => (await shelfOf(page)).deflectionLimit).toBe(800)
  // a number out of range is not taken
  await own.fill('20')
  await own.press('Enter')
  await expect.poll(async () => (await shelfOf(page)).deflectionLimit).toBe(800)
  await level3(page, 'b-einlegeboden')
  await expect(page.getByTestId('static-numbers')).toContainText('Stützweite/800 (eigene Grenze, am Teil eingestellt)')
  // back to its material: empty again, the general limit
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await selectBoard(page, assemblyId, 'b-einlegeboden')
  await page.getByTestId('board-deflection-limit').selectOption('')
  await expect.poll(async () => (await shelfOf(page)).deflectionLimit).toBeUndefined()
})

test('level 3 says how each support is known; a part without support says why', async ({ page }) => {
  await bootWithSample(page)
  await level3(page, 'b-einlegeboden')
  // the sample's loose shelf on four catalogue pins: proven against the pin's capacity on both sides
  const proof = page.getByTestId('static-proof').locator('li')
  await expect(proof).toHaveCount(2)
  for (const li of await proof.all()) {
    await expect(li).toHaveAttribute('data-proof', 'proven')
    await expect(li).toContainText(/auf Bodenträgern – nachgewiesen: der am stärksten belastete Träger [\d,]+ kg von 20 kg/)
  }
  // a side panel stands on the floor: assumed, the floor taken as rigid
  await page.getByTestId('static-crumb-1').click()
  await page.getByTestId('static-row').and(page.locator('[data-board-id="b-links"]')).click()
  await page.getByTestId('static-to-level3').click()
  await expect(page.getByTestId('static-proof').locator('li[data-proof="assumed"]').first()).toContainText('der Boden gilt als starr')
  // its pins taken out, the shelf has no support, and says why
  await page.evaluate(() => window.__projectStore.getState().updateBoard('asm-1', 'b-einlegeboden', { hardware: [] }))
  await page.getByTestId('static-crumb-1').click()
  // what is said under it: its notes row, opened with "Alle Hinweise" (decision 0293)
  await page.getByTestId('static-notes-all').check()
  const row = page.getByTestId('static-row-notes').and(page.locator('[data-board-id="b-einlegeboden"]'))
  await expect(row.getByTestId('static-unsupported-why')).toHaveAttribute('data-why', 'nothing')
  await expect(row.getByTestId('static-unsupported-why')).toContainText(/kein ausreichendes Auflager: nichts hält .*Einlegeboden/)
})
