import { test, expect, type Page } from '@playwright/test'
import { bootWithSample } from './helpers'
import { roomProject, SOCKET, WALLS } from './room-fixture'

/**
 * The room as reference geometry (spec 07): its walls, floor and socket are drawn in the views, apart from the
 * parts, with their own switch (the "Raum" light in the HUD); they are checked whether shown or not, and they
 * never count — the cut list holds the parts only. A part entering the zone in front of the socket is named with
 * both names; with a room value left open, the check says unknown, never all clear.
 */
const inScene = (page: Page, name: string) => page.evaluate((n) => !!window.__r3f.scene.getObjectByName(n), name)

test.describe('The room in the views', () => {
  test('shown apart from the parts, with its own switch; checked, never counted', async ({ page }) => {
    await bootWithSample(page)
    await page.evaluate((p) => window.__projectStore.getState().loadProject(p), roomProject())

    // the room in the scene: walls, floor, the socket and the zone in front of it; not a part
    for (const name of ['room:wall-back', 'room:wall-left', 'room:floor', 'room:socket', 'room-keep-free:socket']) {
      await expect.poll(() => inScene(page, name), { message: name }).toBe(true)
    }
    // the socket's x is from a photo, its depth estimated: drawn dashed; the walls are measured: solid
    expect(await page.evaluate(() => window.__r3f.scene.getObjectByName('room:socket')!.userData.dashed)).toBe(true)
    expect(await page.evaluate(() => window.__r3f.scene.getObjectByName('room:wall-back')!.userData.dashed)).toBe(false)

    // the back panel stands in the zone in front of the socket: the light is red, and names both
    const light = page.getByTestId('hud-room')
    await expect(light).toHaveAttribute('data-warn', 'true')
    await expect(page.getByTestId('hud-room-count')).toHaveText('1')
    await expect(light).toHaveAttribute('title', /Regal 2 Rückwand ragt 8 mm in den Freiraum vor Steckdose/)
    await expect(page.getByTestId('room-finding-label')).toHaveText('Regal 2 × Freiraum davor Steckdose: 8 mm')

    // its own switch: off, the room leaves the views; the check still runs
    await light.click()
    await expect(light).toHaveAttribute('aria-checked', 'false')
    await expect.poll(() => inScene(page, 'room:socket')).toBe(false)
    await expect(page.getByTestId('room-finding-label')).toHaveCount(0)
    await expect(light).toHaveAttribute('data-warn', 'true')
    await light.click()
    await expect.poll(() => inScene(page, 'room:socket')).toBe(true)

    // never counted: the cut list holds the two parts and nothing of the room
    await page.evaluate(() => window.__uiStore.getState().setShowCuttingList(true))
    const list = page.getByRole('dialog')
    await expect(list).toContainText('Rückwand')
    await expect(list).toContainText('Seite links')
    for (const word of ['Steckdose', 'Wand hinten', 'Wand links']) await expect(list).not.toContainText(word)
    await page.keyboard.press('Escape')
  })

  test('a room value left open: the check says unknown, not all clear', async ({ page }) => {
    await bootWithSample(page)
    // how far the socket stands out is not known yet
    await page.evaluate((p) => window.__projectStore.getState().loadProject(p), roomProject({ elements: [...WALLS, { ...SOCKET, depth: { status: 'open' } }] }))
    const light = page.getByTestId('hud-room')
    await expect(light).toHaveAttribute('data-unknown', '2')
    await expect(page.getByTestId('hud-room-unknown')).toHaveText('2 offen')
    await expect(light).not.toHaveAttribute('data-warn', 'true')
    await expect(light).toHaveAttribute('title', /Regal 2 Rückwand gegen Steckdose: unbekannt – offen: Tiefe/)
    // its box is not known, so it is not drawn at a stand-in size
    expect(await inScene(page, 'room:socket')).toBe(false)

    // the value measured (a script writes it, spec 01): the answer is known
    await page.evaluate((s) => window.__projectStore.getState().setRoomElement(s), { ...SOCKET, depth: { value: 12, status: 'measured' } })
    await expect(light).toHaveAttribute('data-warn', 'true')
    await expect(page.getByTestId('hud-room-unknown')).toHaveCount(0)
  })

  test('a project without a room shows no room light', async ({ page }) => {
    await bootWithSample(page)
    await expect(page.getByTestId('hud-room')).toHaveCount(0)
    expect(await page.evaluate(() => window.__projectStore.getState().project.room)).toBeUndefined()
  })
})
