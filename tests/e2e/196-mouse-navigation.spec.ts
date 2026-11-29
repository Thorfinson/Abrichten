import { test, expect, type Page } from '@playwright/test'
import { bootWithSample, setView, fitView, canvasRect, dragCanvas, getCameraInfo, getUI, projectToCanvas } from './helpers'

/**
 * One mouse layout for every device, no middle button needed (decision 0256, utils/canvasInput cameraDragFor):
 * a right drag orbits the 3D view round the part under the pointer, ⇧ + right drag pans (camera and target
 * together), a right click that does not move opens the part's context menu, ⌥ + left drag orbits and ⇧⌥ + left
 * drag pans for a trackpad or a one-button mouse, and the wheel zooms towards the cursor in every view.
 */

type V = { x: number; y: number; z: number }
const dist = (a: V, b: V) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)

/** 3D: camera, orbit target and view direction */
async function orbitState(page: Page) {
  return page.evaluate(() => {
    const r = window.__r3f as any
    const cam = r.camera
    const dir = cam.getWorldDirection(new r.THREE.Vector3())
    const xyz = (v: any) => ({ x: v.x, y: v.y, z: v.z })
    return { pos: xyz(cam.position), target: xyz(r.controls.target), dir: xyz(dir), dist: cam.position.distanceTo(r.controls.target) }
  })
}

/** The point of a part (a mesh named after a board) under a client position, or null */
async function partPointAt(page: Page, x: number, y: number): Promise<V | null> {
  return page.evaluate(({ x, y }) => {
    const r = window.__r3f as any
    const T = r.THREE
    const ids = new Set(window.__projectStore.getState().project.assemblies.flatMap((a: any) => a.boards.map((b: any) => b.id)))
    const meshes: any[] = []
    r.scene.traverseVisible((o: any) => { if (o.isMesh && ids.has(o.name)) meshes.push(o) })
    const rect = r.gl.domElement.getBoundingClientRect()
    const ray = new T.Raycaster()
    ray.setFromCamera(new T.Vector2(((x - rect.left) / rect.width) * 2 - 1, -((y - rect.top) / rect.height) * 2 + 1), r.camera)
    const hit = ray.intersectObjects(meshes, false)[0]
    return hit ? { x: hit.point.x, y: hit.point.y, z: hit.point.z } : null
  }, { x, y })
}

/** Dispatches a wheel notch like a mouse sends it, over the canvas at (x, y) */
async function wheelNotch(page: Page, x: number, y: number, deltaY: number): Promise<void> {
  await page.evaluate(({ x, y, deltaY }) => {
    window.__r3f.gl.domElement.dispatchEvent(new WheelEvent('wheel', { clientX: x, clientY: y, deltaY, deltaMode: 0, bubbles: true, cancelable: true }))
  }, { x, y, deltaY })
  await page.waitForTimeout(30)
}

/** Windows sends contextmenu on release, other platforms on press: ask for the menu at the release point once */
const contextMenuAt = (page: Page, x: number, y: number) => page.evaluate(({ x, y }) => {
  if (window.__uiStore.getState().contextMenu) return
  window.__r3f.gl.domElement.dispatchEvent(new MouseEvent('contextmenu', { clientX: x, clientY: y, button: 2, bubbles: true, cancelable: true }))
}, { x, y })
const menu = (page: Page) => page.evaluate(() => window.__uiStore.getState().contextMenu)

async function boot3d(page: Page) {
  await bootWithSample(page)
  await setView(page, '3d')
  await fitView(page)
  await page.waitForTimeout(300)
  const rect = await canvasRect(page)
  // the middle of the view lies on the cabinet
  const at = { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 }
  return { rect, at }
}

