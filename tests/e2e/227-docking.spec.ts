import { test, expect, type Page } from '@playwright/test'
import { bootWithSample, selectBoard } from './helpers'
import { openFinding, unfoldAllChecks } from './findings-helpers'

/**
 * The docking rules (decision 0287). The findings column was 384 px and docked whatever was left of the canvas; the
 * properties card floated over the canvas beside it, so at 1280 px the canvas kept about 640 px and at 1024 about
 * 380; the assistant covered 320 of the findings column's 384 px. Now the right column is 320 px and holds the
 * findings, the assistant and — in a window under 1400 px — the properties card, one at a time with a tab each; it
 * docks while the canvas keeps 560 px, else it lies over the canvas' right edge. The 3D selection tag no longer
 * repeats the part's name the card shows. The sample wall cabinet.
 */
const width = async (page: Page, sel: string) => (await page.locator(sel).first().boundingBox())!.width
const column = (page: Page) => page.getByTestId('right-column')

test('at 1280 px the findings dock at 320 px; a part chosen on the model comes forward as a tab, one chosen in the list does not', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  const { assemblyId } = await bootWithSample(page)
  await page.evaluate(() => { window.__uiStore.getState().setShowAssemblyDrawer(true); window.__uiStore.getState().setShowFindingsPanel(true) })
  await expect(column(page)).toHaveAttribute('data-mode', 'docked')
  expect(await width(page, '[data-testid="right-column"]')).toBe(320)
  expect(await width(page, '[data-canvas-area]')).toBeGreaterThanOrEqual(560)
  await expect(page.getByTestId('properties-card')).toHaveCount(0)

  // chosen on the model: the card is a tab of the column, in front; nothing floats over the canvas
  await selectBoard(page, assemblyId, 'b-links')
  await expect(column(page)).toHaveAttribute('data-front', 'card')
  await expect(page.getByTestId('properties-card')).toHaveAttribute('data-docked', 'true')
  await expect(page.getByTestId('right-column-tab-card')).toHaveAttribute('aria-selected', 'true')
  expect(await width(page, '[data-canvas-area]')).toBeGreaterThanOrEqual(560)
  // the findings light brings the list forward, the card stays a tab
  await page.getByTestId('hud-findings').click()
  await expect(column(page)).toHaveAttribute('data-front', 'findings')
  await expect(page.getByTestId('findings-panel')).toBeVisible()
  await expect(page.getByTestId('right-column-tab-card')).toBeVisible()
  // a finding clicked in the list selects its part and keeps the list in front
  await page.evaluate(() => window.__projectStore.getState().updateBoard('asm-1', 'b-einlegeboden', { hardware: [] }))
  await unfoldAllChecks(page.getByTestId('findings-panel'))
  const row = page.locator('[data-testid="finding"]').first()
  await openFinding(row)
  await expect.poll(() => page.evaluate(() => window.__uiStore.getState().selectedBoardIds.length)).toBeGreaterThan(0)
  await expect(column(page)).toHaveAttribute('data-front', 'findings')
  // the tab brings the card back
  await page.getByTestId('right-column-tab-card').click()
  await expect(column(page)).toHaveAttribute('data-front', 'card')
  // the findings closed: the card floats again
  await page.evaluate(() => window.__uiStore.getState().setShowFindingsPanel(false))
  await expect(page.getByTestId('properties-card')).toHaveAttribute('data-docked', 'false')
  await expect(column(page)).toHaveCount(0)
})

test('at 1024 px with the parts column the canvas keeps its width: the findings lie over its edge', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 })
  await bootWithSample(page)
  await page.evaluate(() => window.__uiStore.getState().setShowAssemblyDrawer(true))
  const before = await width(page, '[data-canvas-area]')
  await page.evaluate(() => window.__uiStore.getState().setShowFindingsPanel(true))
  await expect(column(page)).toHaveAttribute('data-mode', 'overlay')
  expect(await width(page, '[data-canvas-area]')).toBe(before)
  expect(await width(page, '[data-testid="right-column"]')).toBe(320)
  // inside the canvas, at its right edge
  const area = (await page.locator('[data-canvas-area]').boundingBox())!
  const col = (await column(page).boundingBox())!
  expect(Math.abs(col.x + col.width - (area.x + area.width))).toBeLessThan(1)
  // the parts column closed: room again to dock
  await page.evaluate(() => window.__uiStore.getState().setShowAssemblyDrawer(false))
  await expect(column(page)).toHaveAttribute('data-mode', 'docked')
})

test('in a wide window the card floats beside the docked findings', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 1000 })
  const { assemblyId } = await bootWithSample(page)
  await page.evaluate(() => window.__uiStore.getState().setShowFindingsPanel(true))
  await selectBoard(page, assemblyId, 'b-links')
  await expect(page.getByTestId('properties-card')).toHaveAttribute('data-docked', 'false')
  await expect(page.getByTestId('right-column-tab-card')).toHaveCount(0)
  // the card floats over the canvas, not over the column
  const card = (await page.getByTestId('properties-card').boundingBox())!
  const col = (await column(page).boundingBox())!
  expect(card.x + card.width).toBeLessThanOrEqual(col.x)
})

test('the assistant docks beside the findings as a tab, never over them', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await bootWithSample(page)
  await page.evaluate(() => { window.__uiStore.getState().setShowFindingsPanel(true); window.__uiStore.getState().setShowChatPanel(true) })
  await expect(column(page)).toHaveAttribute('data-front', 'chat')
  await expect(page.getByTestId('chat-panel')).toBeVisible()
  // inside the column, not fixed over the window
  const chat = (await page.getByTestId('chat-panel').boundingBox())!
  const col = (await column(page).boundingBox())!
  expect(chat.x).toBeGreaterThanOrEqual(col.x - 0.5)
  expect(chat.x + chat.width).toBeLessThanOrEqual(col.x + col.width + 0.5)
  await page.getByTestId('right-column-tab-findings').click()
  await expect(page.getByTestId('findings-panel')).toBeVisible()
  await expect(page.getByTestId('chat-panel')).toBeHidden()
  // the assistant closed: the findings alone, no tabs
  await page.evaluate(() => window.__uiStore.getState().setShowChatPanel(false))
  await expect(page.getByTestId('right-column-tab-findings')).toHaveCount(0)
  await expect(page.getByTestId('findings-panel')).toBeVisible()
})

test('the 3D selection tag no longer names the part in the design; the card does', async ({ page }) => {
  const { assemblyId } = await bootWithSample(page)
  await page.evaluate(() => window.__uiStore.getState().setActiveView('3d'))
  await selectBoard(page, assemblyId, 'b-links')
  await expect(page.getByTestId('selection-pill')).toBeVisible()
  await expect(page.getByTestId('selection-pill')).not.toContainText(/Seitenwand/)
  await expect(page.getByTestId('properties-card')).toContainText(/Wandschrank \d+/)
})
