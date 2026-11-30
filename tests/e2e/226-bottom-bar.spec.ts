import { test, expect, type Page } from '@playwright/test'
import { bootWithSample, selectBoard, setView } from './helpers'

/**
 * One bar along the bottom of the canvas and named layers (decision 0286). The HUD, the statics legend and the step
 * timeline were boxes placed each on its own: below about 1400 px of canvas the legend lay over the HUD (switching the
 * statics on could cover the HUD's own fold button) and over the properties card's Duplicate/Delete row. Now the HUD
 * is at the bar's left, the legend beside it (above it where both do not fit), the bar ends left of the floating card,
 * and in the assembly workspace it stands above the timeline. The sample wall cabinet.
 */
type Box = { x: number; y: number; width: number; height: number }
const overlap = (a: Box, b: Box) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
const box = async (page: Page, testId: string): Promise<Box> => (await page.getByTestId(testId).boundingBox())!

async function legendOpen(page: Page): Promise<void> {
  await page.evaluate(() => {
    const ui = window.__uiStore.getState()
    if (!ui.showStaticOverlay) ui.toggleStaticOverlay()
    ui.setStaticLegendCollapsed(false)
  })
  await expect(page.getByTestId('static-legend-body')).toBeVisible()
}

test('the folded legend lies in the bar beside the HUD, not over it', async ({ page }) => {
  await bootWithSample(page)
  await setView(page, '3d')
  await page.evaluate(() => window.__uiStore.getState().toggleStaticOverlay())
  await expect(page.getByTestId('static-legend')).toHaveAttribute('data-collapsed', 'true')
  const hud = await box(page, 'context-hud')
  const legend = await box(page, 'static-legend')
  expect(legend.x >= hud.x + hud.width || legend.y + legend.height <= hud.y).toBe(true)
  expect(overlap(hud, legend)).toBe(false)
})

for (const [w, h] of [[1280, 720], [1024, 768]] as const) {
  test(`at ${w} px the legend never covers the HUD, and neither leaves the canvas`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h })
    await bootWithSample(page)
    await page.evaluate(() => window.__uiStore.getState().setShowAssemblyDrawer(true))
    await setView(page, '3d')
    await legendOpen(page)
    const hud = await box(page, 'context-hud')
    const legend = await box(page, 'static-legend')
    expect(overlap(hud, legend)).toBe(false)
    // the HUD's fold button can be clicked with the statics on
    await page.getByTestId('context-hud').getByRole('button', { name: /Kürzel einblenden|Show shortcuts/ }).click()
    await expect(page.getByTestId('context-hud')).toHaveAttribute('data-expanded', 'true')
    const area = (await page.locator('[data-canvas-area]').boundingBox())!
    for (const b of [await box(page, 'context-hud'), await box(page, 'static-legend')]) {
      expect(b.x).toBeGreaterThanOrEqual(area.x)
      expect(b.x + b.width).toBeLessThanOrEqual(area.x + area.width + 0.5)
      expect(b.y).toBeGreaterThanOrEqual(area.y)
    }
    expect(overlap(await box(page, 'context-hud'), await box(page, 'static-legend'))).toBe(false)
  })
}

test('the bar ends left of the floating properties card: the legend leaves its Duplicate/Delete row free', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  const { assemblyId } = await bootWithSample(page)
  await setView(page, '3d')
  await legendOpen(page)
  await selectBoard(page, assemblyId, 'b-links')
  const card = page.getByTestId('properties-card')
  await expect(card).toHaveAttribute('data-docked', 'false')
  const c = (await card.boundingBox())!
  for (const id of ['static-legend', 'context-hud']) expect(overlap(await box(page, id), c), id).toBe(false)
  // the card's own buttons are reachable
  const del = (await card.getByTitle(/^(Löschen|Delete) \((Del|Entf)\)$/).boundingBox())!
  for (const id of ['static-legend', 'context-hud']) expect(overlap(await box(page, id), del), id).toBe(false)
})

test('in the assembly workspace the bar stands above the step timeline', async ({ page }) => {
  await bootWithSample(page)
  await page.evaluate(() => {
    const s = window.__projectStore.getState()
    s.setAssemblySteps([{ id: 's1', title: 'Korpus', boardIds: ['b-boden', 'b-links', 'b-rechts'] }, { id: 's2', title: 'Rückwand', boardIds: ['b-rueckwand'] }])
    window.__uiStore.getState().setWorkspace('assembly')
    window.__uiStore.getState().setAssemblyStep(0)
    const ui = window.__uiStore.getState()
    if (!ui.showStaticOverlay) ui.toggleStaticOverlay()
  })
  const timeline = await box(page, 'assembly-timeline')
  await expect(page.getByTestId('static-legend')).toBeVisible()
  for (const id of ['context-hud', 'static-legend']) {
    const b = await box(page, id)
    expect(overlap(b, timeline), id).toBe(false)
    expect(b.y + b.height, id).toBeLessThanOrEqual(timeline.y + 0.5)
  }
})

test('the layers are named: the bar in the HUD layer, a column over the canvas in the drawer layer above it', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 })
  await bootWithSample(page)
  const z = (sel: string) => page.locator(sel).first().evaluate((el) => getComputedStyle(el).zIndex)
  expect(await z('[data-testid="canvas-bottom-bar"]')).toBe('30')
  // the parts column and the findings leave less than 560 px of canvas: the column lies over the canvas' edge
  await page.evaluate(() => { window.__uiStore.getState().setShowAssemblyDrawer(true); window.__uiStore.getState().setShowFindingsPanel(true) })
  await expect(page.getByTestId('right-column')).toHaveAttribute('data-mode', 'overlay')
  expect(await z('[data-testid="right-column"]')).toBe('45')
})
