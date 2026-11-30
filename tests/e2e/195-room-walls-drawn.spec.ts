import { test, expect, type Page } from '@playwright/test'
import { bootWithSample, setView, fitView } from './helpers'
import { m, roomProject } from './room-fixture'

/**
 * The walls and the floor a piece is put against (spec 07, decision 0255): a wall whose finished surface is known
 * is drawn although its length, height or thickness is open — past the model, lighter, labelled with what is open —
 * and so is the floor; an element whose position is known is drawn flat where its size is open; in 3D a wall seen
 * from behind fades. A new room starts from a corner in the room list (decision 0257). Invented room and parts.
 */
const OPEN = { status: 'open' }
// a back wall known only by its surface (z = 0) and foot (y = 0) — no length, height or thickness; a left wall
// likewise at x = 0; the floor by its height; a valve on the back wall whose protrusion is open
const OPEN_WALLS = [
  { id: 'wall-back', kind: 'wall', name: 'Wand hinten', facing: '+z', position: { x: m(0, 'assumed'), y: m(0), z: { ...m(0, 'assumed'), at: 'max' } }, width: OPEN, height: OPEN, depth: OPEN },
  { id: 'wall-left', kind: 'wall', name: 'Wand links', facing: '+x', position: { x: { ...m(0, 'assumed'), at: 'max' }, y: m(0), z: m(0, 'assumed') }, width: OPEN, height: OPEN, depth: OPEN },
  { id: 'floor', kind: 'floor', name: 'Boden', position: { x: m(0), y: { ...m(0), at: 'max' }, z: m(0) }, width: OPEN, height: OPEN, depth: OPEN },
  { id: 'valve', kind: 'valve', name: 'Eckventil', facing: '+z', position: { x: m(450), y: m(500), z: m(0) }, width: m(50), height: m(50), depth: OPEN }
]

/** The room's drawn objects in the scene: name, shape, whether faded (seen from behind), and the box drawn */
const drawn = (page: Page) => page.evaluate(() => {
  const out: Record<string, { shape: string; behind: boolean; box: { min: number[]; max: number[] } }> = {}
  const r = window.__r3f as any
  r.scene.getObjectByName('room')?.traverse((o: any) => {
    if (!/^room(-marker)?:/.test(o.name)) return
    const b = new r.THREE.Box3().setFromObject(o)
    out[o.name] = { shape: o.userData.shape, behind: o.userData.behind, box: { min: b.min.toArray(), max: b.max.toArray() } }
  })
  return out
})

test('walls and a floor whose lengths are open are drawn past the model, labelled, and fade when seen from behind', async ({ page }) => {
  await bootWithSample(page)
  await page.evaluate((p) => window.__projectStore.getState().loadProject(p), roomProject({ elements: OPEN_WALLS }))
  await setView(page, '3d')
  await fitView(page)

  await expect.poll(async () => Object.keys(await drawn(page)).sort()).toEqual(['room-marker:valve', 'room:floor', 'room:wall-back', 'room:wall-left'])
  const d = await drawn(page)
  for (const name of ['room:wall-back', 'room:wall-left', 'room:floor']) expect(d[name].shape, name).toBe('surface')
  // the back wall: its surface at z = 0, from the corner past the shelf (x to 592) and above it (700)
  const back = d['room:wall-back'].box
  expect(back.max[2]).toBeCloseTo(0, 0)
  expect(back.min[0]).toBeCloseTo(0, 0)
  expect(back.max[0]).toBeGreaterThan(592 + 400)
  expect(back.max[1]).toBeGreaterThan(700 + 400)
  // the floor lies under the shelf's footprint
  const floor = d['room:floor'].box
  expect(floor.max[1]).toBeCloseTo(0, 0)
  expect(floor.max[2]).toBeGreaterThan(300 + 400)

  // the labels say what is open, in the room's words: short on the model, the sentence on hover (decision 0295)
  const label = page.getByTestId('room-open-label').and(page.locator('[data-element="wall-back"]'))
  await expect(label).toHaveAttribute('data-sentence', /^Wand hinten – offen: Breite, Höhe, Tiefe/)
  await expect(page.getByTestId('room-open-label').and(page.locator('[data-element="valve"]'))).toHaveAttribute('data-sentence', /offen: Tiefe/)
  await expect(label).toBeVisible()
  await label.hover()
  await expect(label).toContainText('Wand hinten – offen: Breite, Höhe, Tiefe')
  await page.mouse.move(5, 5)

  // the camera behind the back wall: it fades, the left wall and the floor do not
  await page.evaluate(() => {
    const r = window.__r3f as any
    r.camera.position.set(400, 900, -2500)
    r.controls.target.set(300, 350, 150)
    r.controls.update()
  })
  await expect.poll(async () => (await drawn(page))['room:wall-back'].behind).toBe(true)
  const now = await drawn(page)
  expect(now['room:wall-left'].behind).toBe(false)
  expect(now['room:floor'].behind).toBe(false)
  await expect(label).toBeHidden()

  // the drawing is not a part: the cut list holds the parts only, and nothing of the room takes a click
  expect(await page.evaluate(() => {
    const r = window.__r3f as any
    let hits = 0
    r.scene.getObjectByName('room').traverse((o: any) => {
      if (!o.isMesh) return
      const found: any[] = []
      o.raycast(new r.THREE.Raycaster(new r.THREE.Vector3(300, 300, 3000), new r.THREE.Vector3(0, 0, -1)), found)
      hits += found.length
    })
    return hits
  })).toBe(0)
})

