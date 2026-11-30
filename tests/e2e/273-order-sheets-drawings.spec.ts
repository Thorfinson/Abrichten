import { test, expect, type Page } from '@playwright/test'
import { bootWithSample } from './helpers'

/**
 * The order list, the sheet layout and the shop drawings after the UI review of 2026-11-30 (decisions 0331, 0333).
 *
 * - The order list: a line is one line — the item's short name with the size it is ordered in, the unit alone, "Kein
 *   Preis" once, the state as a dot with a number; the whole description unfolds under the line; the lines that wait
 *   for a design entry are said once above. 20 lines in view at 1440 × 900. The print keeps every cell.
 * - The sheet layout: a piece's big label is its part's number as the cutting list has it; one measure, the waste,
 *   per sheet, per material and in total.
 * - The shop drawings: the panel starts with the first part's sheet at a size one can read; its holes are a table;
 *   "Alle Teile" is the overview; "PDF drucken" prints every part, "Dieses Blatt drucken" the one shown.
 *
 * Invented data: a cabinet "Musterschrank" with thirty fittings whose names carry remarks, and a shelf "Musterregal".
 */
test.use({ viewport: { width: 1440, height: 900 } })

// ── the sheet layout ────────────────────────────────────
const shelfBoard = (id: string, name: string, [x, y, z]: number[], [w, h, d]: number[]) => ({
  id, name, width: w, height: h, depth: d, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', color: '#d2b48c'
})
const screws = (id: string, a: string, b: string, position: { x: number; y: number; z: number }) => ({ id, type: 'screw', boardA: a, boardB: b, position,
  fasteners: [{ id: `${id}f`, type: 'wood_screw', diameter: 4, length: 40, quantity: 2, headType: 'countersunk', material: 'steel' }] })
const shelf = {
  id: 'musterregal', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  // the assembly's name is longer than its short word: a piece's label is "Regal 3", never "Regal Werkstatt"
  assemblies: [{ id: 'regal', name: 'Regal Werkstatt', visible: true, boards: [
    shelfBoard('sl', 'Musterseite links', [0, 0, 0], [18, 700, 300]), shelfBoard('sr', 'Musterseite rechts', [582, 0, 0], [18, 700, 300]),
    shelfBoard('bo', 'Musterboden', [18, 0, 0], [564, 18, 300]), shelfBoard('de', 'Musterdeckel', [0, 700, 0], [600, 18, 300])
  ], joints: [screws('j1', 'bo', 'sl', { x: 18, y: 9, z: 150 }), screws('j2', 'bo', 'sr', { x: 582, y: 9, z: 150 }), screws('j3', 'de', 'sl', { x: 9, y: 700, z: 150 }), screws('j4', 'de', 'sr', { x: 591, y: 700, z: 150 })] }]
}
async function startShelf(page: Page): Promise<void> {
  await bootWithSample(page)
  await page.evaluate((p) => window.__projectStore.getState().loadProject(p), shelf)
}

test('sheet layout: a piece\'s big label is its part\'s number, and the waste is the one measure', async ({ page }) => {
  await startShelf(page)
  // the labels the cutting list gives the parts
  await page.evaluate(() => window.__uiStore.getState().setShowCuttingList(true))
  const cut = page.getByRole('dialog', { name: 'Zuschnittliste' })
  const labels = Object.fromEntries(await cut.getByTestId('cut-row').evaluateAll((rows) => rows.map((r) => [r.querySelector('[data-testid="cut-name"]')!.textContent, r.querySelector('[data-testid="cut-label"]')!.textContent])))
  expect(labels).toEqual({ 'Musterseite links': 'Regal 1', 'Musterseite rechts': 'Regal 2', Musterboden: 'Regal 3', Musterdeckel: 'Regal 4' })
  await page.keyboard.press('Escape')

  await page.evaluate(() => window.__uiStore.getState().setShowNestingPanel(true))
  const nesting = page.getByRole('dialog', { name: 'Plattenbelegung' })
  const picture = nesting.getByTestId('nesting-preview').locator('svg')
  await expect(picture).toBeVisible()
  // on the sheet: the label in bold, as large as the piece allows; the part's name the small line under it
  const texts = await picture.locator('text').evaluateAll((els) => els.map((e) => ({ text: (e.textContent ?? '').replace(' ↺', ''), size: Number(e.getAttribute('font-size')), bold: e.getAttribute('font-weight') === 'bold' })))
  for (const [name, label] of Object.entries(labels)) {
    const big = texts.find((x) => x.text === label), small = texts.find((x) => x.text === name)
    expect(big?.bold, `${label} is the big label`).toBe(true)
    expect(small, `${name} is the small line`).toBeTruthy()
    expect(big!.size).toBeGreaterThan(small!.size * 1.5)
  }
  expect(texts.some((x) => x.text.includes('Regal Werkstatt')), 'the assembly\'s name is not on the sheet').toBe(false)

  // one measure: the waste — in total, of the sheet shown, beside its material and beside each sheet; no "Effizienz"
  await expect(nesting.getByRole('status')).toHaveText(/^Gesamt: 1 Platten · Verschnitt \d+,\d %$/)
  const total = await nesting.getByTestId('nesting-waste').innerText()
  await expect(nesting.getByTestId('nesting-sheet-waste')).toHaveText(total)   // one sheet: its waste is the total's
  await expect(nesting.getByTestId('nesting-group-waste')).toHaveText(new RegExp(`^· Verschnitt ${Math.round(Number(total.replace(' %', '').replace(',', '.')))} %$`))
  await expect(nesting.getByRole('navigation').getByRole('button', { name: /^Platte 1/ })).toContainText(/Verschnitt \d+ %/)
  await expect(nesting).not.toContainText(/Effizienz|Efficiency/)
  // a figure, not a state: no state colour on it (decision 0268)
  await expect(nesting.getByTestId('nesting-waste')).not.toHaveClass(/state-|danger|success|accent/)
  await expect(nesting.getByTestId('nesting-sheet-waste')).not.toHaveClass(/state-|danger|success|accent/)
})
