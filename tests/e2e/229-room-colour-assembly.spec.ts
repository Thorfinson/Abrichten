import { test, expect, type Page } from '@playwright/test'
import { bootWithSample } from './helpers'
import { roomProject } from './room-fixture'

/**
 * The room's colour and the room in the assembly workspace (decision 0289). The room's elements were drawn in cool
 * hues of their own — a socket in the very cyan of the manufacturing workspace, the walls in the slate of "not
 * checked", the zone to keep free in the amber of a warning —, and in the assembly workspace they floated as
 * unexplained boxes beside the step. Now the room has one desaturated cool colour that is no state and no workspace's
 * hue, and the assembly workspace draws of it only the walls a part put in at the shown step is fixed to by name. The
 * invented room of the room specs and its shelf "Musterregal".
 */
const ROOM = '#7fa29a'
const has = (page: Page, name: string) => page.evaluate((n) => !!window.__r3f.scene.getObjectByName(n), name)
/** The colours the room's meshes and lines are drawn in */
const roomColours = (page: Page) => page.evaluate(() => {
  const out = new Set<string>()
  window.__r3f.scene.getObjectByName('room')?.traverse((o: any) => { if (o.material?.color) out.add(`#${o.material.color.getHexString()}`) })
  return [...out]
})

test('the room is drawn in its one colour, apart from every state and the workspaces', async ({ page }) => {
  await bootWithSample(page)
  await page.evaluate((p) => window.__projectStore.getState().loadProject(p), roomProject())
  await expect.poll(() => has(page, 'room:socket')).toBe(true)
  expect(await roomColours(page)).toEqual([ROOM])
  // the token the chrome reads is the same colour
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--color-room').trim())).toBe(ROOM)
})

test('the assembly workspace draws only the walls the shown step\'s parts are fixed to by name', async ({ page }) => {
  await bootWithSample(page)
  const project = roomProject() as any
  // the side panel is screwed to the left wall, by name; the back panel's fixing names no wall
  project.assemblies[0].boards[0].wallFixings = [{ id: 'f1', kind: 'anchor', quantity: 2, wallId: 'wall-left' }]
  project.assemblies[0].boards[1].wallFixings = [{ id: 'f2', kind: 'antiTip', quantity: 1 }]
  project.assemblySteps = [{ id: 's1', title: 'Seite', boardIds: ['side'] }, { id: 's2', title: 'Rückwand', boardIds: ['back'] }]
  await page.evaluate((p) => window.__projectStore.getState().loadProject(p), project)
  await expect.poll(() => has(page, 'room:wall-back')).toBe(true)

  await page.evaluate(() => { window.__uiStore.getState().setWorkspace('assembly'); window.__uiStore.getState().setAssemblyStep(0) })
  // step 1 puts in the side panel fixed to the left wall: that wall, nothing else of the room
  await expect.poll(() => has(page, 'room:wall-left')).toBe(true)
  for (const name of ['room:wall-back', 'room:floor', 'room:socket', 'room-keep-free:socket']) expect(await has(page, name), name).toBe(false)
  // step 2: its fixing names no wall, so none is drawn
  await page.evaluate(() => window.__uiStore.getState().setAssemblyStep(1))
  await expect.poll(() => has(page, 'room:wall-left')).toBe(false)
  expect(await has(page, 'room')).toBe(false)
  // back in the design: the whole room again
  await page.evaluate(() => window.__uiStore.getState().setWorkspace('design'))
  for (const name of ['room:wall-back', 'room:wall-left', 'room:floor', 'room:socket']) await expect.poll(() => has(page, name), { message: name }).toBe(true)
})
