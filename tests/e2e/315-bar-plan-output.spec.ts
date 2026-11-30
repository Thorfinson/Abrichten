import { test, expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { bootWithSample } from './helpers'

/**
 * Each workshop output holds one thing (decisions 0383 and 0384). The bar plan hung at the foot of the cut list, as the
 * fourth list of one panel; now it is an output of its own: opened from the manufacturing workspace's column right
 * after the cut list, docked beside the model, with the bars of the workshop settings where the plan is read, its own
 * print and CSV, and its place in the Panels menu and the command palette. The cut list lists the sawn parts; what is
 * not sawn is one folded line under it, and the fasteners stand in the order list. An invented frame of battens,
 * "Mustergestell", with a shelf, an appliance and two screws.
 */
async function loadMustergestell(page: Page): Promise<void> {
  await page.evaluate(() => {
    const b = (id: string, name: string, width: number, height: number, depth: number, x: number, y: number, extra: Record<string, unknown> = {}) =>
      ({ id, name, width, height, depth, position: { x, y, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'fichte', color: '#f5deb3', ...extra })
    window.__projectStore.getState().loadProject({
      id: 'p-mustergestell', name: 'Mustergestell', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
      assemblies: [{ id: 'gestell', name: 'Gestell', shortName: 'Gestell', visible: true, boards: [
        b('pl', 'Pfosten links', 60, 2000, 40, 0, 0), b('pr', 'Pfosten rechts', 60, 2000, 40, 1500, 0),
        b('ro', 'Riegel oben', 1440, 60, 40, 60, 1940), b('ru', 'Riegel unten', 1440, 60, 40, 60, 0),
        b('la', 'Latte', 1440, 30, 50, 60, 900),
        b('bo', 'Musterboden', 1440, 19, 300, 60, 1000, { materialId: 'spanplatte', color: '#d2b48c' }),
        b('ge', 'Mustergerät', 560, 700, 380, 1700, 0, { role: 'appliance', materialId: 'stahl', color: '#888888' })
      ], joints: [{ id: 'j1', type: 'screw', boardA: 'ro', boardB: 'pl', position: { x: 60, y: 1970, z: 20 },
        fasteners: [{ id: 'f1', type: 'wood_screw', diameter: 5, length: 80, quantity: 2, headType: 'countersunk', material: 'steel' }] }] }]
    })
  })
}
const ui = (page: Page, fn: string, on: unknown = true) => page.evaluate(([f, v]) => (window.__uiStore.getState() as any)[f](v), [fn, on] as const)
const settings = (page: Page) => page.evaluate(() => window.__projectStore.getState().project.workshopSettings)
const selected = (page: Page) => page.evaluate(() => [...(window.__uiStore.getState().selectedBoardIds as string[])].sort())

/** Keep every printed document as the app hands it to the print frame (its srcdoc, unchanged) */
async function catchPrints(page: Page): Promise<() => Promise<string[]>> {
  await page.evaluate(() => {
    const w = window as any
    w.__printed = []
    const desc = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, 'contentWindow')!
    Object.defineProperty(HTMLIFrameElement.prototype, 'contentWindow', {
      configurable: true,
      get() {
        const win = desc.get!.call(this)
        const frame = this as HTMLIFrameElement
        if (win) win.print = () => w.__printed.push(frame.getAttribute('srcdoc'))
        return win
      }
    })
  })
  return () => page.evaluate(() => (window as any).__printed as string[])
}
async function download(page: Page, click: () => Promise<void>): Promise<{ name: string; text: string }> {
  const d = page.waitForEvent('download')
  await click()
  const file = await d
  return { name: file.suggestedFilename(), text: await readFile((await file.path())!, 'utf8') }
}

test('the bar plan is an output of the manufacturing workspace: after the cut list, docked beside the model, with its bars', async ({ page }) => {
  await bootWithSample(page)
  await loadMustergestell(page)
  await page.evaluate(() => window.__projectStore.getState().setReleased(true))
  await page.getByTestId('workspace-manufacturing').click()
  const column = page.getByTestId('manufacturing-column')

  // the column names each output by one thing, the bar plan right after the cut list
  const entries = await column.locator('[data-output-index] button').evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')!.replace('manufacturing-out-', '')))
  expect(entries.slice(0, 3)).toEqual(['cutList', 'barPlan', 'nesting'])
  await expect(column.getByTestId('manufacturing-out-cutList')).toContainText(/^Zuschnittliste(?! und)/)
  await expect(column.getByTestId('manufacturing-out-barPlan')).toContainText('Stangenplan')
  await expect(column.getByTestId('manufacturing-out-barPlan')).toContainText('Latten, Leisten und Kanthölzer auf Stangen')

  // opened from the column it docks beside the model, as every output: a region, no dialog, marked in the column
  await column.getByTestId('manufacturing-out-barPlan').click()
  const pane = page.getByRole('region', { name: 'Stangenplan' })
  await expect(pane).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(column.getByTestId('manufacturing-out-barPlan')).toHaveAttribute('aria-current', 'true')
  await expect(column.locator('[aria-current="true"]')).toHaveCount(1)
  expect(await page.evaluate(() => window.__uiStore.getState().showBarPlanPanel)).toBe(true)
  await expect(pane.getByTestId('output-model-toggle')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByTestId('model-area').locator('canvas').first()).toBeVisible()
  // the release state is the workspace band's; the docked pane has no band of its own (decision 0329)
  const band = page.getByTestId('manufacturing-release')
  await expect(band).toHaveAttribute('data-state', 'released')
  await expect(pane.getByTestId('release-mark')).toHaveCount(0)

  // the plan: two sections, on 4 m bars (3980 mm usable) the longest pieces first
  const plan = pane.getByTestId('bar-plan')
  await expect(plan.getByTestId('bar-plan-hint')).toContainText('längste Stücke zuerst')
  await expect(plan.getByTestId('bar-group')).toHaveCount(2)
  const wide = plan.getByTestId('bar-group').first()
  await expect(wide).toContainText('Fichte 60 × 40 mm — 4 Stück, 6,88 m · 2 Stangen à 4 m')
  await expect(wide.getByTestId('bar-row')).toHaveCount(2)
  await expect(wide.getByTestId('bar-row').first()).toContainText('2000 + 1440')
  await expect(wide.getByTestId('bar-row').first()).toContainText('Gestell 1 Pfosten links · Gestell 3 Riegel oben')
  await expect(pane.getByTestId('bar-plan-total')).toHaveText('Gesamt: 5 Stück · 3 Stangen')
  // the footer holds the output's buttons
  const footer = pane.getByTestId('output-footer')
  await expect(footer.getByRole('button', { name: 'Als CSV exportieren' })).toBeEnabled()
  await expect(footer.getByRole('button', { name: 'PDF drucken' })).toBeEnabled()

  // a bar's row and its parts are linked: the row shows its pieces' parts in the model — all framed, the first chosen,
  // as a row of several parts does in every list — and a part chosen in the model marks its bar
  await wide.getByTestId('bar-row').first().locator('td').first().click()
  expect(await selected(page)).toEqual(['pl'])
  expect(await page.evaluate(() => (window.__uiStore.getState().frameRequest as { ids: string[] }).ids)).toEqual(['pl', 'ro'])
  await expect(wide.getByTestId('bar-row').first()).toHaveAttribute('aria-current', 'true')
  await page.evaluate(() => window.__uiStore.getState().selectBoard('gestell', 'la'))
  await expect(plan.getByTestId('bar-group').nth(1).getByTestId('bar-row').first()).toHaveAttribute('aria-current', 'true')
  await expect(wide.getByTestId('bar-row').first()).not.toHaveAttribute('aria-current', 'true')
  await page.evaluate(() => window.__uiStore.getState().deselectAll())

  // the bars are edited here, in the manufacturing workspace too (decision 0320), and the plan follows at once
  const stock = pane.getByTestId('workshop-barStockMm')
  await expect(stock).toBeEnabled()
  await expect(stock).toHaveValue('4000')
  await expect(pane.getByLabel(/Plattenbreite/)).toHaveCount(0)
  await stock.fill('1500')
  await stock.press('Enter')
  await expect.poll(() => settings(page)).toEqual({ barStockMm: 1500 })
  await expect(wide).toContainText('2 Stangen à 1,5 m')
  await expect(wide.getByTestId('bar-row').first()).toContainText('1440')
  await expect(wide.getByTestId('bar-too-long')).toHaveText('⚠ Länger als eine Stange: Gestell 1 Pfosten links (2000 mm), Gestell 2 Pfosten rechts (2000 mm)')
  await expect(pane.getByTestId('bar-plan-total')).toHaveText('Gesamt: 5 Stück · 3 Stangen · 2 länger als eine Stange')
  // a value that is no number is not taken: the length that holds shows again
  await stock.fill('')
  await stock.press('Tab')
  await expect(stock).toHaveValue('1500')
  const kerf = pane.getByLabel('Schnittfuge (mm)')
  await kerf.fill('4')
  await kerf.press('Enter')
  await expect.poll(() => settings(page)).toEqual({ barStockMm: 1500, barKerfMm: 4 })
  // a release holds the bars: it no longer holds, and the workspace says why
  await expect(band).toHaveAttribute('data-state', 'void')
  await expect(column.getByTestId('manufacturing-release-card')).toContainText('Seit der Freigabe geändert: Werkstatt-Einstellungen (Platte, Stange)')
  // one undo step each, here as in the design
  await page.evaluate(() => window.__projectStore.temporal.getState().undo())
  await expect.poll(() => settings(page)).toEqual({ barStockMm: 1500 })

  // the order list's line names the bars, and their "change" comes back here
  await column.getByTestId('manufacturing-out-order').click()
  const order = page.getByRole('region', { name: 'Bestellliste' })
  await expect(order.getByTestId('workshop-line')).toContainText('Stange 1500 mm')
  await order.getByTestId('workshop-change-bars').click()
  await expect(pane).toBeVisible()
  await expect(order).toHaveCount(0)
  await expect(pane.getByTestId('workshop-barStockMm')).toHaveValue('1500')
})

test('the cut list lists the sawn parts: no bar plan, no fasteners, and what is not sawn as one folded line', async ({ page }) => {
  await bootWithSample(page)
  await loadMustergestell(page)
  await page.getByTestId('workspace-manufacturing').click()
  await page.getByTestId('manufacturing-out-cutList').click()
  const pane = page.getByRole('region', { name: 'Zuschnittliste' })
  await expect(pane.getByTestId('cut-row')).toHaveCount(6)
  // one list in the panel: neither the bar plan nor the fasteners, which stand in the order list
  await expect(pane.getByTestId('bar-plan')).toHaveCount(0)
  await expect(pane).not.toContainText(/Stangenplan|Stangenlänge|Verbindungsmittel|Holzschraube/)
  await expect(pane.locator('table')).toHaveCount(1)

  // what is not sawn: one line under the list, in view without scrolling, with its number; it opens to the parts
  const items = pane.getByTestId('cut-items')
  await expect(items).toBeInViewport()
  await expect(items).toHaveAttribute('data-count', '1')
  await expect(items.getByTestId('cut-items-toggle')).toHaveAttribute('aria-expanded', 'false')
  await expect(items).toHaveText(/^Nicht gesägt: 1 Einbaugerät oder Kaufteil\s*›$/)
  await expect(items.getByTestId('cut-item')).toHaveCount(0)
  await items.getByTestId('cut-items-toggle').click()
  await expect(items.getByTestId('cut-items-toggle')).toHaveAttribute('aria-expanded', 'true')
  await expect(items.getByTestId('cut-item')).toHaveCount(1)
  await expect(items.getByTestId('cut-item')).toContainText('Gestell 7')
  await expect(items.getByTestId('cut-item')).toContainText('Mustergerät')
  await expect(items.getByTestId('cut-item')).toContainText('560 × 700 × 380')
  await expect(items).toContainText('nicht in Zuschnitt, Plattenbelegung und Plattenkosten')
  // its row is linked to its part as the sawn rows are
  await items.getByTestId('cut-item').locator('td').first().click()
  expect(await selected(page)).toEqual(['ge'])
  // folded again; a part chosen in the model that is not sawn opens the fold for its row
  await page.evaluate(() => window.__uiStore.getState().deselectAll())
  await items.getByTestId('cut-items-toggle').click()
  await expect(items.getByTestId('cut-item')).toHaveCount(0)
  await page.evaluate(() => window.__uiStore.getState().selectBoard('gestell', 'ge'))
  await expect(items.getByTestId('cut-item')).toHaveAttribute('aria-current', 'true')

  // the fasteners are in the order list, with their count
  await page.getByTestId('manufacturing-out-order').click()
  const fasteners = page.getByRole('region', { name: 'Bestellliste' }).getByTestId('order-section-fastener')
  await expect(fasteners).toContainText('Holzschraube Senkkopf 5 × 80 Stahl')
  // and the cross-checks hold the order list against the model's joints
  await page.getByTestId('manufacturing-cross-open').click()
  const row = page.getByTestId('file-checks-table').locator('[data-check="fasteners"]')
  await expect(row).toContainText('Verbindungen des Modells')
  await expect(row).toContainText('Bestellliste')
  await expect(row).toContainText('gleich')
})

test('in a dialog: its print and CSV hold the plan; the cut list\'s hold the sawn parts and what is not sawn', async ({ page }) => {
  await bootWithSample(page)
  await loadMustergestell(page)
  const printed = await catchPrints(page)

  // from the Panels menu, as a dialog of the design workspace, with the release band every output dialog has
  await page.getByRole('button', { name: /^Panels$/ }).click()
  await expect(page.getByTestId('hub-barPlan').getByTestId('hub-label')).toHaveText('Stangenplan')
  await page.getByTestId('hub-barPlan').click()
  const dialog = page.getByRole('dialog', { name: 'Stangenplan' })
  await expect(dialog).toBeVisible()
  await expect(dialog.getByTestId('release-mark')).toHaveAttribute('data-state', 'draft')
  await expect(dialog.getByTestId('bar-group')).toHaveCount(2)

  // the CSV: the plan's name, its bars, a row per bar with its pieces, the draft mark
  const csv = await download(page, () => dialog.getByRole('button', { name: 'Als CSV exportieren' }).click())
  expect(csv.name).toBe('Mustergestell_bar_plan_Entwurf.csv')
  const lines = csv.text.split('\n')
  expect(lines.slice(0, 2)).toEqual(['"Stangenplan"', '"Stangenlänge 4000 mm · Schnittfuge 5 mm · Kappzugabe je Ende 10 mm"'])
  expect(lines).toContain('"Fichte 60 × 40 mm";"4 Stück, 6,88 m · 2 Stangen à 4 m"')
  expect(lines).toContain('"Stange";"Stücke (mm)";"Rest (mm)";"Teile"')
  expect(lines).toContain('1;"2000 + 1440";"530";"Gestell 1 Pfosten links · Gestell 3 Riegel oben"')
  expect(lines).toContain('1;"1440";"2535";"Gestell 5 Latte"')
  expect(lines.at(-1)).toBe('"Entwurf – nicht freigegeben"')

  // the print: the same plan, with the draft mark
  await dialog.getByRole('button', { name: 'PDF drucken' }).click()
  await expect.poll(async () => (await printed()).length).toBe(1)
  const print = (await printed())[0]
  expect(print).toContain('<h1>Stangenplan</h1>')
  expect(print).toContain('<p>Stangenlänge 4000 mm · Schnittfuge 5 mm · Kappzugabe je Ende 10 mm</p>')
  expect(print).toContain('2000 + 1440<br><small>Gestell 1 Pfosten links · Gestell 3 Riegel oben</small></td><td class="n">530</td>')
  expect(print).toContain('<div class="release-mark" data-release="draft"')
  // what the screen shows is what both hold: every bar's row
  for (const text of await dialog.getByTestId('bar-row').locator('td:nth-child(2) div:first-child').allInnerTexts()) {
    expect(print).toContain(`${text}<br>`)
    expect(csv.text).toContain(`"${text}"`)
  }
  await dialog.getByRole('button', { name: 'Schließen' }).last().click()

  // the command palette finds it by its name
  await page.keyboard.press('Control+k')
  const palette = page.getByRole('dialog', { name: /Befehlspalette|Command palette/ })
  await palette.getByRole('combobox').fill('Stangenplan')
  await palette.getByRole('option', { name: /Stangenplan/ }).first().click()
  await expect(dialog).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)

  // the cut list's print and CSV: the sawn parts and what is not sawn, no bar plan and no fasteners
  await ui(page, 'setShowCuttingList')
  const cut = page.getByRole('dialog', { name: 'Zuschnittliste' })
  const cutCsv = await download(page, () => cut.getByRole('button', { name: 'Als CSV exportieren' }).click())
  await cut.getByRole('button', { name: 'PDF drucken' }).click()
  await expect.poll(async () => (await printed()).length).toBe(2)
  for (const doc of [cutCsv.text, (await printed())[1]]) {
    expect(doc).toContain('Riegel oben')
    expect(doc).toContain('Nicht gesägt: Einbaugeräte und Kaufteile')
    expect(doc).toContain('Mustergerät')
    expect(doc).not.toContain('Stangenplan')
    expect(doc).not.toContain('Verbindungsmittel')
    expect(doc).not.toContain('Holzschraube')
  }
})

