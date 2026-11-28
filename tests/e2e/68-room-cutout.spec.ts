import { test, expect } from '@playwright/test'
import { bootWithSample } from './helpers'
import { cutoutProject } from './room-fixture'

/**
 * A cutout can name what it is for and the room element it frees (spec 07, item 7). The cutout editor takes
 * both; below them the check names the element it frees and the parts directly behind it, and reports a
 * cutout whose way to its element is blocked (a post behind the opening) or whose element no longer lies
 * behind it. The cut list prints the purpose with the cutout.
 */
test('a cutout whose purpose is blocked by a part behind it is reported; the cut list prints its purpose', async ({ page }) => {
  await bootWithSample(page)
  await page.evaluate((p) => window.__projectStore.getState().loadProject(p), cutoutProject())
  await page.evaluate(() => window.__uiStore.getState().selectBoard('regal', 'back'))
  await page.getByRole('button', { name: /^Ausschnitte|^Cut-outs/ }).first().click()
  const row = page.getByTestId('cutout-editor').getByTestId('cutout-row').first()

  // what it is for, and the element it frees
  const purpose = row.getByRole('textbox', { name: 'Zweck' })
  await purpose.fill('Steckdose')
  await purpose.press('Enter')
  await row.getByRole('combobox', { name: 'gibt frei' }).selectOption({ label: 'Steckdose · Steckdose' })
  const cut = await page.evaluate(() => window.__projectStore.getState().project.assemblies[0].boards[0].cutouts[0])
  expect([cut.purpose, cut.roomElementId]).toEqual(['Steckdose', 'socket'])

  // the post stands between the opening and the socket
  const check = row.getByTestId('cutout-purpose-check')
  await expect(check).toHaveAttribute('data-state', 'blocked')
  await expect(check).toContainText('der Weg zu Steckdose ist versperrt von Regal 2 Pfosten')
  await expect(page.getByTestId('hud-room-count')).toHaveText('1')

  // the post moved aside: the cutout frees the socket, nothing lies in between
  await page.evaluate(() => window.__projectStore.getState().updateBoard('regal', 'post', { position: { x: 800, y: 0, z: 12 } }))
  await expect(check).toHaveAttribute('data-state', 'clear')
  await expect(check).toContainText('gibt Steckdose frei')

  // the socket moved along the wall (a new measurement): the cutout no longer frees it
  await page.evaluate(() => {
    const s = window.__projectStore.getState()
    const socket = s.project.room.elements.find((e: any) => e.id === 'socket')
    s.setRoomElement({ ...socket, position: { ...socket.position, x: { value: 1400, status: 'measured' } } })
  })
  await expect(check).toHaveAttribute('data-state', 'lost')
  await expect(check).toContainText('Steckdose liegt nicht mehr dahinter')

  // printed, not only checked: the cut list writes it with the cutout
  await page.evaluate(() => window.__uiStore.getState().setShowCuttingList(true))
  await expect(page.getByRole('dialog')).toContainText('für Steckdose')
})
