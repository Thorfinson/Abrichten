import { test, expect, type Page } from '@playwright/test'
import { bootWithSample } from './helpers'

/**
 * The materials panel puts what is open and what the project uses first (utils/materialList). A timber whose strength
 * is not known leads, with a lead phrase in the colour of what is not known — before, it was the same grey as "no
 * grade" on every other wood. The other catalogue materials are folded; the lines of how a material is bought and its
 * grade show when the project states them or one is open, else one control per row opens them; one row style for the
 * project's own and the catalogue's materials, thicknesses in the language's decimals with one separator; "+ Neues
 * Material" at the top of the list, not as the dialog's primary button. Invented data: a shelf "Musterregal".
 */

async function loadShelf(page: Page): Promise<void> {
  await page.evaluate(() => {
    const p = (id: string, name: string, materialId: string, x: number) =>
      ({ id, name, width: 600, height: 19, depth: 300, position: { x, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, materialId, color: '#d2b48c' })
    window.__projectStore.getState().loadProject({
      id: 'p-regal', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
      customMaterials: [{ id: 'musterplatte', name: 'Musterplatte', nameEn: 'Sample board', category: 'panel', density: 650, eModul: 3000, bendingStrength: 15, defaultThickness: [6.5, 9, 12], color: '#abcdef', grain: false }],
      materialGrades: { fichte: { strengthClass: 'unknown', source: 'Latten ohne Stempel' } },
      assemblies: [{ id: 'a', name: 'Regal', visible: true, joints: [], boards: [
        p('b1', 'Boden', 'spanplatte', 0), p('b2', 'Fach', 'musterplatte', 700), p('b3', 'Leiste', 'fichte', 1400)] }]
    } as any)
  })
}

test('the open timber leads in the unknown colour; used materials first; the rest folded; one row style', async ({ page }) => {
  await bootWithSample(page)
  await loadShelf(page)
  await page.evaluate(() => window.__uiStore.getState().setShowMaterialsPanel(true))
  const dialog = page.getByRole('dialog', { name: 'Materialien' })

  // the timber of unknown strength first, then what is used
  const rows = dialog.getByTestId('materials-shown').locator('[data-testid^="material-row-"]')
  await expect(rows).toHaveCount(3)
  expect(await rows.evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')))).toEqual(['material-row-fichte', 'material-row-musterplatte', 'material-row-spanplatte'])
  // its grade line is shown and leads with what it means, in the unknown colour
  const grade = dialog.getByTestId('grade-fichte').getByTestId('grade-summary')
  await expect(grade).toHaveText('Festigkeit unbekannt – Teile daraus nicht geprüft · Angabe: Latten ohne Stempel')
  await expect(grade).toHaveClass(/text-state-unknown-soft/)
  await expect(grade).toHaveAttribute('data-state', 'unknown')

  // nothing stated of the chipboard: no boilerplate lines, one control that opens them
  const chip = dialog.getByTestId('material-row-spanplatte')
  await expect(chip.getByTestId('stock-summary')).toHaveCount(0)
  await chip.getByTestId('material-supply').click()
  await expect(chip.getByTestId('stock-summary')).toHaveText('Bezugsform nach Kategorie: Platten')

  // one row style: the own board like the catalogue's, thicknesses with the decimal comma and one separator
  await expect(dialog.getByTestId('material-row-musterplatte').getByTestId('material-thicknesses-shown')).toHaveText('6,5; 9; 12 mm')
  await expect(chip.getByTestId('material-thicknesses-shown')).toHaveText(/^\d+(; \d+)+ mm$/)
  await expect(dialog.getByTestId('material-row-musterplatte').getByRole('button', { name: 'Bearbeiten' })).toBeVisible()

  // the other catalogue materials are folded
  const more = dialog.getByTestId('materials-more')
  await expect(more).toHaveText(/\d+ weitere Standard-Materialien/)
  await expect(dialog.getByTestId('material-row-eiche')).toHaveCount(0)
  await more.click()
  await expect(dialog.getByTestId('materials-more-list').getByTestId('material-row-eiche')).toBeVisible()

  // "+ Neues Material" is at the top of the list, a secondary button, not the dialog's primary one
  const add = dialog.getByTestId('material-new')
  await expect(add).toHaveText('+ Neues Material')
  await expect(add).not.toHaveClass(/bg-action /)
  await expect(dialog.locator('h2 ~ button', { hasText: 'Neues Material' })).toHaveCount(0)
})
