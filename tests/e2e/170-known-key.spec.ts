import { test, expect } from '@playwright/test'
import { bootWithSample } from './helpers'
import { roomProject, SOCKET, WALLS } from './room-fixture'

/**
 * How a value is known has one key (decision 0218): in the room list a measured value has the text's own colour, an
 * estimated one or one read from a photo the colour of "with care", an open one the colour of "not known" — the same
 * colour as the finding that answers "unknown" because of it — and the key under the values says so.
 */
test('the room list colours each value by how it is known, with one key, and an unknown finding like an open value', async ({ page }) => {
  await bootWithSample(page)
  await page.evaluate((p) => window.__projectStore.getState().loadProject(p), roomProject({ elements: [...WALLS, { ...SOCKET, height: { status: 'open' } }] }))
  await page.getByTestId('hud-room-list').click()
  const dialog = page.getByRole('dialog', { name: 'Raum' })
  const socket = dialog.getByTestId('room-element').and(page.locator('[data-id="socket"]'))
  const known = (field: string) => socket.getByTestId('room-value').and(page.locator(`[data-field="${field}"]`)).locator('[data-known]')
  // the cards show their known values once opened (decision 0282)
  await socket.getByTestId('room-element-toggle').click()
  await dialog.getByTestId('room-element').and(page.locator('[data-id="wall-back"]')).getByTestId('room-element-toggle').click()
  await expect(known('position.x')).toHaveAttribute('data-known', 'estimated')   // read from a photo
  await expect(known('depth')).toHaveAttribute('data-known', 'estimated')
  await expect(known('height')).toHaveAttribute('data-known', 'open')
  const colour = (l: ReturnType<typeof known>) => l.evaluate((el) => getComputedStyle(el).color)
  const key = dialog.getByTestId('known-key')
  await expect(key).toBeVisible()
  // each value has the colour its kind has in the key
  expect(await colour(known('position.x'))).toBe(await colour(key.locator('[data-known="estimated"]')))
  expect(await colour(known('height'))).toBe(await colour(key.locator('[data-known="open"]')))
  expect(await colour(known('height'))).not.toBe(await colour(known('position.x')))
  // a measured value has no colour of its own: the text's
  const measured = dialog.getByTestId('room-value').locator('[data-known="known"]').first()
  expect(await colour(measured)).not.toBe(await colour(known('height')))
  expect(await colour(measured)).not.toBe(await colour(known('position.x')))
  // the finding that is unknown because the height is open has the colour of the open value, not of a warning
  const finding = dialog.getByTestId('room-finding').and(page.locator('[data-state="unknown"]')).first()
  expect(await colour(finding)).toBe(await colour(known('height')))
})
