import { test, expect, type Locator, type Page } from '@playwright/test'
import { bootWithSample } from './helpers'

/**
 * One state, said once (decision 0329). An output docked in the manufacturing workspace has no release band of its
 * own: the workspace's band above the pane says the state and leads to the release gate; in the design workspace an
 * output's dialog keeps its band, and the previewed paper keeps every mark. The column's release card is neutral for a
 * draft never released, warns with what changed when a release no longer holds, and is green while it holds; an
 * output's findings are a count with the dot of the worst one, no amber chip.
 *
 * An invented shelf, "Musterregal", with a key dimension that is out of its limits.
 */
async function loadMusterregal(page: Page): Promise<void> {
  await page.evaluate(() => {
    const p = (id: string, name: string, x0: number, x1: number, y0: number, y1: number) => ({ id, name, width: x1 - x0, height: y1 - y0, depth: 400,
      position: { x: x0, y: y0, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex-birke', color: '#eeddcc' })
    window.__projectStore.getState().loadProject({
      id: 'p-musterregal', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
      // 281 mm in the model, 250 ± 1 asked for: out of its limits
      keyDimensions: [{ id: 'k1', name: 'Musterabstand', a: { boardId: 'boden', face: '+y' }, b: { boardId: 'fach', face: '-y' }, target: 250, minus: 1, plus: 1 }],
      assemblies: [{ id: 'regal', name: 'Regal', visible: true, joints: [], boards: [
        p('links', 'Musterseite links', 0, 19, 0, 720), p('rechts', 'Musterseite rechts', 581, 600, 0, 720),
        p('boden', 'Musterboden', 19, 581, 0, 19), p('fach', 'Musterfach', 19, 581, 300, 319)] }]
    } as any)
  })
}
const DRAFT = 'Entwurf – nicht freigegeben'
/** How often the previewed page of an output says the state (a sandboxed frame: read from its source) */
const onPaper = async (holder: Locator): Promise<number> => ((await holder.locator('iframe').getAttribute('srcdoc')) ?? '').split(DRAFT).length - 1
const colour = (loc: Locator) => loc.evaluate((el) => getComputedStyle(el).color)

test('docked, an output has no band of its own: the workspace\'s band says the state and leads to the gate; the paper keeps its marks', async ({ page }) => {
  await bootWithSample(page)
  await loadMusterregal(page)
  // in the design workspace the dialog's band is the only place that says it, with its way to the gate
  await page.evaluate(() => window.__uiStore.getState().setShowBinderPanel(true))
  const dialog = page.getByRole('dialog', { name: 'Werkstattmappe' })
  await expect(dialog.getByTestId('release-mark')).toHaveAttribute('data-state', 'draft')
  await expect(dialog.getByTestId('release-mark')).toContainText(DRAFT)
  await expect(dialog.getByTestId('release-open')).toBeVisible()
  const paper = await onPaper(dialog)
  expect(paper).toBeGreaterThanOrEqual(3)
  await page.keyboard.press('Escape')

  await page.getByTestId('workspace-manufacturing').click()
  const band = page.getByTestId('manufacturing-band')
  await expect(band.getByTestId('manufacturing-release')).toHaveText(DRAFT)
  // every output that carries the state: docked, none repeats it as a band
  for (const [output, title] of [['cutList', 'Zuschnittliste'], ['nesting', 'Plattenbelegung'], ['drilling', 'Bohrliste'], ['drawings', 'Werkstattzeichnungen'],
    ['order', 'Bestellliste'], ['planSet', 'Plansatz'], ['binder', 'Werkstattmappe']] as const) {
    await page.getByTestId(`manufacturing-out-${output}`).click()
    const pane = page.getByRole('region', { name: title })
    await expect(pane).toBeVisible()
    await expect(pane.getByTestId('release-mark')).toHaveCount(0)
    await expect(page.getByTestId('release-mark')).toHaveCount(0)
  }
  // the binder is open: its paper says what it said in the dialog, mark for mark
  const pane = page.getByRole('region', { name: 'Werkstattmappe' })
  expect(await onPaper(pane)).toBe(paper)
  // the cut list's pane does not say the state at all: the band above it does, once
  await page.getByTestId('manufacturing-out-cutList').click()
  await expect(page.getByRole('region', { name: 'Zuschnittliste' }).getByText(DRAFT)).toHaveCount(0)
  await expect(band.getByText(DRAFT)).toHaveCount(1)

  // the band leads to the release gate, a dialog over the workspace
  await band.getByTestId('manufacturing-band-release').click()
  const gate = page.getByRole('dialog', { name: 'Freigabe zum Zuschnitt' })
  await expect(gate).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(gate).toHaveCount(0)
  await expect(page.getByRole('region', { name: 'Zuschnittliste' })).toBeVisible()
})

test('the release card: neutral for a draft, green while released, the warning state with what changed when the release no longer holds', async ({ page }) => {
  await bootWithSample(page)
  await loadMusterregal(page)
  await page.getByTestId('workspace-manufacturing').click()
  const card = page.getByTestId('manufacturing-release-card')
  const title = card.getByTestId('manufacturing-release-title')
  // never released: the words, in the text's own colour, in the chrome's frame — no state colour
  await expect(card).toHaveAttribute('data-state', 'draft')
  await expect(card).toHaveAttribute('data-look', 'neutral')
  await expect(title).toHaveText(DRAFT)
  const frame = (loc: Locator) => loc.evaluate((el) => getComputedStyle(el).borderTopColor)
  const neutral = { text: await colour(title), frame: await frame(card) }
  expect(neutral.text).not.toBe('rgb(252, 165, 165)')
  expect(neutral.frame).toBe(await page.getByTestId('manufacturing-column').evaluate((el) => getComputedStyle(el).borderRightColor))
  await expect(card.getByTestId('manufacturing-release-changes')).toHaveCount(0)

  // released (in the design workspace, where it is done): the released green
  await page.evaluate(() => {
    const ui = window.__uiStore.getState()
    ui.setWorkspace('design')
    window.__projectStore.getState().setReleased(true)
    ui.setWorkspace('manufacturing')
  })
  await expect(card).toHaveAttribute('data-state', 'released')
  await expect(card).toHaveAttribute('data-look', 'released')
  expect(await colour(title)).toBe('rgb(110, 231, 183)')
  await expect(page.getByTestId('manufacturing-band-release')).toHaveText('Freigabe …')

  // the sheet is tuned here (decision 0320): the release no longer holds — the warning's amber, and what changed
  await page.evaluate(() => window.__projectStore.getState().setWorkshopSettings({ sheetWidthMm: 2500 }))
  await expect(card).toHaveAttribute('data-state', 'void')
  await expect(card).toHaveAttribute('data-look', 'warning')
  await expect(title).toContainText('gilt nicht mehr')
  expect(await colour(title)).toBe('rgb(252, 211, 77)')
  expect(await frame(card)).not.toBe(neutral.frame)
  await expect(card.getByTestId('manufacturing-release-changes')).toHaveText('Seit der Freigabe geändert: Werkstatt-Einstellungen (Platte, Stab)')
  await expect(page.getByTestId('manufacturing-release')).toHaveAttribute('data-state', 'void')
  await expect(page.getByTestId('manufacturing-band-release')).toHaveText('Zur Freigabe …')
})

test('an output\'s findings are a count with the dot of the worst one — no amber chip', async ({ page }) => {
  await bootWithSample(page)
  await loadMusterregal(page)
  await page.getByTestId('workspace-manufacturing').click()
  const column = page.getByTestId('manufacturing-column')
  const count = column.getByTestId('manufacturing-out-keyDims').getByTestId('manufacturing-out-count')
  await expect(count).toBeVisible({ timeout: 15_000 })
  // the key dimension out of its limits is critical: the dot says so, the number says how many, the words are the tooltip
  await expect(count).toHaveAttribute('data-state', 'critical')
  await expect(count).toHaveAttribute('title', '1 zu prüfen')
  await expect(count.locator('[aria-hidden="true"]').last()).toHaveText('1')
  expect(await count.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe('rgba(0, 0, 0, 0)')
  expect(await count.locator('span').first().evaluate((el) => getComputedStyle(el).backgroundColor)).toBe('rgb(239, 68, 68)')
  // an output nothing is found for has no count
  await expect(column.getByTestId('manufacturing-out-nesting').getByTestId('manufacturing-out-count')).toHaveCount(0)
  // the shop drawings and the key dimensions carry it; no other output has a count
  await expect(column.getByTestId('manufacturing-out-count')).toHaveCount(2)
})
