import { test, expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { bootWithSample } from './helpers'

/**
 * A sum with a missing price says it is incomplete (decision 0272). Before, a hardware item without a price was
 * "€0,00" and added as 0, and the total read "Gesamtkosten €…" in bold as if complete. Now a line without a price
 * reads "Kein Preis", and the total "mind. €… – unvollständig (n Materialien, m Beschläge ohne Preis)" in the colour
 * of what is not known, in the panel, the CSV and the print. Invented data on the app's own sample.
 */

const addPart = (page: Page, assemblyId: string, part: Record<string, unknown>) =>
  page.evaluate(({ a, p }) => window.__projectStore.getState().addBoard(a, {
    position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex-birke', color: '#E8D5B7', ...p
  } as any), { a: assemblyId, p: part })

/** Catch the print iframe's print() (as in 46-missing-hardware-and-save) */
const catchPrint = (page: Page) => page.evaluate(() => {
  const w = window as any
  w.__printed = []
  const desc = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, 'contentWindow')!
  Object.defineProperty(HTMLIFrameElement.prototype, 'contentWindow', {
    configurable: true,
    get() {
      const win = desc.get!.call(this)
      if (win) win.print = () => w.__printed.push({ html: win.document.documentElement.outerHTML })
      return win
    }
  })
})

test('a material and a hardware item without a price: "Kein Preis", and the total says it is incomplete everywhere', async ({ page }) => {
  const { assemblyId } = await bootWithSample(page)
  const ids = await page.evaluate(() => {
    const s = window.__projectStore.getState()
    const mat = s.addCustomMaterial({ name: 'Musterplatte', nameEn: 'Sample board', category: 'panel', density: 600, eModul: 3000, bendingStrength: 15, defaultThickness: [18], color: '#cccccc', grain: false } as any)
    // a price never typed: the form and the loader keep it as 0, which is no price
    s.addCustomHardware({ name: 'Musterfuß (Produkt offen)', nameEn: 'Sample foot (product open)', category: 'other', unitPrice: 0 } as any)
    const hw = window.__projectStore.getState().project.customHardware!.at(-1)!.id
    return { mat, hw }
  })
  await addPart(page, assemblyId, { name: 'Musterboden', width: 564, height: 18, depth: 280, position: { x: 18, y: 500, z: 10 }, materialId: ids.mat, hardware: [{ hardwareId: ids.hw, quantity: 4 }] })
  await addPart(page, assemblyId, { name: 'Musterkühlschrank', width: 560, height: 800, depth: 550, position: { x: 700, y: 0, z: 0 }, materialId: 'stahl', role: 'appliance' })
  await page.evaluate(() => window.__uiStore.getState().setShowCostPanel(true))
  const dialog = page.getByRole('dialog', { name: /Kalkulation/ })

  // the item reads "Kein Preis" and "–", never €0,00
  const hwRow = dialog.getByTestId('cost-hw-no-price')
  await expect(hwRow).toContainText('Musterfuß (Produkt offen)')
  await expect(hwRow.locator('td').nth(2)).toHaveText('Kein Preis')
  await expect(hwRow.locator('td').nth(3)).toHaveText('–')
  await expect(dialog).not.toContainText(/(?<![\d.])0,00\s€/)
  // the notes name what has no price
  await expect(dialog.getByTestId('cost-no-price-note')).toContainText('Ein Material hat keinen Preis und fehlt in der Summe: Musterplatte.')
  await expect(dialog.getByTestId('cost-hw-no-price-note')).toContainText('Ein Beschlag hat keinen Preis und fehlt in der Summe: Musterfuß (Produkt offen).')

  // the total: a lower bound, incomplete, in the colour of what is not known
  const total = dialog.getByTestId('cost-total')
  await expect(total).toHaveText(/^mind\. \d/)
  await expect(total).toHaveClass(/text-state-unknown/)
  await expect(dialog.getByTestId('cost-total-incomplete')).toHaveText('unvollständig (1 Material, 1 Beschlag ohne Preis)')
  await expect(dialog.getByTestId('cost-total-block')).toHaveAttribute('data-complete', 'false')

  // bought parts and appliances: one line that opens to the list
  const items = dialog.getByTestId('cost-items-note')
  await expect(items.locator('summary')).toHaveText('1 Kaufteil oder Gerät nicht in der Summe')
  await expect(items.getByText(/Musterkühlschrank/)).toBeHidden()
  await items.locator('summary').click()
  await expect(items.getByText(/Musterkühlschrank/)).toBeVisible()

  // the CSV says the same: the total row and both notes
  const amount = (await total.innerText()).replace(/^mind\. /, '')
  const download = page.waitForEvent('download')
  await dialog.getByRole('button', { name: 'Als CSV exportieren' }).click()
  const csv = await readFile((await (await download).path())!, 'utf8')
  expect(csv).toContain(`"mind. ${amount} – unvollständig (1 Material, 1 Beschlag ohne Preis)"`)
  expect(csv.split('\n').find((l) => l.includes('Musterfuß'))!.split(';').slice(3)).toEqual(['"Kein Preis"', '"–"'])
  expect(csv).toContain('Ein Beschlag hat keinen Preis')

  // and the print, in the print colour of "not known"
  await catchPrint(page)
  await dialog.getByRole('button', { name: 'PDF drucken' }).click()
  await expect.poll(() => page.evaluate(() => (window as any).__printed.length)).toBe(1)
  const html = await page.evaluate(() => (window as any).__printed[0].html as string)
  // the print writes the space before the euro sign as &nbsp; (the locale's currency format, decision 0299)
  expect(html).toMatch(new RegExp(`<td data-complete="false" style="color:#6d28d9">mind\\. ${amount.replace(/ /g, '&nbsp;').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} – unvollständig \\(1 Material, 1 Beschlag ohne Preis\\)</td>`))

  // a price given: the total is a total again
  await page.evaluate(({ mat, hw }) => {
    const s = window.__projectStore.getState()
    s.setMaterialPrice(mat, 20)
    s.updateCustomHardware(hw, { unitPrice: 2.5 } as any)
  }, ids)
  await expect(dialog.getByTestId('cost-total-block')).toHaveAttribute('data-complete', 'true')
  await expect(total).toHaveText(/^[\d.]+,\d\d\s€$/)
  await expect(dialog.getByTestId('cost-total-incomplete')).toHaveCount(0)
  await expect(dialog.getByTestId('cost-hw-no-price')).toHaveCount(0)
})
