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
  await expect(card.getByTestId('manufacturing-release-changes')).toHaveText('Seit der Freigabe geändert: Werkstatt-Einstellungen (Platte, Stange)')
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

/*
 * The cross-checks check what is printed (decision 0330): the outputs are made with the project's workshop settings,
 * which the column and the dialog name; the checks are a table; a run still being worked out reads "being checked",
 * never "the same".
 */
test('the cross-checks are made with the project\'s workshop settings, named in the column and the dialog, and shown as a table', async ({ page }) => {
  await bootWithSample(page)
  await loadMusterregal(page)
  // the project's own sheet and bars
  await page.evaluate(() => window.__projectStore.getState().setWorkshopSettings({ sheetWidthMm: 2500, sheetHeightMm: 1250, barStockMm: 3000 }))
  await page.getByTestId('workspace-manufacturing').click()
  const cross = page.getByTestId('manufacturing-cross')
  const summary = cross.getByTestId('manufacturing-cross-summary')
  await expect(summary).toHaveAttribute('data-differs', '0')
  await expect(summary).toHaveAttribute('data-unknown', '0')
  await expect(summary).toContainText('10 stimmen überein')
  await expect(cross.getByTestId('manufacturing-cross-settings')).toHaveText('mit Platte 2500 × 1250 mm · Schnittfuge 3 mm · Stange 3000 mm · Schnittfuge 5 mm · je Ende 10 mm')

  await cross.getByTestId('manufacturing-cross-open').click()
  const dialog = page.getByTestId('file-checks')
  const settings = dialog.getByTestId('file-checks-settings')
  await expect(settings).toContainText('Platte 2500 × 1250 mm · Schnittfuge 3 mm · Stange 3000 mm · Schnittfuge 5 mm · je Ende 10 mm')
  await expect(dialog).not.toContainText('2800')
  await expect(dialog.getByTestId('file-checks-summary')).toHaveText('Alle Ausgaben stimmen überein: dieselben Teile, Maße und Mengen.')
  await expect(dialog.getByTestId('file-checks-summary')).toHaveAttribute('data-state', 'same')

  // a row per check: the two outputs, what is compared, how many were checked, the result with its state's dot
  const table = dialog.getByTestId('file-checks-table')
  await expect(table.locator('thead th')).toHaveText(['Ausgabe', 'gegen', 'Was verglichen wird', 'Geprüft', 'Ergebnis'])
  const rows = table.getByTestId('file-check')
  await expect(rows).toHaveCount(10)
  await expect(rows.first()).toHaveAttribute('data-check', 'parts')
  await expect(rows.first().locator('td')).toHaveText(['Zuschnittliste', 'Plattenzuschnitt', 'jedes gesägte Teil einmal, im Zuschnittmaß', '4', 'gleich'])
  expect(await rows.evaluateAll((els) => els.map((e) => e.getAttribute('data-state')))).toEqual(Array(10).fill('same'))
  await expect(table.getByTestId('file-check-difference')).toHaveCount(0)
  // "the same" is nothing found, no proof: the ok grey, never a green
  expect(await rows.first().locator('[data-col="result"] span').first().evaluate((el) => getComputedStyle(el).backgroundColor)).toBe('rgb(161, 161, 170)')

  // "Copy" still gives the text: the settings and the report's lines, as a script prints them
  await page.evaluate(() => { navigator.clipboard.writeText = async (text: string) => { (window as unknown as { copied: string }).copied = text } })
  await dialog.getByTestId('file-checks-copy').click()
  const copied = await page.evaluate(() => (window as unknown as { copied: string }).copied)
  expect(copied).toContain('Platte 2500 × 1250 mm')
  expect(copied).toContain('Alle Ausgaben stimmen überein')
  expect(copied).toContain('Zuschnittliste und Plattenzuschnitt, jedes gesägte Teil einmal, im Zuschnittmaß: gleich (4 geprüft)')
  expect(copied.split('\n')).toHaveLength(13)
})

test('a run being worked out reads "being checked" in the column and in every row, never "the same"', async ({ page }) => {
  await bootWithSample(page)
  await loadMusterregal(page)
  await page.getByTestId('workspace-manufacturing').click()
  await page.getByTestId('manufacturing-cross-open').click()
  const dialog = page.getByTestId('file-checks')
  const rows = dialog.getByTestId('file-check')
  await expect(rows.first()).toHaveAttribute('data-state', 'same')
  await expect(dialog.getByTestId('file-checks-settings')).toContainText('Platte 2800 × 2070 mm')

  // the sheet is tuned (decision 0320): from that moment on nothing says "gleich" for the project as it is now
  const during = await page.evaluate(async () => {
    window.__projectStore.getState().setWorkshopSettings({ sheetWidthMm: 2000 })
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
    const all = (sel: string) => [...document.querySelectorAll(sel)]
    return {
      rows: all('[data-testid="file-check"]').map((e) => e.getAttribute('data-state')),
      results: all('[data-testid="file-check"] [data-col="result"]').map((e) => e.textContent?.trim()),
      checked: all('[data-testid="file-check"] [data-col="checked"]').map((e) => e.textContent?.trim()),
      summary: document.querySelector('[data-testid="file-checks-summary"]')?.getAttribute('data-state'),
      settings: document.querySelector('[data-testid="file-checks-settings"]')?.textContent ?? '',
      column: document.querySelector('[data-testid="manufacturing-cross"]')?.textContent ?? ''
    }
  })
  expect(during.rows).toEqual(Array(10).fill('pending'))
  expect(during.results).toEqual(Array(10).fill('wird geprüft …'))
  expect(during.checked).toEqual(Array(10).fill('–'))
  expect(during.summary).toBe('pending')
  expect(during.settings).toContain('Platte 2000 × 2070 mm')
  expect(during.column).toContain('wird geprüft …')
  expect(during.column).not.toContain('stimmen überein')

  // then the result for the project as it is now, at its new sheet, in the dialog and the column
  await expect(rows.first()).toHaveAttribute('data-state', 'same')
  await expect(rows.first().locator('[data-col="result"]')).toHaveText('gleich')
  await expect(dialog.getByTestId('file-checks-settings')).toContainText('Platte 2000 × 2070 mm')
  await page.getByTestId('file-checks').getByRole('button', { name: 'Schließen', exact: true }).last().click()
  await expect(page.getByTestId('manufacturing-cross-summary')).toHaveAttribute('data-differs', '0')
  await expect(page.getByTestId('manufacturing-cross-settings')).toContainText('Platte 2000 × 2070 mm')
})
