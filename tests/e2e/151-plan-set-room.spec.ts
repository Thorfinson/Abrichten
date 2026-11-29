import { test, expect } from '@playwright/test'
import { bootWithSample } from './helpers'
import { roomProject, m, WALLS, SOCKET } from './room-fixture'

/**
 * The plan set shows the room and dimensions from the room corner (decision 0201): the walls and the floor beside the
 * piece, a socket as an outline over the parts, running dimensions from the corner with how each value is known, and
 * an element with an open value named instead of drawn. Invented room and shelf unit (room-fixture).
 */

test('the plan set draws the room and measures from its corner', async ({ page }) => {
  await bootWithSample(page)
  const valve = { id: 'valve', kind: 'valve', name: 'Eckventil', position: { x: m(300), y: { status: 'open' }, z: m(0) }, width: m(40), height: m(40), depth: m(60), facing: '+z' }
  await page.evaluate((p) => window.__projectStore.getState().loadProject(p as never), roomProject({ elements: [...WALLS, SOCKET, valve] }))
  await page.evaluate(() => window.__uiStore.getState().setShowPlanSetPanel(true))
  const panel = page.getByRole('dialog', { name: 'Plansatz' })
  await expect(panel).toBeVisible()
  const preview = page.frameLocator('iframe[title="Vorschau des Plansatzes"]')
  const front = preview.locator('svg[data-plan-sheet="front"]')

  // from the front: the left wall and the floor as faces, the socket behind the back panel as an outline
  await expect(front.locator('[data-room-face]')).toHaveCount(2)
  await expect(front.locator('[data-room-face="wall-left"] text')).toHaveText('Wand links')
  await expect(front.locator('[data-room-shape="socket"] text')).toHaveText('Steckdose')
  // the dimensions from the room corner: the piece begins 10 mm from the left wall; the socket's middle at 440, from a photo
  await expect(front.locator('[data-room-legend]')).toHaveText(/Maße ab Raumecke: Wand links, Boden · F aus Foto/)
  const across = front.locator('[data-chain="room"][data-axis="h"] text')
  await expect(across).toHaveText(['10', '440 F', '592'])
  // the valve's height is open: named, not drawn
  await expect(front.locator('[data-room-shape="valve"]')).toHaveCount(0)
  await expect(front.locator('[data-room-open]')).toHaveText(/Wert offen: Eckventil \(position\.y\)/)

  // from above the depth runs from the back wall
  const top = preview.locator('svg[data-plan-sheet="top"]')
  await expect(top.locator('[data-room-face="wall-back"]')).toHaveCount(1)
  await expect(top.locator('[data-room-legend]')).toHaveText(/Wand links, Wand hinten/)

  // without a room the sheets are as before
  await page.evaluate(() => window.__projectStore.getState().loadProject({ ...(window.__projectStore.getState().project), room: undefined } as never))
  await expect(preview.locator('svg[data-plan-sheet]')).toHaveCount(3)
  await expect(preview.locator('[data-room-face], [data-chain="room"], [data-room-legend]')).toHaveCount(0)
})
