import { test, expect, type Page } from '@playwright/test'
import { bootWithSample, setView } from './helpers'

/**
 * An output opens in the manufacturing workspace, not over it (decision 0328). The eight workshop outputs — cut list,
 * sheet layout, drilling list, shop drawings, order list, workshop binder, plan set, key dimensions — were dialogs over
 * the model everywhere, so the workspace made for them was a column of buttons under a backdrop. Now their frame
 * (components/manufacturing/OutputFrame) is the same dialog in the design and assembly workspaces and a pane docked in
 * the main area in the manufacturing workspace: a region named by the output's title, no modal, one at a time, the
 * model beside it behind a divider one can drag. An invented shelf, "Musterregal".
 */
async function loadMusterregal(page: Page): Promise<void> {
  await page.evaluate(() => {
    const b = (id: string, name: string, x: number, y: number, width: number, height: number, depth: number) =>
      ({ id, name, width, height, depth, position: { x, y, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', color: '#d2b48c' })
    window.__projectStore.getState().loadProject({
      id: 'p-musterregal', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
      assemblies: [{ id: 'regal', name: 'Regal', visible: true, joints: [], boards: [
        b('links', 'Musterseite links', 0, 0, 18, 900, 300), b('rechts', 'Musterseite rechts', 2382, 0, 18, 900, 300),
        b('boden', 'Musterboden', 18, 0, 2364, 18, 300), b('deckel', 'Musterdeckel', 0, 900, 2400, 18, 300)] }]
    })
  })
}
const box = async (page: Page, testId: string) => (await page.getByTestId(testId).boundingBox())!
const outputsOpen = (page: Page) => page.evaluate(() => {
  const s = window.__uiStore.getState()
  return ['showCuttingList', 'showBarPlanPanel', 'showNestingPanel', 'showBoringPanel', 'showShopDrawingsPanel', 'showOrderListPanel', 'showBinderPanel', 'showPlanSetPanel', 'showKeyDimensionsPanel'].filter((f) => s[f])
})

test('in the design workspace an output is the dialog it was: modal, closed by its button and by Esc', async ({ page }) => {
  await bootWithSample(page)
  await loadMusterregal(page)
  await page.evaluate(() => window.__uiStore.getState().setShowCuttingList(true))
  const dialog = page.getByRole('dialog', { name: 'Zuschnittliste' })
  await expect(dialog).toBeVisible()
  await expect(dialog).toHaveAttribute('aria-modal', 'true')
  await expect(page.getByTestId('output-pane')).toHaveCount(0)
  // the footer ends with "Schließen", as before
  const footerButtons = await dialog.getByRole('button').allTextContents()
  expect(footerButtons.at(-1)).toBe('Schließen')
  await expect(dialog.getByRole('button', { name: 'PDF drucken' })).toBeVisible()
  await dialog.getByRole('button', { name: 'Schließen', exact: true }).last().click()
  await expect(dialog).toHaveCount(0)
  await page.evaluate(() => window.__uiStore.getState().setShowBinderPanel(true))
  await expect(page.getByRole('dialog', { name: 'Werkstattmappe' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

test('in the manufacturing workspace an output docks between the column and the model: a region, no modal, one at a time', async ({ page }) => {
  await bootWithSample(page)
  await loadMusterregal(page)
  await page.getByTestId('workspace-manufacturing').click()
  const column = page.getByTestId('manufacturing-column')
  // no output open: the model fills the main area
  const columnBox = await box(page, 'manufacturing-column')
  const alone = await box(page, 'model-area')
  expect(Math.round(alone.x)).toBe(Math.round(columnBox.x + columnBox.width))
  expect(Math.round(alone.x + alone.width)).toBe(1280)
  await expect(page.getByTestId('output-dock')).toHaveCount(0)

  await column.getByTestId('manufacturing-out-cutList').click()
  const pane = page.getByRole('region', { name: 'Zuschnittliste' })
  await expect(pane).toBeVisible()
  // not modal: no dialog, no backdrop, the model can be reached
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.locator('[aria-modal="true"]')).toHaveCount(0)
  const paneBox = await box(page, 'output-pane')
  const modelBox = await box(page, 'model-area')
  expect(paneBox.x).toBeGreaterThanOrEqual(columnBox.x + columnBox.width - 1)
  expect(modelBox.x).toBeGreaterThanOrEqual(paneBox.x + paneBox.width)
  expect(modelBox.width).toBeGreaterThanOrEqual(360)
  expect(Math.round(modelBox.x + modelBox.width)).toBe(1280)
  const onModel = await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.tagName, { x: modelBox.x + modelBox.width / 2, y: modelBox.y + modelBox.height / 2 })
  expect(onModel).toBe('CANVAS')
  // its header closes it; its footer keeps the output's buttons, at the bottom of the pane, without a "Schließen"
  await expect(pane.getByRole('heading', { name: 'Zuschnittliste' })).toBeVisible()
  const footer = pane.getByTestId('output-footer')
  await expect(footer.getByRole('button', { name: 'PDF drucken' })).toBeVisible()
  await expect(footer.getByRole('button', { name: 'Schließen' })).toHaveCount(0)
  const footerBox = (await footer.boundingBox())!
  expect(Math.round(footerBox.y + footerBox.height)).toBe(Math.round(paneBox.y + paneBox.height))
  // the column is the index: the open output is marked in it
  await expect(column.getByTestId('manufacturing-out-cutList')).toHaveAttribute('aria-current', 'true')
  await expect(column.locator('[aria-current="true"]')).toHaveCount(1)

  // Esc keeps its meaning for the model (it deselects) and does not close the output
  await page.evaluate(() => window.__uiStore.getState().selectBoard('regal', 'boden'))
  await page.keyboard.press('Escape')
  expect(await page.evaluate(() => window.__uiStore.getState().selectedBoardIds)).toEqual([])
  await page.keyboard.press('Escape')
  await expect(pane).toBeVisible()

  // one at a time, wherever the next is opened from: the command palette …
  await page.keyboard.press('Control+k')
  const palette = page.getByRole('dialog', { name: /Befehlspalette|Command palette/ })
  await palette.getByRole('combobox').fill('Bestellliste')
  await palette.getByRole('option', { name: /Bestellliste/ }).first().click()
  await expect(page.getByRole('region', { name: 'Bestellliste' })).toBeVisible()
  await expect(page.getByTestId('output-pane')).toHaveCount(1)
  expect(await outputsOpen(page)).toEqual(['showOrderListPanel'])
  await expect(column.getByTestId('manufacturing-out-order')).toHaveAttribute('aria-current', 'true')
  await expect(column.getByTestId('manufacturing-out-cutList')).not.toHaveAttribute('aria-current', 'true')
  // … the Panels menu …
  await page.getByRole('button', { name: /^Panels$/ }).click()
  await page.getByTestId('hub-drilling').click()
  await expect(page.getByRole('region', { name: 'Bohrliste' })).toBeVisible()
  expect(await outputsOpen(page)).toEqual(['showBoringPanel'])
  // … a "change" link of an output (the binder's workshop settings open the sheet layout) …
  await column.getByTestId('manufacturing-out-binder').click()
  await page.getByRole('region', { name: 'Werkstattmappe' }).getByTestId('workshop-change').click()
  await expect(page.getByRole('region', { name: 'Plattenbelegung' })).toBeVisible()
  expect(await outputsOpen(page)).toEqual(['showNestingPanel'])
  // … or the column again
  await column.getByTestId('manufacturing-out-keyDims').click()
  await expect(page.getByRole('region', { name: 'Schlüsselmaße' })).toBeVisible()
  await expect(page.getByTestId('output-pane')).toHaveCount(1)

  // a real dialog stays a dialog: the release gate opens over the workspace, Esc closes it and leaves the output
  await column.getByTestId('manufacturing-open-release').click()
  const gate = page.getByRole('dialog', { name: 'Freigabe zum Zuschnitt' })
  await expect(gate).toHaveAttribute('aria-modal', 'true')
  await page.keyboard.press('Escape')
  await expect(gate).toHaveCount(0)
  await expect(page.getByRole('region', { name: 'Schlüsselmaße' })).toBeVisible()

  // the × of the header closes it, hands the focus back to the output's entry in the column, and the model fills the
  // main area again
  await page.getByTestId('output-close').click()
  await expect(page.getByTestId('output-pane')).toHaveCount(0)
  await expect(column.getByTestId('manufacturing-out-keyDims')).toBeFocused()
  expect(await outputsOpen(page)).toEqual([])
  await expect.poll(async () => Math.round((await box(page, 'model-area')).width)).toBe(Math.round(alone.width))
})

test('the divider is dragged, the width is remembered, and the model keeps 360 px; a button puts the model away', async ({ page }) => {
  await bootWithSample(page)
  await loadMusterregal(page)
  await page.getByTestId('workspace-manufacturing').click()
  await page.getByTestId('manufacturing-out-nesting').click()
  await expect(page.getByRole('region', { name: 'Plattenbelegung' })).toBeVisible()
  const divider = page.getByRole('separator', { name: 'Breite von Unterlage und Modell' })
  const before = await box(page, 'output-dock')
  const d = (await divider.boundingBox())!
  // dragged to the left: the output narrower, the model wider
  await page.mouse.move(d.x + d.width / 2, d.y + 200)
  await page.mouse.down()
  await page.mouse.move(d.x - 100, d.y + 220, { steps: 4 })
  await page.mouse.up()
  const narrower = await box(page, 'output-dock')
  expect(Math.round(before.width - narrower.width)).toBeGreaterThanOrEqual(95)
  expect(Math.round(before.width - narrower.width)).toBeLessThanOrEqual(105)
  // dragged far to the right: the model keeps its 360 px
  const d2 = (await divider.boundingBox())!
  await page.mouse.move(d2.x + d2.width / 2, d2.y + 200)
  await page.mouse.down()
  await page.mouse.move(1270, d2.y + 220, { steps: 4 })
  await page.mouse.up()
  expect(Math.round((await box(page, 'model-area')).width)).toBe(360)
  // and far to the left: the output keeps its own minimum
  const d3 = (await divider.boundingBox())!
  await page.mouse.move(d3.x + d3.width / 2, d3.y + 200)
  await page.mouse.down()
  await page.mouse.move(300, d3.y + 220, { steps: 4 })
  await page.mouse.up()
  expect(Math.round((await box(page, 'output-dock')).width)).toBe(420)
  // the keyboard moves it too, and its arrows are its own: the selected part is not nudged
  await page.evaluate(() => window.__uiStore.getState().selectBoard('regal', 'boden'))
  await divider.focus()
  await page.keyboard.press('ArrowRight')
  expect(Math.round((await box(page, 'output-dock')).width)).toBe(436)
  // a view preference: remembered in the browser, not in the project
  const share = await page.evaluate(() => Number(localStorage.getItem('abrichten-output-share')))
  expect(share).toBeGreaterThan(0.43)
  expect(share).toBeLessThan(0.45)
  expect(await page.evaluate(() => JSON.stringify(window.__projectStore.getState().project))).not.toContain('outputShare')
  // another output takes the same width
  await page.getByTestId('manufacturing-out-order').click()
  await expect(page.getByRole('region', { name: 'Bestellliste' })).toBeVisible()
  expect(Math.round((await box(page, 'output-dock')).width)).toBe(436)

  // the header's button puts the model away: the output takes the whole main area; again brings the model back
  const toggle = page.getByTestId('output-model-toggle')
  await expect(toggle).toHaveAttribute('aria-pressed', 'true')
  await toggle.click()
  await expect(page.getByTestId('model-area')).toBeHidden()
  await expect(divider).toHaveCount(0)
  await expect(toggle).toHaveAttribute('aria-pressed', 'false')
  expect(Math.round((await box(page, 'output-dock')).width)).toBe(1280 - 288)
  await toggle.click()
  await expect(page.getByTestId('model-area')).toBeVisible()
  expect(Math.round((await box(page, 'output-dock')).width)).toBe(436)
  // with no output open the model is shown, whatever the choice was
  await toggle.click()
  await page.getByTestId('output-close').click()
  await expect(page.getByTestId('model-area')).toBeVisible()
})

test('in a window under 1280 px the model starts hidden beside an output, and comes when asked for', async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 720 })
  await bootWithSample(page)
  await loadMusterregal(page)
  await page.getByTestId('workspace-manufacturing').click()
  await expect(page.getByTestId('model-area')).toBeVisible()
  await page.getByTestId('manufacturing-out-cutList').click()
  await expect(page.getByRole('region', { name: 'Zuschnittliste' })).toBeVisible()
  await expect(page.getByTestId('model-area')).toBeHidden()
  expect(Math.round((await box(page, 'output-dock')).width)).toBe(1100 - 288)
  // a message has no canvas to stand on now: it shows over the pane, below its header
  // (a long one: a message stays as long as it takes to read)
  const text = 'Musternachricht: eine Meldung, die lange genug stehen bleibt, damit ihre Lage unter dem Kopf der Unterlage gemessen werden kann.'
  await page.evaluate((text) => window.__uiStore.getState().setExportStatus(text), text)
  const message = page.getByTestId('output-messages').getByTestId('app-toast')
  await expect(message).toBeVisible()
  await expect(message).toHaveText(text)
  const heading = (await page.getByRole('region', { name: 'Zuschnittliste' }).getByRole('heading', { name: 'Zuschnittliste' }).boundingBox())!
  expect((await message.boundingBox())!.y).toBeGreaterThan(heading.y + heading.height)
  const toggle = page.getByTestId('output-model-toggle')
  await expect(toggle).toHaveAttribute('aria-pressed', 'false')
  await toggle.click()
  await expect(page.getByTestId('model-area')).toBeVisible()
  expect(Math.round((await box(page, 'model-area')).width)).toBeGreaterThanOrEqual(360)
  // with the model back the message stands on its canvas again, once
  await page.evaluate((text) => window.__uiStore.getState().setExportStatus(text), text)
  await expect(page.getByTestId('output-messages')).toHaveCount(0)
  await expect(page.getByTestId('app-toast')).toHaveCount(1)
  await expect(page.getByTestId('app-toast')).toBeVisible()
})

test('leaving the workspace closes the docked output; an output open as a dialog docks on entering', async ({ page }) => {
  await bootWithSample(page)
  await loadMusterregal(page)
  await page.getByTestId('workspace-manufacturing').click()
  await page.getByTestId('manufacturing-out-cutList').click()
  await expect(page.getByRole('region', { name: 'Zuschnittliste' })).toBeVisible()
  await page.keyboard.press('Control+1')
  await expect(page.getByTestId('workspace-design')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByTestId('output-pane')).toHaveCount(0)
  expect(await outputsOpen(page)).toEqual([])
  // the other way: a dialog of the design workspace, kept and docked
  await page.evaluate(() => window.__uiStore.getState().setShowOrderListPanel(true))
  await expect(page.getByRole('dialog', { name: 'Bestellliste' })).toBeVisible()
  await page.evaluate(() => window.__uiStore.getState().setWorkspace('manufacturing'))
  await expect(page.getByRole('region', { name: 'Bestellliste' })).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

for (const view of ['front', '3d'] as const) {
  test(`${view}: the framing follows the canvas when an output docks and when it leaves`, async ({ page }) => {
    await bootWithSample(page)
    await loadMusterregal(page)
    await page.getByTestId('workspace-manufacturing').click()
    await setView(page, view)
    await page.evaluate(() => window.__uiStore.getState().triggerFitView())
    await page.waitForTimeout(300)
    /** The model's box on screen, and its canvas */
    const onScreen = () => page.evaluate(() => {
      const r = window.__r3f
      const cam = r.camera as any
      cam.updateMatrixWorld()
      const rect = r.gl.domElement.getBoundingClientRect()
      const xs: number[] = []
      for (const x of [0, 2400]) for (const y of [0, 918]) for (const z of [0, 300]) xs.push(rect.left + ((new r.THREE.Vector3(x, y, z).project(cam).x + 1) / 2) * rect.width)
      return { left: Math.min(...xs), right: Math.max(...xs), canvasLeft: rect.left, canvasRight: rect.right }
    })
    // (the 3D view frames the model's sphere from a corner: smaller)
    const fair = view === '3d' ? 300 : 400
    const wide = await onScreen()
    expect(wide.right - wide.left).toBeGreaterThan(fair)

    await page.getByTestId('manufacturing-out-cutList').click()
    await expect(page.getByRole('region', { name: 'Zuschnittliste' })).toBeVisible()
    // the canvas is 360 px now: the model is framed again and lies inside it, not cut at its sides
    await expect.poll(async () => { const m = await onScreen(); return m.canvasRight - m.canvasLeft }).toBe(360)
    await expect.poll(async () => { const m = await onScreen(); return m.left >= m.canvasLeft && m.right <= m.canvasRight }, { timeout: 8000 }).toBe(true)
    const docked = await onScreen()
    expect(docked.right - docked.left).toBeGreaterThan(view === '3d' ? 80 : 120)
    expect(docked.right - docked.left).toBeLessThan(wide.right - wide.left)

    // closed again: the model takes the wide canvas back
    await page.getByTestId('output-close').click()
    await expect.poll(async () => { const m = await onScreen(); return m.right - m.left }, { timeout: 8000 }).toBeGreaterThan(fair)
  })
}
