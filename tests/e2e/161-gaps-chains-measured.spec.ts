import { test, expect, type Page } from '@playwright/test'
import { bootWithSample, selectBoard } from './helpers'

/*
 * Key dimensions, stages 2 to 4, through the window (decisions 0225 and 0226). Invented shelf unit "Musterregal":
 * three fronts side by side with reveals of 3, 3 and — the third front half a millimetre too wide — 2.5 mm up to an
 * end panel.
 */

const loadFronts = async (page: Page): Promise<void> => {
  await page.evaluate(() => {
    const p = (id: string, name: string, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, extra = {}) => ({ id, name, width: x1 - x0, height: y1 - y0, depth: z1 - z0,
      position: { x: x0, y: y0, z: z0 }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex-birke', color: '#eeddcc', ...extra })
    window.__projectStore.getState().loadProject({
      id: 'gaps', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '', updatedAt: '',
      assemblies: [{ id: 'r', name: 'Regal', visible: true, joints: [], boards: [
        p('f1', 'Front eins', 0, 400, 0, 700, 400, 419, { role: 'visible' }),
        p('f2', 'Front zwei', 403, 803, 0, 700, 400, 419, { role: 'visible' }),
        p('f3', 'Front drei', 806, 1206.5, 0, 700, 400, 419, { role: 'visible' }),
        p('wange', 'Wange', 1209, 1228, 0, 700, 0, 419, { role: 'visible' }),
        p('deckel', 'Deckel', 0, 1228, 704, 723, 0, 419, { role: 'carcass' })
      ] }]
    })
  })
}

test('the gaps there are: the reveals with their sizes, one taken as a key dimension with a limit on one side', async ({ page }) => {
  await bootWithSample(page)
  await loadFronts(page)
  await page.evaluate(() => window.__uiStore.getState().setShowKeyDimensionsPanel(true))
  const panel = page.getByRole('dialog', { name: 'Schlüsselmaße' })
  // not worked out until asked for
  await expect(panel.getByTestId('gap-table')).toHaveCount(0)
  await panel.getByTestId('gap-report-toggle').click()
  await expect(panel.getByTestId('gap-report-summary')).toContainText('3 Fugen zwischen 4 Teilen: 3 mm × 2 · 2,5 mm × 1.')
  const rows = panel.getByTestId('gap-table').locator('tbody tr')
  await expect(rows).toHaveCount(3)
  // the smallest first, and it is the one that differs
  await expect(rows.nth(0)).toContainText('2,5')
  await expect(rows.nth(0)).toContainText('Regal 3 Front drei rechte Seite – Regal 4 Wange linke Seite')
  await expect(rows.nth(0)).toHaveAttribute('data-odd', 'true')
  await expect(rows.nth(1)).not.toHaveAttribute('data-odd', 'true')
  // with all parts, also the 4 mm up to the top
  await panel.getByTestId('gap-report-all').check()
  await expect(rows).toHaveCount(7)
  await panel.getByTestId('gap-report-all').uncheck()
  await expect(rows).toHaveCount(3)

  // the odd reveal as a key dimension: its faces and size taken over, the limits the designer's
  await rows.nth(0).getByTestId('gap-as-key-dimension').click()
  const form = panel.getByTestId('key-dimension-form')
  await expect(form.getByRole('textbox', { name: 'Bezeichnung' })).toHaveValue('Fuge Regal 3 Front drei – Regal 4 Wange')
  await expect(form.getByRole('textbox', { name: 'Sollmaß (mm)' })).toHaveValue('2,5')
  await expect(form.getByRole('combobox', { name: 'Fläche A' })).toHaveValue('+x')
  await expect(form.getByRole('combobox', { name: 'Fläche B' })).toHaveValue('-x')
  await form.getByRole('textbox', { name: 'Sollmaß (mm)' }).fill('3')
  await form.getByTestId('key-dimension-limit').selectOption('atLeast')
  await panel.getByTestId('key-dimension-save').click()
  expect(await page.evaluate(() => window.__projectStore.getState().project.keyDimensions)).toMatchObject([
    { a: { boardId: 'f3', face: '+x' }, b: { boardId: 'wange', face: '-x' }, target: 3, limit: 'atLeast' }
  ])
  // "at least 3" is written with its sign and is out at 2.5; the gap's row names its key dimension
  const dims = panel.getByTestId('key-dimension-table').locator('tbody tr')
  await expect(dims.nth(0)).toContainText('≥ 3')
  await expect(dims.nth(0)).toHaveAttribute('data-state', 'out')
  await expect(rows.nth(0).getByTestId('gap-named')).toHaveText('K1')
  await expect(rows.nth(1).getByTestId('gap-as-key-dimension')).toBeVisible()
  // the front made half a millimetre narrower: the reveal is 3, and "at least 3" holds
  await page.evaluate(() => window.__projectStore.getState().updateBoard('r', 'f3', { width: 400 }))
  await expect(dims.nth(0)).toHaveAttribute('data-state', 'ok')
  await expect(panel.getByTestId('gap-report-summary')).toContainText('3 mm × 3')
})

/** An invented shelf unit: two sides, a bottom and a shelf between them; K1 is the clear width between the sides */
const loadKorpus = async (page: Page): Promise<void> => {
  await page.evaluate(() => {
    const p = (id: string, name: string, x0: number, x1: number, y0: number, y1: number, extra = {}) => ({ id, name, width: x1 - x0, height: y1 - y0, depth: 400,
      position: { x: x0, y: y0, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex-birke', color: '#eeddcc', ...extra })
    window.__projectStore.getState().loadProject({
      id: 'chain', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '', updatedAt: '',
      keyDimensions: [{ id: 'k1', name: 'Lichte Breite', a: { boardId: 'links', face: '+x' }, b: { boardId: 'rechts', face: '-x' }, target: 562, minus: 0.5, plus: 0.5 }],
      assemblies: [{ id: 'r', name: 'Regal', visible: true, joints: [], boards: [
        p('links', 'Seite links', 0, 19, 0, 720),
        p('rechts', 'Seite rechts', 581, 600, 0, 720),
        p('boden', 'Boden', 19, 581, 0, 19),
        p('fach', 'Fachboden', 19, 581, 300, 319)
      ] }]
    })
  })
}

test('a key dimension names its chain; with the workshop tolerances it is judged worst case, and a measured size moves it', async ({ page }) => {
  await bootWithSample(page)
  await loadKorpus(page)
  await page.evaluate(() => window.__uiStore.getState().setShowKeyDimensionsPanel(true))
  const panel = page.getByRole('dialog', { name: 'Schlüsselmaße' })
  const chain = panel.getByTestId('key-dimension-chain')
  // found from the parts that touch: the bottom's width; no tolerance stated, so no worst case
  await expect(chain).toContainText('Maßkette: Regal 3 Boden (Breite 562)')
  await expect(chain).toHaveAttribute('data-chain', 'noTolerances')
  await expect(chain).toContainText('jedes der 1 Glieder darf höchstens ±0,5 abweichen')
  // cut to ±0.5 it holds; cut to ±1 the worst case exceeds the limits and nothing takes it up
  const cut = panel.getByTestId('tolerance-cutMm')
  await cut.fill('0,5')
  await cut.press('Enter')
  await expect(chain).toHaveAttribute('data-chain', 'holds')
  await expect(chain).toContainText('Worst Case ±0,5 (561,5–562,5): hält ohne Ausgleich')
  await cut.fill('1')
  await cut.press('Enter')
  await expect(chain).toHaveAttribute('data-chain', 'uncompensated')
  expect(await page.evaluate(() => window.__projectStore.getState().project.tolerances)).toEqual({ cutMm: 1 })
  await page.evaluate(() => window.__uiStore.getState().setShowKeyDimensionsPanel(false))

  // the bottom's card says its width must be held, and takes what was measured
  await selectBoard(page, 'r', 'boden')
  const card = page.getByTestId('part-modelling')
  await expect(card.getByTestId('chain-size')).toHaveText('Breite: in der Maßkette von K1 – auf ±0,5 mm halten')
  const width = card.getByTestId('measured-width')
  await width.fill('563')
  await width.press('Enter')
  expect(await page.evaluate(() => window.__projectStore.getState().project.measured)).toEqual({ boden: { width: 563 } })
  // the part keeps the model's size
  expect(await page.evaluate(() => window.__projectStore.getState().project.assemblies[0].boards[2].width)).toBe(562)
  await page.evaluate(() => window.__uiStore.getState().setShowKeyDimensionsPanel(true))
  await expect(chain).toHaveAttribute('data-chain', 'forecastOut')
  await expect(chain).toContainText('gemessen 563')
  await expect(chain).toContainText('aus den gemessenen Maßen erwartet: 563')
  // one undo takes the measured size back
  await page.evaluate(() => window.__projectStore.temporal.getState().undo())
  await expect(chain).toHaveAttribute('data-chain', 'uncompensated')
})