test.describe('3D: the right button', () => {
  test('a right drag orbits round the part under the pointer: the angle changes, that point stays where it was', async ({ page }) => {
    const { at } = await boot3d(page)
    const pivot = await partPointAt(page, at.x, at.y)
    expect(pivot, 'a part under the pointer').not.toBeNull()
    const selection = (await getUI(page)).selectedBoardIds
    const before = await orbitState(page)

    await dragCanvas(page, at, { x: at.x + 180, y: at.y + 50 }, 20, 'right')

    const after = await orbitState(page)
    expect(dist(after.dir, before.dir), 'the camera angle changed').toBeGreaterThan(0.3)
    expect(after.dist).toBeCloseTo(before.dist, 3)
    const px = await projectToCanvas(page, pivot!)
    expect(Math.abs(px.x - at.x)).toBeLessThan(1.5)
    expect(Math.abs(px.y - at.y)).toBeLessThan(1.5)
    // the drag selected nothing and opened no menu
    expect((await getUI(page)).selectedBoardIds).toEqual(selection)
    await contextMenuAt(page, at.x + 180, at.y + 50)
    await page.waitForTimeout(100)
    expect(await menu(page)).toBeNull()
  })

  test('over empty space a right drag orbits round the middle of the parts in view', async ({ page }) => {
    const { rect } = await boot3d(page)
    const corner = { x: rect.x + 60, y: rect.y + 60 }
    expect(await partPointAt(page, corner.x, corner.y), 'empty space at the corner').toBeNull()
    const middle = await page.evaluate(() => {
      const r = window.__r3f as any
      const T = r.THREE
      const ids = new Set(window.__projectStore.getState().project.assemblies.flatMap((a: any) => a.boards.map((b: any) => b.id)))
      const box = new T.Box3()
      r.scene.traverseVisible((o: any) => { if (o.isMesh && ids.has(o.name)) box.union(new T.Box3().setFromObject(o)) })
      const c = box.getCenter(new T.Vector3())
      return { x: c.x, y: c.y, z: c.z }
    })
    const seen = await projectToCanvas(page, middle)
    const before = await orbitState(page)
    await dragCanvas(page, corner, { x: corner.x + 160, y: corner.y + 40 }, 20, 'right')
    expect(dist((await orbitState(page)).dir, before.dir)).toBeGreaterThan(0.3)
    const now = await projectToCanvas(page, middle)
    expect(Math.abs(now.x - seen.x)).toBeLessThan(1.5)
    expect(Math.abs(now.y - seen.y)).toBeLessThan(1.5)
  })

  test('⇧ + right drag pans: the target moves with the camera, the angle stays', async ({ page }) => {
    const { at } = await boot3d(page)
    const grabbed = await partPointAt(page, at.x, at.y)
    const before = await orbitState(page)
    await page.keyboard.down('Shift')
    await dragCanvas(page, at, { x: at.x - 150, y: at.y + 60 }, 20, 'right')
    await page.keyboard.up('Shift')
    const after = await orbitState(page)
    expect(dist(after.target, before.target), 'the target moved').toBeGreaterThan(20)
    expect(dist(after.dir, before.dir)).toBeLessThan(1e-6)
    expect(after.dist).toBeCloseTo(before.dist, 3)
    // the part grabbed follows the pointer
    const px = await projectToCanvas(page, grabbed!)
    expect(Math.abs(px.x - (at.x - 150))).toBeLessThan(2)
    expect(Math.abs(px.y - (at.y + 60))).toBeLessThan(2)
  })

  test('a right click without moving opens the context menu of the part under it', async ({ page }) => {
    const { at } = await boot3d(page)
    const before = await orbitState(page)
    await page.mouse.click(at.x, at.y, { button: 'right' })
    await contextMenuAt(page, at.x, at.y)
    await expect.poll(() => menu(page).then((m) => m?.boardId ?? null)).not.toBeNull()
    // the camera stayed
    expect(dist((await orbitState(page)).pos, before.pos)).toBeLessThan(1e-6)
  })
})

