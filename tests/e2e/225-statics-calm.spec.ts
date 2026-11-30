import { test, expect, type Page } from '@playwright/test'
import { bootWithSample, fitView, setView } from './helpers'

/**
 * The statics overlay on the model (decision 0285, supersedes 0082 in part). It drew a label on every part with
 * something to say — about forty on the published example, most of them quiet ("unsicher: elastisches Bett") —, and
 * its legend lay unfolded over the model with a run-on head. Now what fails keeps its label (no support, a break, a
 * load path that ends, a joint across air); what is quiet is a small marker in its state's colour whose text opens
 * under the pointer; labels that would cover each other give way (one row up or down, or to a marker); the legend
 * starts folded to a short answer and a chip per count. An invented shelf unit "Musterregal": a plate on an elastic
 * bed (unsure: quiet), boards floating above it (no support: loud).
 */
async function loadShelf(page: Page, floating: number[]): Promise<void> {
  await page.evaluate((ys) => window.__projectStore.getState().loadProject({
    id: `calm-${ys.join('-')}`, name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '', updatedAt: '',
    assemblies: [{ id: 'r', name: 'Regal', visible: true, boards: [
      { id: 'links', name: 'links', width: 18, height: 720, depth: 300, position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex-birke', color: '#eeddcc' },
      { id: 'rechts', name: 'rechts', width: 18, height: 720, depth: 300, position: { x: 582, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex-birke', color: '#eeddcc' },
      { id: 'fach', name: 'fach', width: 564, height: 19, depth: 300, position: { x: 18, y: 400, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex-birke', color: '#eeddcc' },
      { id: 'platte', name: 'platte', width: 600, height: 20, depth: 300, position: { x: 0, y: 720, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex-birke', color: '#eeddcc' },
      ...ys.map((y, i) => ({ id: `lose${i + 1}`, name: `lose${i + 1}`, width: 400, height: 18, depth: 300, position: { x: 100, y, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex-birke', color: '#eeddcc' }))
    ], joints: [
      ...['links', 'rechts'].map((b) => ({ id: `fach-${b}`, type: 'screw', boardA: 'fach', boardB: b, position: { x: 0, y: 0, z: 0 }, fasteners: [{ id: 's', type: 'wood_screw', diameter: 4, length: 40, quantity: 4, headType: 'countersunk', material: 'steel' }] })),
      ...['links', 'rechts'].map((b) => ({ id: `platte-${b}`, type: 'bed', boardA: 'platte', boardB: b, position: { x: 0, y: 0, z: 0 }, fasteners: [] }))
    ] }]
  }), floating)
}
const marker = (page: Page, id: string) => page.locator(`[data-testid="static-marker"][data-board-id="${id}"]`)
const label = (page: Page, id: string) => page.locator(`[data-testid="static-label"][data-board-id="${id}"]`)

test('what fails keeps its label; what is quiet is a marker whose text opens under the pointer', async ({ page }) => {
  await bootWithSample(page)
  await loadShelf(page, [1100])
  await setView(page, '3d')
  await page.evaluate(() => window.__uiStore.getState().toggleStaticOverlay())
  await fitView(page)

  // loud: the board floating above has no support, and says so
  await expect(label(page, 'lose1')).toBeVisible()
  await expect(label(page, 'lose1')).toHaveAttribute('data-loud', 'true')
  await expect(label(page, 'lose1')).toContainText(/Auflager|support/)
  // quiet: the plate on its elastic bed is a marker, not a label, in the unknown colour
  await expect(label(page, 'platte')).toHaveCount(0)
  const m = marker(page, 'platte')
  await expect(m).toBeVisible()
  await expect(m).toHaveAttribute('data-state', 'unknown')
  expect(await m.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe('rgb(167, 139, 250)')   // STATE_COLORS.unknown.screen
  const size = (await m.boundingBox())!
  expect(size.width).toBeLessThanOrEqual(12)
  // its text opens under the pointer, as the label would have said it
  const text = page.getByTestId('static-marker-text')
  await expect(text).toBeHidden()
  await m.hover()
  await expect(text).toBeVisible()
  await expect(text).toContainText(/elastisch|elastic/)
  await expect(text).toHaveAttribute('data-board-id', 'platte')
  // a click on the marker selects its part, which then has its label
  await m.click()
  await expect.poll(() => page.evaluate(() => window.__uiStore.getState().selectedBoardIds)).toEqual(['platte'])
  await expect(label(page, 'platte')).toBeVisible()
})

test('labels that would cover each other give way: a row up or down, or to a marker; none is lost', async ({ page }) => {
  await bootWithSample(page)
  // five boards floating one above the other, 25 mm apart: their labels would lie on each other
  await loadShelf(page, [1100, 1125, 1150, 1175, 1200])
  await setView(page, '3d')
  await page.evaluate(() => window.__uiStore.getState().toggleStaticOverlay())
  await fitView(page)
  await expect(page.getByTestId('static-label')).toHaveCount(5)
  await page.waitForTimeout(300)
  const ids = ['lose1', 'lose2', 'lose3', 'lose4', 'lose5']
  const shown: { x: number; y: number; width: number; height: number }[] = []
  for (const id of ids) {
    const placed = await label(page, id).getAttribute('data-placed')
    if (placed === 'true') shown.push((await label(page, id).boundingBox())!)
    // a label that gave way leaves its marker on the part
    else await expect(marker(page, id)).toBeVisible()
  }
  expect(shown.length).toBeGreaterThanOrEqual(2)
  const overlap = (a: typeof shown[0], b: typeof shown[0]) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
  for (const [i, a] of shown.entries()) for (const b of shown.slice(i + 1)) expect(overlap(a, b)).toBe(false)
  // inside the canvas
  const canvas = (await page.locator('canvas').first().boundingBox())!
  for (const b of shown) {
    expect(b.x).toBeGreaterThanOrEqual(canvas.x)
    expect(b.x + b.width).toBeLessThanOrEqual(canvas.x + canvas.width)
  }
})

test('the legend starts folded to a short answer and a chip per count', async ({ page }) => {
  await bootWithSample(page)
  await loadShelf(page, [1100])
  await setView(page, '3d')
  await page.evaluate(() => window.__uiStore.getState().toggleStaticOverlay())
  const legend = page.getByTestId('static-legend')
  await expect(legend).toHaveAttribute('data-collapsed', 'true')
  await expect(page.getByTestId('static-legend-body')).toHaveCount(0)
  await expect(page.getByTestId('static-legend-answer')).toHaveAttribute('data-verdict', 'fails')
  await expect(page.getByTestId('static-legend-chip-unsupported')).toHaveText(/^1 (ohne Auflager|unsupported|without support)/)
  await expect(page.getByTestId('static-legend-chip-unsure')).toBeVisible()
  // a chip in its state's colour: what fails critical, a doubt unknown
  const bg = (id: string) => page.getByTestId(id).evaluate((el) => getComputedStyle(el).color)
  expect(await bg('static-legend-chip-unsupported')).toBe('rgb(252, 165, 165)')   // critical soft
  expect(await bg('static-legend-chip-unsure')).toBe('rgb(196, 181, 253)')        // unknown soft
})
