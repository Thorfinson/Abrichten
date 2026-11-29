import { test, expect } from '@playwright/test'
import { bootWithSample } from './helpers'
import { roomProject, SOCKET, WALLS } from './room-fixture'

/**
 * The room list (spec 07): the room as it was measured — every value with how it is known and where it comes
 * from, an open value as "offen", never as 0 — and what the check finds against it, with both names. It says
 * that the room counts nowhere. Opened from the room light in the HUD; Esc closes it.
 */
test('the room list shows every value with its status, an open one as open', async ({ page }) => {
  await bootWithSample(page)
  await page.evaluate((p) => window.__projectStore.getState().loadProject(p), roomProject({ elements: [...WALLS, { ...SOCKET, height: { status: 'open' } }] }))
  await page.getByTestId('hud-room-list').click()
  const dialog = page.getByRole('dialog', { name: 'Raum' })
  await expect(dialog).toBeVisible()
  await expect(dialog.getByTestId('room-never-counts')).toContainText('in keiner Liste, Summe')

  const socket = dialog.getByTestId('room-element').and(page.locator('[data-id="socket"]'))
  await expect(socket).toContainText('Steckdose')
  const value = (field: string) => socket.getByTestId('room-value').and(page.locator(`[data-field="${field}"]`))
  // folded, the card shows its open value only (decision 0282); a click on its name shows the rest
  await expect(value('height')).toHaveAttribute('data-status', 'open')
  await expect(value('position.x')).toHaveCount(0)
  await socket.getByTestId('room-element-toggle').click()
  await expect(value('position.x')).toContainText('400 mm (aus Foto)')
  await expect(value('position.x')).toContainText('Quelle: Foto 1')
  await expect(value('depth')).toContainText('12 mm (geschätzt)')
  await expect(value('height')).toHaveAttribute('data-status', 'open')
  await expect(value('height')).toContainText('offen')
  await expect(value('height')).not.toContainText('0 mm')
  // its position is known, so it is drawn flat where its height is open (decision 0255; it was "not drawn" before)
  await expect(socket.getByTestId('room-drawn-open')).toContainText('flach gezeichnet, wo bekannt – offen: Höhe')

  // what the check finds: unknown while the height is open, with both names
  await expect(dialog.getByTestId('room-finding').first()).toContainText('Regal 2 Rückwand')
  await expect(dialog.getByTestId('room-finding').first()).toContainText('Steckdose')
  await expect(dialog.getByTestId('room-finding').first()).toHaveAttribute('data-state', 'unknown')

  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
})

test('a new measurement supersedes the photo reading, which stays in the list with its source', async ({ page }) => {
  await bootWithSample(page)
  await page.evaluate((p) => window.__projectStore.getState().loadProject(p), roomProject())
  // a script writes the measured value (spec 01); the store keeps the one it replaces
  await page.evaluate((s) => window.__projectStore.getState().setRoomElement({
    ...s, position: { ...s.position, x: { value: 404, status: 'measured', source: 'Aufmaß', reason: 'nachgemessen' } }
  }), SOCKET)
  await page.getByTestId('hud-room-list').click()
  const dialog = page.getByRole('dialog', { name: 'Raum' })
  const socket = dialog.getByTestId('room-element').and(page.locator('[data-id="socket"]'))
  await socket.getByTestId('room-element-toggle').click()
  const x = socket.getByTestId('room-value').and(page.locator('[data-field="position.x"]'))
  await expect(x).toContainText('404 mm (gemessen)')
  await expect(x).toContainText('Grund: nachgemessen')
  // what it replaced waits behind its own fold (decision 0282)
  await expect(x.getByTestId('room-value-before')).toHaveCount(0)
  await x.getByTestId('room-value-history').click()
  await expect(x.getByTestId('room-value-before')).toHaveText('vorher: 400 mm (aus Foto) · Quelle: Foto 1')
})
