import { test, expect, type Page } from '@playwright/test'
import { bootWithSample, selectBoard, unfoldDrillingList } from './helpers'
import { FRAME, bodies, loadFrame, seatOf } from './bracket-seat-fixture'

/**
 * Where a bracket sits is stated on its joint, and the app follows it (decision 0376): the joint dialog says in a
 * builder's words which inner corner the app chose and why, and lets the person choose another; the body in the 3D
 * view and the drillings of the bracket's own screws move with it. Invented frame "Mustergestell"
 * (bracket-seat-fixture.ts): a post, a rail butting on it, and a block that stands in the corner under the rail.
 */

const drillingRows = (page: Page, label: string) =>
  page.getByRole('dialog', { name: /Bohrliste|Drilling list/ }).locator(`tbody[data-part="${label}"] tr[data-source="joint"]`)

test('the joint dialog shows the corner the app chose and why, the person states another, and the body and the drillings follow', async ({ page }) => {
  await bootWithSample(page)
  await loadFrame(page)

  // under the rail stands the block: the app put the angle above the rail. One leg on the post (x 60 to 62) from the
  // rail's top at 440 up to 480, one on the rail's top
  await expect.poll(() => bodies(page)).toEqual([
    { x: 61, y: 460, state: 'none', side: '+y', color: '#9ca3af' },
    { x: 80, y: 441, state: 'none', side: '+y', color: '#9ca3af' }
  ])

  // its screws are drilled where it sits: into the rail's top face
  await page.evaluate(() => window.__uiStore.getState().setShowBoringPanel(true))
  const boring = page.getByRole('dialog', { name: /Bohrliste|Drilling list/ })
  await unfoldDrillingList(boring)
  await expect(drillingRows(page, 'Gestell 2')).toHaveCount(1)
  await expect(drillingRows(page, 'Gestell 2')).toHaveAttribute('title', /Fläche oben/)
  await page.keyboard.press('Escape')

  // the dialog says so in words, and why it is not the corner it takes first
  await selectBoard(page, 'a', 'riegel')
  await page.getByRole('button', { name: /· Gestell 1 Pfosten/ }).click()
  const dialog = page.getByRole('dialog', { name: /Verbindung bearbeiten|Edit Joint/ })
  const seats = dialog.getByTestId('joint-seats')
  await expect(seats.getByRole('combobox')).toHaveCount(1)   // the angle; its screws have no seat of their own
  const seat = seats.getByRole('combobox', { name: 'Sitz von Verbindungsmittel 1' })
  await expect(seat).toHaveValue('')
  await expect(seat.locator('option')).toHaveText([
    '1 Winkel: wählt die App: über Gestell 2 Riegel',
    '1 Winkel: unter Gestell 2 Riegel – Gestell 3 Klotz im Weg',
    '1 Winkel: über Gestell 2 Riegel'
  ])
  await expect(dialog.getByTestId('joint-seat-moved-0')).toContainText('unter Gestell 2 Riegel – Gestell 3 Klotz im Weg')

  // stated under the rail, into the block: the app follows, and marks the body in the warning's colour
  await seat.selectOption('-y')
  await expect(dialog.getByTestId('joint-seat-moved-0')).toHaveCount(0)
  await dialog.getByRole('button', { name: /^Speichern$/ }).click()
  await expect(dialog).toBeHidden()
  expect(await seatOf(page)).toBe('-y')
  await expect.poll(() => bodies(page)).toEqual([
    { x: 61, y: 380, state: 'warning', side: '-y', color: '#f59e0b' },
    { x: 80, y: 399, state: 'warning', side: '-y', color: '#f59e0b' }
  ])
  await page.evaluate(() => window.__uiStore.getState().setShowBoringPanel(true))
  await unfoldDrillingList(boring)
  await expect(drillingRows(page, 'Gestell 2')).toHaveAttribute('title', /Fläche unten/)
  await page.keyboard.press('Escape')

  // back to the app's choice: the field goes from the file's data, the body is steel again
  await selectBoard(page, 'a', 'riegel')
  await page.getByRole('button', { name: /· Gestell 1 Pfosten/ }).click()
  await expect(seat).toHaveValue('-y')
  await seat.selectOption('')
  await dialog.getByRole('button', { name: /^Speichern$/ }).click()
  await expect(dialog).toBeHidden()
  expect(await seatOf(page)).toBeUndefined()
  await expect.poll(async () => (await bodies(page)).map((b) => [b.y, b.state])).toEqual([[460, 'none'], [441, 'none']])
})

test('a new joint between two battens gets its angle as an L in an inner corner, and the file holds no seat that nobody stated', async ({ page }) => {
  await bootWithSample(page)
  // the post and the rail, no joint yet
  await page.evaluate((parts) => {
    window.__projectStore.getState().loadProject({
      id: 'p-gestell', name: 'Mustergestell', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
      assemblies: [{ id: 'a', name: 'Gestell', visible: true, boards: parts, joints: [] }]
    })
  }, FRAME.slice(0, 2))
  await expect.poll(() => bodies(page)).toEqual([])

  // rail and post selected, a joint with an angle: the dialog names the corner before the joint is made
  await page.evaluate(() => { const ui = window.__uiStore.getState(); ui.selectBoard('a', 'riegel'); ui.toggleBoardSelection('a', 'pfosten') })
  await page.evaluate(() => window.__uiStore.getState().setShowJointDialog(true))
  const dialog = page.getByRole('dialog', { name: 'Verbindung hinzufügen' })
  await dialog.getByRole('button', { name: '+ Verbindungsmittel', exact: true }).click()
  await dialog.getByRole('combobox', { name: 'Art 1' }).selectOption('angle_bracket')
  await dialog.getByRole('spinbutton', { name: 'Anzahl 1' }).fill('1')
  const seat = dialog.getByTestId('joint-seats').getByRole('combobox')
  // no block here: the corner the app takes first, where the post's face reaches furthest — under the rail
  await expect(seat.locator('option').first()).toHaveText('1 Winkel: wählt die App: unter Gestell 2 Riegel')
  await dialog.getByRole('button', { name: 'Verbindung erstellen' }).click()
  await expect(dialog).toBeHidden()

  // two legs under the rail, in steel: an L, where an earlier version drew one flat plate across the seam
  await expect.poll(() => bodies(page)).toEqual([
    { x: 61, y: 380, state: 'none', side: '-y', color: '#9ca3af' },
    { x: 80, y: 399, state: 'none', side: '-y', color: '#9ca3af' }
  ])
  expect(await page.evaluate(() => 'seat' in window.__projectStore.getState().project.assemblies[0].joints[0].fasteners[0])).toBe(false)
})
