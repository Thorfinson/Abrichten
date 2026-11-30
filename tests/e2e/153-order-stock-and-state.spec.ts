import { test, expect, type Page } from '@playwright/test'
import { bootWithSample } from './helpers'
import { entries, startWithEntries } from './design-fixture'

/**
 * Stock on hand as quantities set against the need (decision 0203): the order list states two sheets on hand, orders
 * the rest of the five the layout takes and says its need; the manufacturing workspace shows the quantity and does
 * not change it. Every line says whether it is ready to order and what it waits for, also an entry of the design
 * module on one of its parts; a material marked one-off says so in the order list and in the sheet layout
 * (decision 0204). Invented shelf unit "Musterregal".
 */

/** The consumables and the stock on hand fold behind one "ändern" (decision 0267): opened when they are not shown */
async function openMore(order: ReturnType<Page['getByRole']>): Promise<void> {
  if (await order.getByTestId('stock-on-hand-summary').count()) return
  await order.getByTestId('order-more').getByRole('button').click()
}

async function loadShelves(page: Page): Promise<void> {
  await page.evaluate(() => {
    const shelf = (n: number) => ({ id: `b${n}`, name: `Boden ${n}`, width: 1200, height: 18, depth: 600, position: { x: 0, y: n * 40, z: 0 }, rotation: { x: 0, y: 0, z: 0 },
      materialId: 'multiplex-birke', color: '#eeddcc' })
    window.__projectStore.getState().loadProject({
      id: 'p-regal', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
      assemblies: [{ id: 'a', name: 'Regal', visible: true, joints: [], boards: Array.from({ length: 30 }, (_, i) => shelf(i + 1)) }]
    })
  })
}

test('two sheets on hand of five needed: the order list orders three and says its need', async ({ page }) => {
  await bootWithSample(page)
  await loadShelves(page)

  await page.evaluate(() => window.__uiStore.getState().setShowOrderListPanel(true))
  const order = page.getByRole('dialog', { name: 'Bestellliste' })
  const sheets = order.getByTestId('order-line-sheet')
  // the quantity by its column: a column empty in every line (the article number) is left out on the screen
  await expect(sheets.locator('td[data-col="qty"]')).toHaveText('5')
  await expect(order.getByTestId('order-more')).toContainText('nichts angegeben')
  await openMore(order)
  await expect(order.getByTestId('stock-on-hand-summary')).toHaveText('nichts angegeben')

  // half a sheet is refused with a sentence; two sheets are kept in the project
  await order.getByTestId('stock-on-hand-edit').click()
  const field = order.getByRole('textbox', { name: /^Auf Lager: Multiplex Birke/ })
  await field.fill('1,5')
  await order.getByTestId('stock-on-hand-save').click()
  await expect(order.getByRole('alert')).toContainText('eine ganze Zahl über 0')
  await field.fill('2')
  await order.getByTestId('stock-on-hand-save').click()
  expect(await page.evaluate(() => window.__projectStore.getState().project.stockOnHand)).toEqual([{ kind: 'sheet', materialId: 'multiplex-birke', thicknessMm: 18, qty: 2 }])

  await expect(sheets.locator('td[data-col="qty"]')).toHaveText('3')
  await expect(sheets).toContainText('Bedarf 5, 2 auf Lager')
  await expect(order.getByTestId('stock-on-hand-summary')).toContainText('2 Platten')
  await expect(order.getByTestId('order-notes')).toContainText('Der Lagerbestand ist gegen den Bedarf gerechnet')
  await page.keyboard.press('Escape')

  // the manufacturing workspace reads it: shown, not changed there (docked beside the model, no dialog: decision 0328)
  await page.evaluate(() => window.__uiStore.getState().setWorkspace('manufacturing'))
  await page.evaluate(() => window.__uiStore.getState().setShowOrderListPanel(true))
  const docked = page.getByRole('region', { name: 'Bestellliste' })
  await openMore(docked)
  await expect(docked.getByTestId('stock-on-hand-summary')).toContainText('2 Platten')
  await expect(docked.getByTestId('stock-on-hand-edit')).toHaveCount(0)
  await expect(docked.getByTestId('order-line-sheet').locator('td[data-col="qty"]')).toHaveText('3')
})

