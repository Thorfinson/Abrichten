import { test, expect, type Page } from '@playwright/test'
import { bootWithSample, findBoardIdByName, selectBoard, setView } from './helpers'

/*
 * The structural check never says "ok" where it does not know, and says what it does not check:
 *  - a new project material starts without the values the check needs, and is saved only with them;
 *    a thickness list reads "18,5; 22" as two thicknesses
 *  - the joint dialog offers an elastic bed and a loose lay-in, and says what each type means in the check
 *  - the summary and the legend say what is not checked, next to the result
 *  - a label on the model selects its part
 */

const showOverlay = async (page: Page): Promise<void> => {
  await page.evaluate(() => { const ui = window.__uiStore.getState(); if (!ui.showStaticOverlay) ui.toggleStaticOverlay() })
  await page.waitForTimeout(150)
}

test('a new material has no stand-in values: it asks for density, E-modulus and strength', async ({ page }) => {
  await bootWithSample(page)
  await page.evaluate(() => window.__uiStore.getState().setShowMaterialsPanel(true))
  const dialog = page.getByRole('dialog', { name: /Materialien|Materials/ })
  await dialog.getByRole('button', { name: /Neues Material|New Material/ }).click()
  for (const id of ['material-density', 'material-emodul', 'material-strength']) await expect(dialog.getByTestId(id)).toHaveValue('')
  await dialog.getByPlaceholder(/Spanplatte Spezial|Special Particleboard/).first().fill('Musterplatte')
  await dialog.getByTestId('material-thicknesses').fill('18,5; 22')
  await dialog.getByRole('button', { name: /^(Hinzufügen|Add)$/ }).click()
  await expect(dialog.getByRole('alert')).toContainText(/Dichte, E-Modul und Biegefestigkeit|density, E-modulus and bending strength/)
  expect(await page.evaluate(() => window.__projectStore.getState().project.customMaterials ?? [])).toEqual([])
  await dialog.getByTestId('material-density').fill('650')
  await dialog.getByTestId('material-emodul').fill('3200')
  await dialog.getByTestId('material-strength').fill('14')
  await dialog.getByRole('button', { name: /^(Hinzufügen|Add)$/ }).click()
  const saved = await page.evaluate(() => window.__projectStore.getState().project.customMaterials?.[0])
  expect(saved).toMatchObject({ name: 'Musterplatte', density: 650, eModul: 3200, bendingStrength: 14, defaultThickness: [18.5, 22] })
})

test('the joint dialog offers an elastic bed and a loose lay-in and says what each type means in the check', async ({ page }) => {
  await bootWithSample(page)
  await selectBoard(page, 'asm-1', 'b-links')
  // the top's joint to the left side panel
  await page.getByRole('button', { name: /· Wandschrank \d Deckel/ }).click()
  const dialog = page.getByRole('dialog', { name: /Verbindung bearbeiten|Edit Joint/ })
  const type = dialog.getByRole('combobox', { name: /Verbindungstyp|Joint type/ })
  const hint = dialog.getByTestId('joint-statics-hint')
  await expect(hint).toContainText(/nur mit eingetragener Schraube|only with its screw entered/)
  await type.selectOption('bed')
  await expect(hint).toContainText(/drückt nur, zieht nicht und steift nichts aus|presses only, never pulls and braces nothing/)
  await type.selectOption('loose')
  await expect(hint).toContainText(/Bodenträger, Leiste, Nut|shelf pins, a cleat, a groove/)
  await dialog.getByRole('button', { name: /^(Speichern|Save)$/ }).click()
  const joint = await page.evaluate(() => window.__projectStore.getState().project.assemblies[0].joints.find((j: any) => j.id === 'j3'))
  expect(joint.type).toBe('loose')
  // the top laid in loose holds nothing at that end: the summary reports the contact as detachable on purpose
  await page.evaluate(() => window.__uiStore.getState().setShowStaticSummary(true))
  // the notes under each part, opened (decision 0293)
  await page.getByTestId('static-notes-all').check()
  await expect(page.getByTestId('static-contact').filter({ hasText: /lose eingelegt|laid in loose/ }).first()).toBeVisible()
})

test('the summary and the legend say what the check does not look at', async ({ page }) => {
  await bootWithSample(page)
  await setView(page, '3d')
  await showOverlay(page)
  // in the legend's body: it starts folded to its head (decision 0285)
  await page.getByTestId('static-legend-fold').click()
  await expect(page.getByTestId('static-legend-limits')).toContainText(/Nicht geprüft: Kippen|Not checked: tipping/)
  await page.evaluate(() => window.__uiStore.getState().setShowStaticSummary(true))
  await expect(page.getByTestId('static-limits')).toContainText(/Festigkeit von Verbindungen|strength of joints/)
  await expect(page.getByTestId('static-limits')).toContainText(/kein Nachweis|no proof/)
})

test('a click on a label on the model selects its part', async ({ page }) => {
  const { assemblyId } = await bootWithSample(page)
  await setView(page, '3d')
  await showOverlay(page)
  // the sample's loose shelf with its shelf pins taken out has no support and reports its contacts: its label names the contact
  const shelf = await findBoardIdByName(page, 'Einlegeboden')
  await page.evaluate(({ a, s }) => window.__projectStore.getState().updateBoard(a, s, { hardware: [] }), { a: assemblyId, s: shelf })
  const top = await findBoardIdByName(page, 'Deckel')
  await selectBoard(page, assemblyId, top)
  const label = page.locator(`[data-testid="static-label"][data-board-id="${shelf}"]`)
  await expect(label).toBeVisible()
  // the legend may lie over the label in this view: the label's own click handler is what is tested
  await label.dispatchEvent('click')
  await expect.poll(() => page.evaluate(() => window.__uiStore.getState().selectedBoardIds)).toEqual([shelf])
})
