import { test, expect, type Page } from '@playwright/test'
import { bootWithSample } from './helpers'

/**
 * The HUD over the model (decision 0284). It started open with five shortcut lines over the model's corner, and its
 * lights said "STATIK 12 ?96": counts without units, the unknown part a bare "?N" explained only in a tooltip; at
 * 1024 px the row broke its numbers ("?" over "366"). Now it starts folded to its row of lights — the shortcut lines
 * show while the project is empty and when the person unfolds them, which is remembered —, each light says what it
 * counts ("Statik 1 Teil · 2 offen"), the unknown part worded in the unknown colour, a neutral count (the joints) in
 * the light's own grey, and the row wraps between lights, never inside one. The sample wall cabinet, changed in place.
 */
const UNKNOWN_SOFT = 'rgb(196, 181, 253)'   // utils/stateColors STATE_COLORS.unknown.soft
const CHROME_MUTED = 'rgb(161, 161, 170)'   // index.css --color-chrome-muted

const colour = (page: Page, testId: string) => page.getByTestId(testId).evaluate((el) => getComputedStyle(el).color)

test('the HUD starts folded; each light says what it counts, the unknown worded in its colour, the joints neutral', async ({ page }) => {
  await bootWithSample(page)
  const hud = page.getByTestId('context-hud')
  await expect(hud).toHaveAttribute('data-expanded', 'false')
  await expect(page.getByTestId('hud-shortcuts')).toHaveCount(0)

  // the loose shelf without its pins: one part fails, and the light says "1 Teil"
  await page.evaluate(() => window.__projectStore.getState().updateBoard('asm-1', 'b-einlegeboden', { hardware: [] }))
  const statics = page.getByTestId('hud-statics')
  await expect(page.getByTestId('hud-statics-count')).toHaveText('1')
  await expect(statics).toContainText(/1\s*(Teil|part)\b/)
  // the bottom of a material nobody knows: not checked, said as "N offen" in the unknown colour, never "?N"
  await page.evaluate(() => window.__projectStore.getState().updateBoard('asm-1', 'b-boden', { materialId: 'gibt-es-nicht' }))
  const open = page.getByTestId('hud-statics-unknown')
  await expect(open).toHaveText(/^\d+ (offen|open)$/)
  expect(await colour(page, 'hud-statics-unknown')).toBe(UNKNOWN_SOFT)
  await expect(page.getByTestId('hud-lights')).not.toContainText('?')
  // the findings light words its open ones the same way
  await expect(page.getByTestId('hud-findings-unknown')).toHaveText(/^\d+ (offen|open)$/)

  // the joints count is no alarm: the light's own grey
  await expect(page.getByTestId('hud-joints-count')).toBeVisible()
  expect(await colour(page, 'hud-joints-count')).toBe(CHROME_MUTED)
  await expect(page.getByTestId('hud-joints')).not.toHaveAttribute('data-warn', 'true')
})

test('an empty project shows the shortcut lines until the person folds them; unfolding is remembered', async ({ page }) => {
  await bootWithSample(page)
  const hud = page.getByTestId('context-hud')
  await expect(hud).toHaveAttribute('data-expanded', 'false')
  await page.evaluate(() => window.__projectStore.getState().loadProject({
    id: 'leer', name: 'Leer', displayUnit: 'mm', language: 'de', createdAt: '', updatedAt: '', assemblies: []
  }))
  await expect(hud).toHaveAttribute('data-expanded', 'true')
  await expect(page.getByTestId('hud-shortcuts')).toBeVisible()
  // the empty project's hint stays, the HUD under it
  await expect(page.getByTestId('empty-project-hint')).toBeVisible()
  await hud.getByRole('button', { name: /Kürzel ausblenden|Hide shortcuts/ }).click()
  await expect(hud).toHaveAttribute('data-expanded', 'false')
  // folded for an empty project is no choice to remember; unfolding is
  expect(await page.evaluate(() => localStorage.getItem('abrichten-hud-collapsed'))).toBeNull()
  await hud.getByRole('button', { name: /Kürzel einblenden|Show shortcuts/ }).click()
  await expect(hud).toHaveAttribute('data-expanded', 'true')
  expect(await page.evaluate(() => localStorage.getItem('abrichten-hud-collapsed'))).toBe('0')
})

test('at 1024 px with the parts column open no light breaks inside itself; the row wraps between lights', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 })
  await bootWithSample(page)
  // every light with counts and words: a failing part, an unknown material, a collision
  await page.evaluate(() => {
    const s = window.__projectStore.getState()
    s.updateBoard('asm-1', 'b-einlegeboden', { hardware: [] })
    s.updateBoard('asm-1', 'b-boden', { materialId: 'gibt-es-nicht' })
    window.__uiStore.getState().setShowAssemblyDrawer(true)
  })
  await expect(page.getByTestId('hud-statics-unknown')).toBeVisible()
  const lights = page.getByTestId('hud-lights').locator(':scope > button, :scope > span > button')
  const n = await lights.count()
  expect(n).toBeGreaterThanOrEqual(4)
  for (let i = 0; i < n; i++) {
    const box = (await lights.nth(i).boundingBox())!
    // one line: the light's own height (h-5), never two
    expect(box.height, await lights.nth(i).getAttribute('data-testid') ?? `light ${i}`).toBeLessThanOrEqual(22)
  }
  // the HUD stays inside the canvas
  const area = (await page.locator('[data-canvas-area]').boundingBox())!
  const hud = (await page.getByTestId('context-hud').boundingBox())!
  expect(hud.x).toBeGreaterThanOrEqual(area.x)
  expect(hud.x + hud.width).toBeLessThanOrEqual(area.x + area.width + 0.5)
})
