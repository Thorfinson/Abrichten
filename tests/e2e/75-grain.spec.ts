import { test, expect, type Page } from '@playwright/test'
import { bootWithSample, findBoardIdByName } from './helpers'

/*
 * The grain direction in the structural check and the workshop output (spec 03):
 *  - the cut list marks a direction the structural check relies on as required; a decor direction stays plain
 *  - nesting keeps the sheet's grain to be chosen with rotation allowed, since required parts still follow it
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
  await expect(grainCell(page, 'Seitenwand Links')).toHaveText('längs – Pflicht (Statik)')
  await expect(grainCell(page, 'Seitenwand Links').locator('span')).toHaveAttribute('title', /Statik rechnet dieses Teil/)
  await expect(grainCell(page, 'Dekorblende')).toHaveText('längs')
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

test('a solid-wood part without a grain direction is not checked, with its rating each way', async ({ page }) => {
  const { assemblyId } = await bootWithSample(page)
  const top = await findBoardIdByName(page, 'Deckel')
  await page.evaluate(({ a, b }) => window.__projectStore.getState().updateBoard(a, b, { materialId: 'buche', grainDirection: undefined }), { a: assemblyId, b: top })
  await open(page, 'setShowStaticSummary')
  const why = page.getByTestId('static-not-checked')
  await expect(why).toHaveCount(1)
  await expect(why).toContainText(/nicht geprüft: keine Faserrichtung eingetragen, und die Bewertung hängt von ihr ab \(Faser längs 564 mm: ok; Faser längs 300 mm: kritisch\)/)
  // with its direction set it is rated again
  await page.evaluate(({ a, b }) => window.__projectStore.getState().updateBoard(a, b, { grainDirection: 'width' }), { a: assemblyId, b: top })
  await expect(why).toHaveCount(0)
})
