import { test, expect } from '@playwright/test'
import { bootWithSample } from './helpers'

/*
 * Hardware with its real data (spec 04): a project item takes an article number, a nominal length, a load
 * capacity, accessories and (a runner) box rules, typed in the hardware catalogue (Beschläge › Eigene ›
 * Details); a catalogue item can be copied as the project's own to get them. A category the app does not
 * know is kept and shown as "other". Invented items "Musterschiene", "Musterwinkel".
 */
test('a project runner gets article number, nominal length, capacity, an accessory and a box rule', async ({ page }) => {
  await bootWithSample(page)
  await page.evaluate(() => window.__uiStore.getState().setShowHardwarePanel(true))
  const dialog = page.getByRole('dialog', { name: 'Beschläge' })
  await dialog.getByRole('tab', { name: 'Eigene' }).click()
  await dialog.getByRole('button', { name: /Eigenen Beschlag anlegen/ }).click()
  await dialog.locator('label', { hasText: 'Name (DE)' }).locator('xpath=following-sibling::input').fill('Musterschiene 450')
  await dialog.locator('label', { hasText: /^Kategorie$/ }).locator('xpath=following-sibling::select').selectOption('slides')
  await dialog.getByRole('textbox', { name: 'Artikelnummer', exact: true }).fill('MS-450.1')
  await dialog.getByRole('textbox', { name: 'Nennlänge', exact: true }).fill('450')
  await dialog.getByRole('textbox', { name: 'Tragkraft', exact: true }).fill('30')
  await dialog.getByRole('button', { name: 'Anlegen' }).click()

  const item = () => page.evaluate(() => window.__projectStore.getState().project.customHardware?.[0])
  await expect.poll(async () => (await item())?.articleNo).toBe('MS-450.1')
  expect(await item()).toMatchObject({ name: 'Musterschiene 450', category: 'slides', nominalLengthMm: 450, loadCapacityKg: 30 })

  // the details open right after creating: an accessory and a box rule
  const details = dialog.getByTestId('hardware-details')
  await expect(details).toBeVisible()
  await details.getByRole('button', { name: /Zubehör hinzufügen/ }).click()
  const accName = details.getByRole('textbox', { name: 'Zubehör 1' })
  await accName.fill('Kupplung')
  await accName.press('Enter')
  const accArticle = details.getByRole('textbox', { name: 'Artikelnummer 1' })
  await accArticle.fill('K-2')
  await accArticle.press('Enter')
  const accQty = details.getByRole('textbox', { name: 'Anzahl 1' })
  await accQty.fill('2')
  await accQty.press('Enter')
  const side = details.getByRole('textbox', { name: 'Abzug je Seite: Musterschiene 450' })
  await side.fill('5')
  await side.press('Enter')
  await expect.poll(async () => (await item())?.drawerBox).toEqual({ sideDeductionMm: 5 })
  expect((await item())?.accessories).toEqual([{ name: 'Kupplung', articleNo: 'K-2', quantity: 2 }])

  // an unusable entry keeps what was stored
  await side.fill('viel')
  await side.press('Enter')
  await expect(side).toHaveValue('5')
  expect((await item())?.drawerBox).toEqual({ sideDeductionMm: 5 })
  // so does one out of bounds (more than 100 mm per side): the store would drop it, and the 5 with it
  await side.fill('500')
  await side.press('Enter')
  await expect(side).toHaveValue('5')
  expect((await item())?.drawerBox).toEqual({ sideDeductionMm: 5 })
})

test('a catalogue runner shows its nominal length and can be copied as the project\'s own', async ({ page }) => {
  await bootWithSample(page)
  await page.evaluate(() => window.__uiStore.getState().setShowHardwarePanel(true))
  const dialog = page.getByRole('dialog', { name: 'Beschläge' })
  await dialog.getByRole('tab', { name: 'Schubladensysteme' }).click()
  await expect(dialog.getByRole('columnheader', { name: 'Nennlänge' })).toBeVisible()
  await dialog.getByRole('button', { name: 'Als eigenen Beschlag übernehmen: Blum TANDEM 450mm' }).click()
  const own = await page.evaluate(() => window.__projectStore.getState().project.customHardware?.[0])
  expect(own).toMatchObject({ name: 'Blum TANDEM 450mm', category: 'slides', manufacturer: 'Blum', nominalLengthMm: 450, loadCapacityKg: 30 })
  expect(own?.articleNo, 'nothing is added that the catalogue does not hold').toBeUndefined()
  expect(own?.drawerBox).toBeUndefined()
})

test('a category the app does not know is kept and shown as "other"', async ({ page }) => {
  await bootWithSample(page)
  await page.evaluate(() => {
    const p = window.__projectStore.getState().project
    window.__projectStore.getState().loadProject({ ...p, customHardware: [{ id: 'w', name: 'Musterwinkel', nameEn: 'Sample bracket', category: 'brackets', unitPrice: 1 }] })
    window.__uiStore.getState().setShowHardwarePanel(true)
  })
  const dialog = page.getByRole('dialog', { name: 'Beschläge' })
  await dialog.getByRole('tab', { name: 'Eigene' }).click()
  await expect(dialog.getByTestId('hardware-category')).toHaveText('Sonstige (brackets)')
  expect(await page.evaluate(() => window.__projectStore.getState().project.customHardware?.[0].category)).toBe('brackets')
})