test('the room list says which elements are drawn past the model and which flat', async ({ page }) => {
  await bootWithSample(page)
  await page.evaluate((p) => window.__projectStore.getState().loadProject(p), roomProject({ elements: OPEN_WALLS }))
  await page.getByTestId('hud-room-list').click()
  const dialog = page.getByRole('dialog', { name: 'Raum' })
  const note = (id: string) => dialog.getByTestId('room-element').and(page.locator(`[data-id="${id}"]`)).getByTestId('room-drawn-open')
  await expect(note('wall-back')).toContainText('bis über das Modell gezeichnet – offen: Breite, Höhe, Tiefe')
  await expect(note('valve')).toContainText('flach gezeichnet, wo bekannt – offen: Tiefe')
  await expect(dialog.getByTestId('room-not-drawn')).toHaveCount(0)
  // a room that has walls offers no corner start
  await expect(dialog.getByTestId('room-corner-start')).toHaveCount(0)
})

test('a new room starts from a corner: back wall, left wall and floor, drawn in every view', async ({ page }) => {
  await bootWithSample(page)
  await page.evaluate(() => window.__uiStore.getState().setShowRoomPanel(true))
  const dialog = page.getByRole('dialog', { name: 'Raum' })
  await expect(dialog.getByTestId('room-empty')).toBeVisible()
  await dialog.getByTestId('room-corner-start').click()
  await expect(dialog.getByTestId('room-message')).toContainText('Wand hinten, Wand links und Boden in der Raumecke angelegt')
  await expect(dialog.getByTestId('room-element')).toHaveCount(3)
  // the corner's values: assumed at 0, with their source; every size open, never 0
  const back = dialog.getByTestId('room-element').filter({ hasText: 'Wand hinten' })
  // folded, a card shows its open values; opened, the assumed ones too (decision 0282)
  await expect(back.getByTestId('room-value').and(page.locator('[data-field="width"]'))).toHaveAttribute('data-status', 'open')
  await back.getByTestId('room-element-toggle').click()
  await expect(back.getByTestId('room-value').and(page.locator('[data-field="position.z"]'))).toContainText('0 mm, vorn')
  await expect(back.getByTestId('room-value').and(page.locator('[data-field="position.z"]'))).toContainText('angenommen')
  await expect(back.getByTestId('room-value').and(page.locator('[data-field="width"]'))).toHaveAttribute('data-status', 'open')
  // one undo step
  const project = () => page.evaluate(() => window.__projectStore.getState().project.room?.elements.length ?? 0)
  expect(await project()).toBe(3)
  await page.keyboard.press('Escape')

  for (const view of ['front', 'side', 'top', '3d'] as const) {
    await setView(page, view)
    await expect.poll(async () => Object.keys(await drawn(page)).sort(), { message: view }).toEqual(['room:floor', 'room:wall-back', 'room:wall-left'])
  }
  await page.evaluate(() => (window.__projectStore.temporal as any).getState().undo())
  expect(await project()).toBe(0)
})