test('a line says whether it is ready to order; a one-off material says so where it is ordered and cut', async ({ page }) => {
  await bootWithSample(page)
  await loadShelves(page)
  // one part waits for the site survey
  await page.evaluate(() => window.__projectStore.getState().updateBoard('a', 'b30', { origin: 'survey' }))

  await page.evaluate(() => window.__uiStore.getState().setShowOrderListPanel(true))
  const order = page.getByRole('dialog', { name: 'Bestellliste' })
  const sheets = order.getByTestId('order-line-sheet')
  await expect(sheets.getByTestId('order-state')).toHaveText('bestellreif')
  await expect(sheets.getByTestId('order-state')).toHaveAttribute('data-state', 'ready')
  const survey = order.getByTestId('order-line-survey')
  // open: the state's dot and a number, what it waits for in its tooltip (decisions 0266, 0331; it was a chip with a word)
  await expect(survey.getByTestId('order-state')).toHaveAttribute('data-state', 'open')
  await expect(survey.getByTestId('order-state-count')).toHaveAttribute('title', /nach dem Aufmaß/)
  await expect(survey.getByTestId('order-state-count')).toHaveText('1')
  await expect(order.getByTestId('order-notes')).toContainText('„bestellreif“ heißt')
  await page.keyboard.press('Escape')

  // the plywood cannot be bought again
  await page.evaluate(() => window.__uiStore.getState().setShowMaterialsPanel(true))
  const materials = page.getByRole('dialog', { name: 'Materialien' })
  // the lines of how a material is bought show when the project states it; else one control per row opens them (MaterialsPanel)
  await materials.getByTestId('material-row-multiplex-birke').getByTestId('material-supply').click()
  const ply = materials.getByTestId('stock-multiplex-birke')
  await ply.getByTestId('stock-edit').click()
  await ply.getByRole('checkbox', { name: 'Einzelstück, Bezugsform 1' }).check()
  await ply.getByTestId('stock-save').click()
  await expect(ply.getByTestId('stock-summary')).toContainText('(Einzelstück)')
  await page.keyboard.press('Escape')

  await page.evaluate(() => window.__uiStore.getState().setShowOrderListPanel(true))
  await expect(sheets).toContainText('Einzelstück: nicht nachkaufbar')
  await expect(order.getByTestId('order-notes')).toContainText('bei einem Fehlschnitt gibt es kein zweites Stück')
  await page.keyboard.press('Escape')

  await page.evaluate(() => window.__uiStore.getState().setShowNestingPanel(true))
  await expect(page.getByTestId('nesting-one-off')).toContainText('Es gibt keine zweite Platte')
})

test('an entry of the design module that is not OK yet makes the lines of its parts open', async ({ page }) => {
  await startWithEntries(page, JSON.stringify(entries(), null, 2))
  await page.evaluate(() => window.__uiStore.getState().setShowOrderListPanel(true))
  const order = page.getByRole('dialog', { name: 'Bestellliste' })
  // the shelf of 16 mm: E2 asks for 18 mm and is not met, E2 and E5 are not checked
  const shelf = order.getByTestId('order-line-sheet').filter({ hasText: '× 16 mm' })
  await expect(shelf.getByTestId('order-state')).toHaveAttribute('data-state', 'open')
  // one marker — the state's dot and a number (decision 0331; it was a chip): each entry once with its title, every
  // note it has (decision 0266)
  // three things: the fixture's material is not known to the app, and the two entries
  const mark = shelf.getByTestId('order-state-count')
  await expect(mark).toHaveText('3')
  await expect(mark).toHaveAttribute('title', /Artikel nicht bekannt/)
  await expect(mark).toHaveAttribute('data-state', 'critical')
  await expect(mark).toHaveAttribute('title', /E2 Fachboden mindestens 18 mm – nicht erfüllt \(16 mm\), ungeprüft/)
  await expect(mark).toHaveAttribute('title', /E5 Fachboden 19 mm – ungeprüft/)
  // the sides of 18 mm: E1 is not checked
  const sides = order.getByTestId('order-line-sheet').filter({ hasText: '× 18 mm' })
  await expect(sides.getByTestId('order-state-count')).toHaveAttribute('title', /E1 Seiten aus 18 mm Multiplex – ungeprüft/)
  // said once above the list: how many lines wait for an entry
  await expect(order.getByTestId('order-design-summary')).toHaveText(/^\d+ von \d+ Zeilen (hat|haben) offene Entwurfseinträge$/)
})
