import { test, expect, type Page } from '@playwright/test'
import { bootWithSample, setView, canvasRect, wheelOverCanvas } from './helpers'

/**
 * Every view is framed the first time it is shown after a project load (decision 0278). A load frames the view that
 * is active; before, the other views kept their start position, so the first click on "3D View" after loading in the
 * front view could put the camera inside the model, or show nothing of it. A view the person has moved since its
 * first showing is found as they left it; the next load frames it again on its first showing. In the quad layout
 * every quadrant is framed. Invented parts, far from the origin and behind the camera's start position.
 */
type Box = { min: [number, number, number]; max: [number, number, number] }
const board = (id: string, name: string, [x, y, z]: number[], [w, h, d]: number[]) => ({
  id, name, width: w, height: h, depth: d, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', color: '#d2b48c'
})
/** A shelf "Musterregal" at (3000, 0, 3000); its id differs per load, as a loaded file brings its own */
const shelf = (id: string, x = 3000) => ({
  id, name: 'Musterregal', displayUnit: 'mm', language: 'en',
  createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  assemblies: [{ id: 'regal', name: 'Regal', visible: true, joints: [], boards: [
    board('l', 'Seite links', [x, 0, 3000], [18, 800, 300]),
    board('r', 'Seite rechts', [x + 582, 0, 3000], [18, 800, 300]),
    board('s', 'Fachboden', [x + 18, 400, 3000], [564, 18, 300])
  ] }]
})
const boxOf = (x = 3000): Box => ({ min: [x, 0, 3000], max: [x + 600, 800, 3300] })

/** The eight corners of a box in the normalised device coordinates of a camera (the active one, or a quadrant's) */
const corners = (page: Page, box: Box, view?: 'front' | 'side' | 'top' | '3d') => page.evaluate(({ box, view }) => {
  const r = view ? window.__r3fViews![view]! : window.__r3f
  const cam = r.camera as any
  cam.updateMatrixWorld()
  const out: number[][] = []
  for (const x of [box.min[0], box.max[0]]) for (const y of [box.min[1], box.max[1]]) for (const z of [box.min[2], box.max[2]]) {
    const v = new r.THREE.Vector3(x, y, z).project(cam)
    out.push([v.x, v.y, v.z])
  }
  return out
}, { box, view })

/** The whole box on screen, in front of the camera, and not a speck: what framing gives */
async function expectFramed(page: Page, box: Box, what: string, view?: 'front' | 'side' | 'top' | '3d') {
  await expect.poll(async () => {
    const pts = await corners(page, box, view)
    const inside = pts.every(([x, y, z]) => Math.abs(x) <= 1 && Math.abs(y) <= 1 && z > -1 && z < 1)
    const span = Math.max(...pts.map((p) => p[0])) - Math.min(...pts.map((p) => p[0]))
    const rise = Math.max(...pts.map((p) => p[1])) - Math.min(...pts.map((p) => p[1]))
    return inside && Math.max(span, rise) > 0.3
  }, { message: what, timeout: 4000 }).toBe(true)
}

const cameraOf = (page: Page) => page.evaluate(() => {
  const c = window.__r3f.camera as any
  return { x: c.position.x, y: c.position.y, z: c.position.z, zoom: c.zoom }
})
const load = (page: Page, project: unknown) => page.evaluate((p) => window.__projectStore.getState().loadProject(p), project)
const tab = (page: Page, name: RegExp) => page.getByRole('tab', { name })

test('a load in the front view frames the 3D, side and top views on their first showing', async ({ page }) => {
  await bootWithSample(page)
  await setView(page, 'front')
  await load(page, shelf('musterregal-1'))
  await expectFramed(page, boxOf(), 'front view, framed by the load')

  // the first click on 3D after the load: the whole shelf in view, not the start position of the orbit camera
  await tab(page, /^(3D-Ansicht|3D View)$/).click()
  await expect.poll(() => page.evaluate(() => (window.__r3f.camera as any).type)).toBe('PerspectiveCamera')
  await expectFramed(page, boxOf(), '3D view on its first showing')
  await tab(page, /^(Aufriss|Side View)$/).click()
  await expectFramed(page, boxOf(), 'side view on its first showing')
  await tab(page, /^(Draufsicht|Top View)$/).click()
  await expectFramed(page, boxOf(), 'top view on its first showing')
})

test('a view moved after its first showing is found as it was left; the next load frames it again', async ({ page }) => {
  await bootWithSample(page)
  await setView(page, 'front')
  await load(page, shelf('musterregal-1'))
  await tab(page, /^(Aufriss|Side View)$/).click()
  await expectFramed(page, boxOf(), 'side view framed')

  // the person zooms into the side view
  const rect = await canvasRect(page)
  for (let i = 0; i < 6; i++) await wheelOverCanvas(page, rect.x + rect.width / 2, rect.y + rect.height / 2, -100)
  await page.waitForTimeout(150)
  const moved = await cameraOf(page)
  await tab(page, /^(Frontsicht|Front View)$/).click()
  await page.waitForTimeout(200)
  await tab(page, /^(Aufriss|Side View)$/).click()
  await page.waitForTimeout(300)
  expect(await cameraOf(page), 'shown again: as the person left it, not framed').toEqual(moved)

  // another project: its first showing frames the side view again
  await tab(page, /^(Frontsicht|Front View)$/).click()
  await load(page, shelf('musterregal-2', 5000))
  await tab(page, /^(Aufriss|Side View)$/).click()
  await expectFramed(page, boxOf(5000), 'side view after the next load')
  expect((await cameraOf(page)).zoom).not.toBeCloseTo(moved.zoom, 3)
})

test('after a load in the single layout every quadrant of the quad layout is framed', async ({ page }) => {
  await bootWithSample(page)
  await setView(page, 'front')
  await load(page, shelf('musterregal-1'))
  await page.getByRole('button', { name: /^(Vier Ansichten|Four views)$/ }).click()
  await page.waitForFunction(() => { const v = window.__r3fViews; return !!(v?.front && v.side && v.top && v['3d']) })
  for (const view of ['front', 'side', 'top', '3d'] as const) await expectFramed(page, boxOf(), `quadrant ${view}`, view)
})
