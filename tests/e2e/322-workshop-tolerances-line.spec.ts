import { test, expect, type Locator, type Page } from '@playwright/test'
import { bootWithSample } from './helpers'

/**
 * The workshop tolerances stay with the key dimensions; the sheet layout and the bar plan point to them (decision
 * 0395). Beside the sheet and beside the bars one line states the tolerances that hold, or that none are stated, and its
 * "change" leaves the panel for the key dimensions, at the block where they are edited — in view although the list of
 * key dimensions is longer than the window, its first field ready to type in. The line itself holds no field. In the
 * manufacturing workspace the bars change and the tolerances do not (decision 0320): the line leads to a block that is
 * greyed there, and says so before the click.
 * Invented data: a shelf unit "Musterregal" with a batten and more key dimensions than the window shows at once.
 */

async function loadShelf(page: Page): Promise<void> {
  await page.evaluate(() => {
    const p = (id: string, name: string, x0: number, x1: number, y0: number, y1: number, materialId = 'multiplex-birke', depth = 400) => ({ id, name, width: x1 - x0, height: y1 - y0, depth,
      position: { x: x0, y: y0, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, materialId, color: '#eeddcc' })
    window.__projectStore.getState().loadProject({
      id: 'tol', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
      // forty key dimensions: the block of the tolerances stands below them, out of view until it is asked for
      keyDimensions: Array.from({ length: 40 }, (_, i) => ({ id: `k${i + 1}`, name: `Lichte Breite ${i + 1}`, a: { boardId: 'links', face: '+x' }, b: { boardId: 'rechts', face: '-x' }, target: 562, minus: 0.5, plus: 0.5 })),
      assemblies: [{ id: 'r', name: 'Regal', visible: true, joints: [], boards: [
        p('links', 'Seite links', 0, 19, 0, 720), p('rechts', 'Seite rechts', 581, 600, 0, 720),
        p('boden', 'Boden', 19, 581, 0, 19), p('latte', 'Latte', 19, 581, 700, 740, 'fichte', 60)
      ] }]
    } as any)
  })
}
const ui = (page: Page, fn: string, on = true) => page.evaluate(([f, v]) => (window.__uiStore.getState() as any)[f](v), [fn, on] as const)
const tolerances = (page: Page) => page.evaluate(() => window.__projectStore.getState().project.tolerances)
/** The block of the tolerances is in view, whole, with every one of its fields: it is brought toward the middle of the
 *  list's box, so it does not stand at the box's edge, where the half pixel a scroll position is rounded by would cut it */
async function inView(block: Locator): Promise<void> {
  await expect(block).toBeInViewport({ ratio: 1 })
  for (const kind of ['cutMm', 'thicknessMm', 'positionMm']) await expect(block.getByTestId(`tolerance-${kind}`)).toBeInViewport({ ratio: 1 })
}

test('the sheet layout and the bar plan state the tolerances in one line, and "change" opens the key dimensions at their block', async ({ page }) => {
  await bootWithSample(page)
  await loadShelf(page)

  // the sheet layout: none stated, said beside the sheet; no field of its own
  await ui(page, 'setShowNestingPanel')
  const nesting = page.getByRole('dialog', { name: 'Plattenbelegung' })
  const sheetLine = nesting.getByTestId('workshop-settings').getByTestId('workshop-tolerances-line')
  await expect(sheetLine).toContainText('Toleranzen der Werkstatt:')
  await expect(sheetLine.getByTestId('workshop-tolerances-text')).toHaveText('keine angegeben')
  await expect(sheetLine.getByTestId('workshop-change-tolerances')).toHaveText('— ändern')
  await expect(nesting.locator('[data-testid^="tolerance-"]')).toHaveCount(0)
  // the sheet's own fields are where they were
  await expect(nesting.getByLabel(/Plattenbreite/)).toBeEnabled()

  // "change" leaves the sheet layout for the key dimensions, at the block of the tolerances
  await sheetLine.getByTestId('workshop-change-tolerances').click()
  await expect(nesting).toHaveCount(0)
  const keyDims = page.getByRole('dialog', { name: 'Schlüsselmaße' })
  await expect(keyDims.getByTestId('key-dimension-table').locator('tbody tr')).toHaveCount(40)
  const block = keyDims.getByTestId('workshop-tolerances')
  await inView(block)
  const cut = block.getByTestId('tolerance-cutMm')
  await expect(cut).toBeFocused()
  // typed where they are kept: the one place that edits them
  await page.keyboard.type('0,5')
  await page.keyboard.press('Enter')
  await expect.poll(() => tolerances(page)).toEqual({ cutMm: 0.5 })
  await block.getByTestId('tolerance-positionMm').fill('1')
  await block.getByTestId('tolerance-positionMm').press('Enter')
  await expect.poll(() => tolerances(page)).toEqual({ cutMm: 0.5, positionMm: 1 })
  await keyDims.getByRole('button', { name: /^Schließen$/ }).last().click()

  // the bar plan states what holds now, each kind with its ± mm, and the kind that is not stated as such
  await ui(page, 'setShowBarPlanPanel')
  const bars = page.getByRole('dialog', { name: 'Stangenplan' })
  const barLine = bars.getByTestId('workshop-settings').getByTestId('workshop-tolerances-line')
  await expect(barLine.getByTestId('workshop-tolerances-text')).toHaveText('Zuschnitt ± 0,5 mm · Dicke nicht angegeben · Lage ± 1 mm')
  await expect(bars.locator('[data-testid^="tolerance-"]')).toHaveCount(0)
  await expect(bars.getByTestId('workshop-barStockMm')).toBeEnabled()
  // its "change" leads to the same block; opened without it, the key dimensions start at their top
  await barLine.getByTestId('workshop-change-tolerances').click()
  await expect(bars).toHaveCount(0)
  await inView(block)
  await expect(cut).toHaveValue('0,5')
  await keyDims.getByRole('button', { name: /^Schließen$/ }).last().click()
  await ui(page, 'setShowKeyDimensionsPanel')
  await expect(keyDims.getByTestId('key-dimension-table').locator('tbody tr').first()).toBeInViewport()
  await expect(block).not.toBeInViewport()
  await keyDims.getByRole('button', { name: /^Schließen$/ }).last().click()

  // and the sheet layout says the same line
  await ui(page, 'setShowNestingPanel')
  await expect(sheetLine.getByTestId('workshop-tolerances-text')).toHaveText('Zuschnitt ± 0,5 mm · Dicke nicht angegeben · Lage ± 1 mm')
})

test('in the manufacturing workspace the bars change and the tolerances do not: the line leads to a greyed block and says so', async ({ page }) => {
  await bootWithSample(page)
  await loadShelf(page)
  await page.evaluate(() => window.__projectStore.getState().setTolerances({ cutMm: 0.5 }))
  await page.getByTestId('workspace-manufacturing').click()
  const column = page.getByTestId('manufacturing-column')

  // the bar plan, docked: its bars are live (decision 0320), the tolerances are stated beside them
  await column.getByTestId('manufacturing-out-barPlan').click()
  const bars = page.getByRole('region', { name: 'Stangenplan' })
  await expect(bars.getByTestId('workshop-barStockMm')).toBeEnabled()
  const line = bars.getByTestId('workshop-tolerances-line')
  await expect(line.getByTestId('workshop-tolerances-text')).toHaveText('Zuschnitt ± 0,5 mm · Dicke nicht angegeben · Lage nicht angegeben')
  const change = line.getByTestId('workshop-change-tolerances')
  await expect(change).toHaveAttribute('title', /stehen bei den Schlüsselmaßen und werden dort geändert – In der Fertigung nur zum Lesen – ändern im Entwurf/)

  // "change" docks the key dimensions in its place, at the block: read only here, with the hint that names the design
  await change.click()
  await expect(bars).toHaveCount(0)
  const keyDims = page.getByRole('region', { name: 'Schlüsselmaße' })
  const block = keyDims.getByTestId('workshop-tolerances')
  await inView(block)
  await expect(block).toHaveAttribute('title', /In der Fertigung nur zum Lesen – ändern im Entwurf/)
  for (const kind of ['cutMm', 'thicknessMm', 'positionMm']) await expect(block.getByTestId(`tolerance-${kind}`)).toBeDisabled()
  // the store refuses the change there as before
  await page.evaluate(() => window.__projectStore.getState().setTolerances({ cutMm: 2 }))
  expect(await tolerances(page)).toEqual({ cutMm: 0.5 })

  // the sheet layout carries the same line beside the sheet
  await column.getByTestId('manufacturing-out-nesting').click()
  const nesting = page.getByRole('region', { name: 'Plattenbelegung' })
  await expect(nesting.getByTestId('workshop-tolerances-line').getByTestId('workshop-tolerances-text')).toHaveText('Zuschnitt ± 0,5 mm · Dicke nicht angegeben · Lage nicht angegeben')
})
