import { test, expect, type Page } from '@playwright/test'
import { bootWithSample, findBoardIdByName } from './helpers'

/*
 * The grain direction in the structural check and the workshop output (spec 03):
 *  - the cut list marks a direction the structural check relies on as required; a decor direction stays plain
 *  - nesting keeps the sheet's grain to be chosen with rotation allowed, since required parts still follow it
 *  - the materials form takes the stiffness and strength across the grain: both or neither, with a direction
 *  - a solid-wood part without a direction is "not checked" in the summary, with both ratings
 */

const open = (page: Page, setter: string) =>
  page.evaluate((s) => (window.__uiStore.getState() as any)[s](true), setter)

const grainCell = (page: Page, name: string) =>
  page.getByRole('dialog').locator('tbody tr').filter({ hasText: name }).first().locator('td').nth(7)

test('the cut list says where a grain direction is required by the structural check', async ({ page }) => {
  const { assemblyId } = await bootWithSample(page)
  // a chipboard part with a grain direction: one value both ways, so the direction is only for the look
  await page.evaluate((a) => window.__projectStore.getState().addBoard(a, {
    name: 'Dekorblende', width: 500, height: 100, depth: 19, position: { x: 700, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 },
    materialId: 'spanplatte', color: '#C8B896', grainDirection: 'width'
  } as any), assemblyId)
  await open(page, 'setShowCuttingList')
  // birch plywood differs along and across its face grain: the side panel's direction is required
  // a property, not a state (decision 0266): neutral text with a mark, the reason on hover and for a screen reader
  // (it was "längs – Pflicht (Statik)" in the accent amber)
  await expect(grainCell(page, 'Seitenwand Links')).toHaveAttribute('data-required', 'true')
  await expect(grainCell(page, 'Seitenwand Links')).toHaveText('längs • – Faserrichtung Pflicht (Statik)')
  await expect(grainCell(page, 'Seitenwand Links').locator('span[title]')).toHaveAttribute('title', /Pflicht \(Statik\): Die Statik rechnet dieses Teil/)
  await expect(grainCell(page, 'Dekorblende')).toHaveText('längs')
  await expect(grainCell(page, 'Dekorblende')).not.toHaveAttribute('data-required', 'true')
  await expect(grainCell(page, 'Rückwand')).toHaveText('—')
})

test('nesting: with rotation allowed the sheet still names its grain, which required parts follow', async ({ page }) => {
  await bootWithSample(page)
  await open(page, 'setShowNestingPanel')
  const nesting = page.getByRole('dialog', { name: /Plattenbelegung|Sheet layout/ })
  const sheetGrain = nesting.getByLabel(/Faser der Platte entlang|Sheet grain along/)
  await nesting.getByLabel(/90° Drehung erlauben|Allow 90° rotation/).check()
  // the sample's plywood parts keep their grain: the field stays to be chosen (it was greyed out)
  await expect(sheetGrain).toBeEnabled()
  await expect(nesting.getByLabel(/90° Drehung erlauben|Allow 90° rotation/).locator('xpath=..')).toHaveAttribute('title', /Statik|structural check/)
  // without a part whose grain is required the sheet's grain does not matter with rotation allowed
  await page.evaluate(() => {
    const st = window.__projectStore.getState()
    const a = st.project.assemblies[0]
    for (const b of a.boards) st.updateBoard(a.id, b.id, { materialId: 'spanplatte' })
  })
  await expect(sheetGrain).toBeDisabled()
})

test('the materials form takes values across the grain: both or neither, and the material then has a grain', async ({ page }) => {
  await bootWithSample(page)
  await open(page, 'setShowMaterialsPanel')
  const dialog = page.getByRole('dialog', { name: /Materialien|Materials/ })
  await dialog.getByRole('button', { name: /Neues Material|New Material/ }).click()
  await dialog.getByPlaceholder(/Spanplatte Spezial|Special Particleboard/).first().fill('Musterplatte quer')
  await dialog.getByTestId('material-density').fill('600')
  await dialog.getByTestId('material-emodul').fill('8000')
  await dialog.getByTestId('material-strength').fill('30')
  const add = dialog.getByRole('button', { name: /^(Hinzufügen|Add)$/ })
  await dialog.getByTestId('material-emodul-across').fill('4000')
  await add.click()
  await expect(dialog.getByRole('alert')).toContainText(/Beide Werte quer zur Faser|both values across the grain/)
  await dialog.getByTestId('material-strength-across').fill('20')
  await add.click()
  await expect(dialog.getByRole('alert')).toContainText(/Maserung|Grain/)
  expect(await page.evaluate(() => window.__projectStore.getState().project.customMaterials ?? [])).toEqual([])
  await dialog.getByRole('checkbox', { name: /^(Maserung|Grain)$/ }).check()
  await add.click()
  const saved = await page.evaluate(() => window.__projectStore.getState().project.customMaterials?.[0])
  expect(saved).toMatchObject({ name: 'Musterplatte quer', eModul: 8000, bendingStrength: 30, eModulAcross: 4000, bendingStrengthAcross: 20, grain: true })
  // editing it and clearing both takes them away again: one value, as before
  await dialog.getByRole('button', { name: /^(Bearbeiten|Edit)$/ }).click()
  await expect(dialog.getByTestId('material-emodul-across')).toHaveValue('4000')
  await dialog.getByTestId('material-emodul-across').fill('')
  await dialog.getByTestId('material-strength-across').fill('')
  await dialog.getByRole('button', { name: /^(Speichern|Save)$/ }).click()
  const edited = await page.evaluate(() => window.__projectStore.getState().project.customMaterials?.[0])
  expect([edited?.eModulAcross, edited?.bendingStrengthAcross]).toEqual([undefined, undefined])
})

test('a solid-wood part without a grain direction is not checked, with its rating each way', async ({ page }) => {
  const { assemblyId } = await bootWithSample(page)
  const top = await findBoardIdByName(page, 'Deckel')
  await page.evaluate(({ a, b }) => window.__projectStore.getState().updateBoard(a, b, { materialId: 'buche', grainDirection: undefined }), { a: assemblyId, b: top })
  await open(page, 'setShowStaticSummary')
  // the notes under each part, opened (decision 0293)
  await page.getByTestId('static-notes-all').check()
  const why = page.getByTestId('static-not-checked')
  await expect(why).toHaveCount(1)
  await expect(why).toContainText(/nicht geprüft: keine Faserrichtung eingetragen, und die Bewertung hängt von ihr ab \(Faser längs 564 mm: ok; Faser längs 300 mm: kritisch\)/)
  // with its direction set it is rated again
  await page.evaluate(({ a, b }) => window.__projectStore.getState().updateBoard(a, b, { grainDirection: 'width' }), { a: assemblyId, b: top })
  await expect(why).toHaveCount(0)
})