test.describe('3D: ⌥ + left, the wheel', () => {
  test('⌥ + left drag orbits and ⇧⌥ + left drag pans, with the mouse device too, without selecting', async ({ page }) => {
    const { at } = await boot3d(page)
    await page.evaluate(() => window.__uiStore.getState().setInputDevice('mouse'))
    const selection = (await getUI(page)).selectedBoardIds
    const before = await orbitState(page)
    await page.keyboard.down('Alt')
    await dragCanvas(page, at, { x: at.x + 200, y: at.y + 40 }, 20)
    const orbited = await orbitState(page)
    expect(dist(orbited.dir, before.dir)).toBeGreaterThan(0.3)
    await page.keyboard.down('Shift')
    await dragCanvas(page, at, { x: at.x - 120, y: at.y + 60 }, 20)
    await page.keyboard.up('Shift')
    await page.keyboard.up('Alt')
    const panned = await orbitState(page)
    expect(dist(panned.target, orbited.target)).toBeGreaterThan(20)
    expect(dist(panned.dir, orbited.dir)).toBeLessThan(1e-6)
    expect((await getUI(page)).selectedBoardIds).toEqual(selection)
  })

  test('the wheel zooms towards the cursor: the part under it stays under it', async ({ page }) => {
    const { rect } = await boot3d(page)
    const at = { x: rect.x + rect.width * 0.55, y: rect.y + rect.height * 0.45 }
    const under = await partPointAt(page, at.x, at.y)
    expect(under).not.toBeNull()
    const before = await orbitState(page)
    for (let i = 0; i < 5; i++) await wheelNotch(page, at.x, at.y, -100)
    const after = await orbitState(page)
    expect(after.dist).toBeLessThan(before.dist * 0.85)
    expect(dist(after.dir, before.dir)).toBeLessThan(1e-6)
    const px = await projectToCanvas(page, under!)
    expect(Math.abs(px.x - at.x)).toBeLessThan(1.5)
    expect(Math.abs(px.y - at.y)).toBeLessThan(1.5)
  })
})

test.describe('2D views', () => {
  test('a right drag pans, ⇧ + right drag too, and the wheel zooms towards the cursor', async ({ page }) => {
    await bootWithSample(page)
    await setView(page, 'front')
    await fitView(page)
    await page.waitForTimeout(200)
    const rect = await canvasRect(page)
    const at = { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 }
    const before = await getCameraInfo(page)
    await dragCanvas(page, at, { x: at.x + 200, y: at.y + 100 }, 20, 'right')
    const panned = await getCameraInfo(page)
    expect(Math.abs(panned.position.x - before.position.x) + Math.abs(panned.position.y - before.position.y)).toBeGreaterThan(50)
    await page.keyboard.down('Shift')
    await dragCanvas(page, at, { x: at.x - 200, y: at.y }, 20, 'right')
    await page.keyboard.up('Shift')
    expect(Math.abs((await getCameraInfo(page)).position.x - panned.position.x)).toBeGreaterThan(50)

    // a world point under the cursor stays under it while zooming
    const p = { x: rect.x + rect.width * 0.3, y: rect.y + rect.height * 0.6 }
    const world = await page.evaluate(({ x, y }) => {
      const r = window.__r3f
      const b = r.gl.domElement.getBoundingClientRect()
      const v = new r.THREE.Vector3(((x - b.left) / b.width) * 2 - 1, -((y - b.top) / b.height) * 2 + 1, 0).unproject(r.camera)
      return { x: v.x, y: v.y, z: 0 }
    }, p)
    const zoom = (await getCameraInfo(page)).zoom
    for (let i = 0; i < 3; i++) await wheelNotch(page, p.x, p.y, -100)
    expect((await getCameraInfo(page)).zoom).toBeGreaterThan(zoom * 1.2)
    const px = await projectToCanvas(page, world)
    expect(Math.abs(px.x - p.x)).toBeLessThan(1.5)
    expect(Math.abs(px.y - p.y)).toBeLessThan(1.5)
  })
})
