import { test, expect, type Page } from '@playwright/test'
import { bootWithSample, setView } from './helpers'

/**
 * Framing leaves room for what lies over the canvas (decision 0288). F and every automatic framing fitted the model to
 * the whole canvas less a fixed margin, so the tool strip, the HUD and the properties card covered its edges. Now each
 * overlay over the view takes the side where it costs the least — the tool strip the left, the HUD row the bottom, the
 * floating card the right — and the model fits what is left, in its middle. An invented, wide shelf "Musterregal".
 */
type Rect = { left: number; top: number; right: number; bottom: number }

async function loadWide(page: Page): Promise<void> {
  await page.evaluate(() => {
    const board = (id: string, w: number, h: number, d: number, x: number, y: number) => ({ id, name: id, width: w, height: h, depth: d,
      position: { x, y, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex-birke', color: '#eeddcc' })
    window.__projectStore.getState().loadProject({
      id: 'breit', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '', updatedAt: '',
      assemblies: [{ id: 'r', name: 'Regal', visible: true, joints: [], boards: [
        board('links', 18, 900, 300, 0, 0), board('rechts', 18, 900, 300, 2382, 0), board('boden', 2364, 19, 300, 18, 0), board('deckel', 2400, 19, 300, 0, 900)
      ] }]
    })
  })
}

/** The model's box on screen (px, client coordinates): its eight corners projected */
const modelOnScreen = (page: Page) => page.evaluate((): Rect => {
  const r = window.__r3f
  const cam = r.camera as any
  cam.updateMatrixWorld()
  const rect = r.gl.domElement.getBoundingClientRect()
  const xs: number[] = [], ys: number[] = []
  for (const x of [0, 2400]) for (const y of [0, 919]) for (const z of [0, 300]) {
    const v = new r.THREE.Vector3(x, y, z).project(cam)
    xs.push(rect.left + ((v.x + 1) / 2) * rect.width); ys.push(rect.top + ((1 - v.y) / 2) * rect.height)
  }
  return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) }
})
const rectOf = async (page: Page, sel: string): Promise<Rect> => {
  const b = (await page.locator(sel).first().boundingBox())!
  return { left: b.x, top: b.y, right: b.x + b.width, bottom: b.y + b.height }
}
const meets = (a: Rect, b: Rect) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom
/** What F does (useKeyboard: triggerFitView) */
const pressF = async (page: Page) => { await page.evaluate(() => window.__uiStore.getState().triggerFitView()); await page.waitForTimeout(250) }

for (const view of ['front', '3d'] as const) {
  test(`${view}: F fits the model clear of the tool strip, the HUD and the floating card`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 })
    await bootWithSample(page)
    await loadWide(page)
    await setView(page, view)
    // the HUD open, so it reaches far into the view
    await page.getByTestId('context-hud').getByRole('button', { name: /Kürzel einblenden|Show shortcuts/ }).click()
    await pressF(page)
    let model = await modelOnScreen(page)
    for (const sel of ['[role="toolbar"][aria-orientation="vertical"]', '[data-testid="context-hud"]']) expect(meets(model, await rectOf(page, sel)), sel).toBe(false)
    const canvas = await rectOf(page, 'canvas')
    expect(model.left).toBeGreaterThanOrEqual(canvas.left)
    expect(model.right).toBeLessThanOrEqual(canvas.right)

    // a part selected: the card floats at the right, and F leaves it free too
    await page.evaluate(() => window.__uiStore.getState().selectBoard('r', 'deckel'))
    await expect(page.getByTestId('properties-card')).toHaveAttribute('data-docked', 'false')
    await pressF(page)
    model = await modelOnScreen(page)
    expect(meets(model, await rectOf(page, '[data-testid="properties-card"]'))).toBe(false)
    expect(meets(model, await rectOf(page, '[data-testid="context-hud"]'))).toBe(false)
    // still a fair size across what is left (the 3D view frames the model's sphere from a corner: smaller)
    const card = await rectOf(page, '[data-testid="properties-card"]')
    expect(model.right - model.left).toBeGreaterThan((view === '3d' ? 0.2 : 0.4) * (card.left - canvas.left))
  })
}