test('without bar stock the plan says so; in the assembly workspace its bars are read only', async ({ page }) => {
  // the app's own sample cabinet has no batten
  await bootWithSample(page)
  await ui(page, 'setShowBarPlanPanel')
  const dialog = page.getByRole('dialog', { name: 'Stangenplan' })
  await expect(dialog.getByTestId('bar-plan-empty')).toHaveText('Keine Teile aus Stangenware.')
  await expect(dialog.getByTestId('bar-group')).toHaveCount(0)
  await expect(dialog.getByRole('button', { name: 'Als CSV exportieren' })).toBeDisabled()
  await expect(dialog.getByRole('button', { name: 'PDF drucken' })).toBeDisabled()
  await expect(dialog.getByTestId('workshop-barStockMm')).toBeEnabled()
  await page.keyboard.press('Escape')

  // nothing is cut in the assembly workspace: the bars are greyed with its hint, and the store refuses a change
  await loadMustergestell(page)
  await page.evaluate(() => window.__uiStore.getState().setWorkspace('assembly'))
  await ui(page, 'setShowBarPlanPanel')
  await expect(dialog.getByTestId('bar-group')).toHaveCount(2)
  await expect(dialog.getByTestId('workshop-barStockMm')).toBeDisabled()
  await expect(dialog.getByTestId('workshop-saved')).toHaveText(/^In der Montage nur zum Lesen/)
  await page.evaluate(() => window.__projectStore.getState().setWorkshopSettings({ barStockMm: 1000 }))
  expect(await settings(page)).toBeUndefined()
})
