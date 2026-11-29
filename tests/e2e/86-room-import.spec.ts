import { test, expect, type Page } from '@playwright/test'
import { bootWithSample } from './helpers'
import { m, roomProject, SOCKET, WALLS } from './room-fixture'

/**
 * A room read from a JSON description in the window (spec 07 item 8), pasted or from a file chosen in the file
 * dialog: read as a file is read, an element that reading would change is refused and named with what would
 * change, the others are taken — replacing the room, or merged into it by id with the replaced values kept in
 * their history. Not JSON, or no room in it, is said and nothing is taken. Invented data: the "Musterregal" room.
 */

const roomOf = (page: Page) => page.evaluate(() => window.__projectStore.getState().project.room)
const dialog = (page: Page) => page.getByRole('dialog', { name: 'Raum' })

test('a pasted description: good elements are taken, the one reading would change is refused and named', async ({ page }) => {
  await bootWithSample(page)
  await page.evaluate(() => window.__uiStore.getState().setShowRoomPanel(true))
  await dialog(page).getByTestId('room-import-open').click()
  const bad = { ...SOCKET, id: 'dose', name: 'Dose ohne Stand', width: { value: 80 } }
  await page.getByTestId('room-import-text').fill(JSON.stringify({ elements: [...WALLS.slice(0, 2), bad] }))
  await page.getByTestId('room-import-check').click()
  await expect(page.getByTestId('room-import-summary')).toHaveText('2 übernehmbar, 1 abgelehnt')
  const entries = page.getByTestId('room-import-entry')
  await expect(entries).toHaveCount(3)
  await expect(entries.nth(2)).toHaveAttribute('data-state', 'refused')
  await expect(entries.nth(2).getByTestId('room-import-refusal')).toHaveText('Dose ohne Stand: Breite, Wert entfernt (80)')
  await page.getByTestId('room-import-apply').click()
  expect((await roomOf(page)).elements.map((e: any) => e.id)).toEqual(['wall-back', 'wall-left'])
  await expect(dialog(page).getByTestId('room-message')).toHaveText('Raum übernommen: 2 Elemente, 1 abgelehnt.')
  await expect(dialog(page).getByTestId('room-element')).toHaveCount(2)
})

test('a file from the file dialog is merged by id: a new measurement replaces a reading, which stays in the history', async ({ page }) => {
  await bootWithSample(page)
  await page.evaluate((p) => window.__projectStore.getState().loadProject(p), roomProject())
  await page.getByTestId('hud-room-list').click()
  await dialog(page).getByTestId('room-import-open').click()
  const measured = { ...SOCKET, position: { ...SOCKET.position, x: { ...m(404), reason: 'nachgemessen' } } }
  const pipe = { id: 'rohr', kind: 'pipe', name: 'Rohr', position: { x: m(900), y: m(100), z: m(0) }, width: m(20), height: m(400), depth: m(20) }
  const chooser = page.waitForEvent('filechooser')
  await page.getByTestId('room-import-choose').click()
  await (await chooser).setFiles({ name: 'raum.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify([measured, pipe])) })
  await expect(page.getByTestId('room-import-summary')).toHaveText('2 übernehmbar, 0 abgelehnt')
  await expect(page.getByTestId('room-import-entry').nth(0)).toHaveAttribute('data-state', 'replaces')
  await expect(page.getByTestId('room-import-entry').nth(1)).toHaveAttribute('data-state', 'added')
  await expect(page.getByTestId('room-import-mode-merge')).toBeChecked()
  await page.getByTestId('room-import-apply').click()
  const room = await roomOf(page)
  expect(room.elements.map((e: any) => e.id)).toEqual(['wall-back', 'wall-left', 'floor', 'socket', 'rohr'])
  expect(room.elements[3].position.x).toEqual({ value: 404, status: 'measured', reason: 'nachgemessen', history: [{ value: 400, status: 'photo', source: 'Foto 1' }] })
})

test('not JSON, or no room in it: said, and nothing can be taken', async ({ page }) => {
  await bootWithSample(page)
  await page.evaluate(() => window.__uiStore.getState().setShowRoomPanel(true))
  await dialog(page).getByTestId('room-import-open').click()
  await page.getByTestId('room-import-text').fill('{ "elements": [')
  await page.getByTestId('room-import-check').click()
  await expect(page.getByTestId('room-import-error')).toContainText('Kein JSON')
  await expect(page.getByTestId('room-import-apply')).toBeDisabled()
  await page.getByTestId('room-import-text').fill('{ "walls": [] }')
  await page.getByTestId('room-import-check').click()
  await expect(page.getByTestId('room-import-error')).toContainText('Kein Raum darin')
  await expect(page.getByTestId('room-import-apply')).toBeDisabled()
  expect(await roomOf(page)).toBeUndefined()
})
