import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { bootWithSample } from './helpers'

/*
 * The order list (spec 04): hardware grouped by article number with its accessories, plus the sheets and bars of
 * the sheet layout and the bar plan, with unit, quantity and price where known and "Kein Preis" otherwise; opened
 * from the panels menu, printed and exported as CSV from the same cells. Invented "Musterregal" and runner.
 */
test('the order list groups the runner by article number with its couplings, lists the sheets, prints and exports', async ({ page }) => {
  await bootWithSample(page)
  await page.evaluate(() => {
    const store = window.__projectStore.getState()
    const p = store.project
    store.loadProject({
      ...p,
      customHardware: [{ id: 'ms', name: 'Musterschiene', nameEn: 'Sample runner', category: 'slides', unitPrice: 20, articleNo: 'MS-450',
        accessories: [{ name: 'Kupplung', articleNo: 'K-2', quantity: 2, unitPrice: 0.8 }, { name: 'Gleichlaufstange', quantity: 1 }] }],
      assemblies: p.assemblies.map((a: any, i: number) => i !== 0 ? a : {
        ...a, boards: a.boards.map((b: any) => b.id === 'b-boden' ? { ...b, hardware: [{ hardwareId: 'ms', quantity: 2 }] } : b)
      })
    })
  })
  // from the panels menu
  await page.evaluate(() => window.__uiStore.getState().setShowPanelHub(true))
  // by its own name at the start: the workshop binder's description names the order list too, as one of its sections
  await page.getByRole('dialog', { name: /Werkzeuge|Tools/ }).getByRole('button', { name: /^Bestellliste/ }).click()
  const dialog = page.getByRole('dialog', { name: 'Bestellliste' })
  await expect(dialog).toBeVisible()
  const hw = dialog.getByTestId('order-line-hardware')
  await expect(hw.filter({ hasText: 'MS-450' })).toContainText('Musterschiene')
  await expect(hw.filter({ hasText: 'MS-450' }).locator('td').nth(2)).toHaveText('2')
  await expect(hw.filter({ hasText: 'K-2' }).locator('td').nth(2)).toHaveText('4')
  await expect(hw.filter({ hasText: 'K-2' })).toContainText('Zubehör zu Musterschiene')
  // no price: said once, in the unit price; the total is empty (decision 0331; it stood in both cells)
  await expect(hw.filter({ hasText: 'Gleichlaufstange' }).locator('td').nth(4)).toHaveText('Kein Preis')
  await expect(hw.filter({ hasText: 'Gleichlaufstange' }).locator('td').nth(5)).toHaveText('')
  await expect(dialog.getByTestId('order-line-sheet').first()).toContainText(/Platte 2800 × 2070 × \d+ mm/)
  await expect(dialog.getByTestId('order-notes')).toContainText('Zeilen ohne Preis fehlen in der Summe')

  // print: the same cells
  await page.evaluate(() => {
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
  await dialog.getByRole('button', { name: /PDF drucken|Print PDF/ }).click()
  await expect.poll(() => page.evaluate(() => (window as any).__printed.length)).toBe(1)
  const html = await page.evaluate(() => (window as any).__printed[0].html as string)
  expect(html).toContain('<td>K-2</td><td>Kupplung (Zubehör zu Musterschiene)</td><td class="r">4</td>')
  expect(html).toContain('Kein Preis')

  // CSV
  const download = page.waitForEvent('download')
  await dialog.getByRole('button', { name: /Als CSV exportieren|Export as CSV/ }).click()
  const csv = await readFile((await (await download).path())!, 'utf8')
  const line = csv.split('\n').find((l) => l.includes('MS-450'))
  const sep = line!.includes(';') ? ';' : ','
  // the last cell is the line's state (decision 0204)
  expect(line!.split(sep)).toEqual(['"Beschläge und Zubehör"', '"MS-450"', '"Musterschiene"', '2', '"Stück"', '"20,00 €"', '"40,00 €"', '"bestellreif"'])
  expect(csv).toContain('"Zeilen ohne Preis fehlen in der Summe: sie ist darum zu niedrig."')
})
