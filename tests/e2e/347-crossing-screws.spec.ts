import { test, expect, type Page } from '@playwright/test'
import { bootWithSample, selectBoard, unfoldDrillingList } from './helpers'

/**
 * Screws of two joints that meet in the wood (decision 0468): the drilling list says it under the part they share, as
 * critical, with the other joint's parts; the place across the joint, stated in the joint dialog, takes one row out of
 * the other's way, and the hole into an edge says its new measure (decision 0469). Invented corner "Musterrahmen": a
 * post 40 × 60, a beam on top of it, screwed down into its end, and a cross beam the beam is screwed to through its side.
 */

const board = (id: string, name: string, partNo: number, at: number[], size: number[]) => ({
  id, name, partNo, width: size[0], height: size[1], depth: size[2], position: { x: at[0], y: at[1], z: at[2] },
  rotation: { x: 0, y: 0, z: 0 }, materialId: 'fichte-tanne', color: '#d9b98a'
})
const joint = (id: string, a: string, b: string, positions: number[]) => ({
  id, type: 'screw', boardA: a, boardB: b, position: { x: 0, y: 700, z: 0 }, fastenFrom: 'a',
  fasteners: [{ id: `${id}-f`, type: 'wood_screw', diameter: 5, length: 100, quantity: positions.length, headType: 'countersunk', material: 'steel', positions, positionsFrom: 'min' }]
})
const load = (page: Page) => page.evaluate((assembly) => {
  const s = window.__projectStore.getState()
  s.loadProject({ ...s.project, assemblies: [assembly], assemblySteps: undefined, keyDimensions: undefined })
}, {
  id: 'a', name: 'Musterrahmen', visible: true,
  boards: [board('post', 'Pfosten', 1, [0, 0, 0], [40, 700, 60]), board('beam', 'Balken', 2, [0, 700, 0], [600, 40, 60]), board('cross', 'Querbalken', 3, [0, 700, 60], [40, 40, 500])],
  joints: [joint('down', 'beam', 'post', [15, 45]), joint('back', 'beam', 'cross', [20])]
} as never)

test('two rows of screws that meet are said, and a place across the joint takes one out of the other\'s way', async ({ page }) => {
  await bootWithSample(page)
  await load(page)
  const openList = async () => {
    await page.evaluate(() => window.__uiStore.getState().setShowBoringPanel(true))
    const list = page.getByRole('dialog', { name: /Bohrliste|Drilling list/ })
    await unfoldDrillingList(list)
    return list
  }
  let list = await openList()
  const beam = list.locator('[data-testid="drilling-part-block"][data-part="Musterrahmen 2"]')
  await expect(beam).toContainText('trifft im Holz auf ein anderes Verbindungsmittel (2 ×): Holzschraube der Verbindung')
  await expect(list.locator('tbody[data-part="Musterrahmen 1"] tr[data-source="joint"]').first()).toHaveAttribute('title', /Kante E\d (oben|unten), mittig \(20 von (links|rechts)\)/)
  await page.keyboard.press('Escape')

  // the joint of beam and post: its screws moved from the middle (20) to 8 from the left
  await selectBoard(page, 'a', 'post')
  await page.getByRole('button', { name: /· Musterrahmen 2 Balken/ }).click()
  const dialog = page.getByRole('dialog', { name: /Verbindung bearbeiten|Edit Joint/ })
  const across = dialog.getByTestId('joint-across')
  await expect(across).toContainText('Berührung 40 mm breit, von links nach rechts')
  const field = across.getByRole('textbox', { name: 'Lage quer 1' })
  await expect(field).toHaveValue('')
  await expect(field).toHaveAttribute('placeholder', 'mittig')
  await field.fill('8; 9; 10')
  await expect(across.getByRole('alert')).toHaveText(/3 Angaben für 2 Stück/)
  await field.fill('8')
  await expect(across.getByRole('alert')).toHaveCount(0)
  await dialog.getByRole('button', { name: /^Speichern$/ }).click()
  await expect(dialog).toBeHidden()
  expect(await page.evaluate(() => window.__projectStore.getState().project.assemblies[0].joints[0].fasteners[0].positionsAcross)).toEqual([8])

  list = await openList()
  await expect(beam).toHaveCount(1)
  await expect(beam).not.toContainText('trifft im Holz')
  await expect(list.locator('tbody[data-part="Musterrahmen 1"] tr[data-source="joint"]').first()).toHaveAttribute('title', /Kante E\d (oben|unten), 8 von links/)
})
