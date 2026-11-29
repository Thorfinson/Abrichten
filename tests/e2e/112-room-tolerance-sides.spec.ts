import { test, expect, type Page } from '@playwright/test'
import { bootWithSample } from './helpers'

/**
 * A room tolerance per side (decision 0133): a junction box known to ±10 mm along the wall but exact in how far it
 * stands out; a back panel 3 mm in front of it is "within the tolerance" until the box's front gets its own ±1 mm in
 * the room form. A further keep-free zone (a strip for the cable) is named in the room list. Invented room of a shelf
 * unit "Regal".
 */

async function loadRoom(page: Page): Promise<void> {
  await page.evaluate(() => {
    const at = (value: number) => ({ value, status: 'measured' })
    window.__projectStore.getState().loadProject({
      id: 'p-room', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
      assemblies: [{ id: 'a', name: 'Regal', visible: true, joints: [], boards: [
        { id: 'rueck', name: 'Rückwand', width: 300, height: 300, depth: 18, position: { x: 900, y: 400, z: 43 }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', color: '#d2b48c' }] }],
      room: { elements: [{ id: 'dose', kind: 'box', name: 'Abzweigdose', facing: '+z', tolerance: 10,
        position: { x: at(1000), y: at(500), z: at(0) }, width: at(100), height: at(100), depth: at(40),
        keepFreeZones: [{ name: 'Kabel', depth: at(2), sides: { '-y': at(400) } }] }] }
    })
  })
}

test('the box front gets its own tolerance: the panel 3 mm in front is clear; the cable zone is listed', async ({ page }) => {
  await bootWithSample(page)
  await loadRoom(page)

  await page.evaluate(() => window.__uiStore.getState().setShowRoomPanel(true))
  const dialog = page.getByRole('dialog', { name: 'Raum' })
  // the box and the cable strip in front of it, each within ±10 of the panel
  await expect(dialog.getByTestId('room-finding').and(page.locator('[data-state="tolerance"]'))).toHaveCount(2)
  await expect(dialog).toContainText('weitere Freiräume: Kabel')

  await dialog.getByTestId('room-element-edit').click()
  await page.getByTestId('room-edit-tolerance-+z').fill('1')
  await page.getByTestId('room-edit-save').click()

  const el = await page.evaluate(() => window.__projectStore.getState().project.room.elements[0])
  expect(el.toleranceSides).toEqual({ '+z': 1 })
  expect(el.tolerance).toBe(10)
  expect(el.keepFreeZones[0].name).toBe('Kabel')
  await expect(dialog.getByTestId('room-finding')).toHaveCount(0)
  await expect(dialog.getByTestId('room-tolerance-sides')).toContainText('+z ± 1')
})
