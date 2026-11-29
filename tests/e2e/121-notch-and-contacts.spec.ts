import { test, expect, type Page } from '@playwright/test'
import { bootWithSample, selectBoard } from './helpers'

/**
 * Notch around a part and joints from contacts, in the window (decision 0151): an invented shelf "Musterregal" with a
 * post through its shelf — the notch from the context menu of the two selected parts, open to the back with 2 mm of
 * air; the joints from the command palette: the touching pairs proposed,
 * only the ticked ones added, one undo step.
 */

async function loadShelf(page: Page): Promise<void> {
  await page.evaluate(() => {
    const p = (id: string, name: string, x: number, y: number, z: number, width: number, height: number, depth: number) =>
      ({ id, name, width, height, depth, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', color: '#d2b48c' })
    window.__projectStore.getState().loadProject({
      id: 'p-notch', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
      assemblies: [{ id: 'a', name: 'Regal', visible: true, boards: [
        p('links', 'Seite links', 0, 0, 0, 18, 720, 300), p('rechts', 'Seite rechts', 582, 0, 0, 18, 720, 300),
        p('fach', 'Fachboden', 18, 300, 0, 564, 18, 300), p('pfosten', 'Pfosten', 100, 0, 60, 40, 720, 40)
      ], joints: [] }]
    })
  })
}

test('notch the shelf around the post from the context menu: open to the back, 2 mm air', async ({ page }) => {
  await bootWithSample(page)
  await loadShelf(page)
  await page.evaluate(() => window.__uiStore.setState({ selectedAssemblyId: 'a', selectedBoardIds: ['fach', 'pfosten'] }))
  await page.evaluate(() => window.__uiStore.getState().setContextMenu({ x: 400, y: 300, assemblyId: 'a', boardId: 'fach' }))
  await page.getByTestId('context-notch').click()
  const dialog = page.getByRole('dialog', { name: 'Um ein Teil ausklinken' })
  await expect(dialog.getByTestId('notch-preview')).toContainText('offen zu E1 hinten')
  await expect(dialog.getByTestId('notch-preview')).toContainText('44 × 102 mm')
  await dialog.getByTestId('notch-apply').click()
  await expect(dialog).toHaveCount(0)
  const cutouts = await page.evaluate(() => window.__projectStore.getState().project.assemblies[0].boards[2].cutouts)
  expect(cutouts).toHaveLength(1)
  expect(cutouts[0]).toMatchObject({ x: 80, z: 0, width: 44, depth: 102 })
})

test('joints from contacts: proposed, only the ticked ones added, one undo step', async ({ page }) => {
  await bootWithSample(page)
  await loadShelf(page)
  await page.keyboard.press('Control+k')
  await page.getByRole('combobox', { name: 'Befehlspalette' }).fill('Verbindungen aus Kontakten')
  await page.locator('#command-contacts').click()
  const dialog = page.getByRole('dialog', { name: 'Verbindungen aus Kontakten' })
  // the shelf touches both sides; the post passes through the shelf (an overlap) and touches nothing
  await expect(dialog.getByTestId('contacts-row')).toHaveCount(2)
  await dialog.getByTestId('contacts-row').nth(1).uncheck()
  await expect(dialog.getByTestId('contacts-apply')).toHaveText('1 Verbindung hinzufügen')
  await dialog.getByTestId('contacts-apply').click()
  await expect(dialog).toHaveCount(0)
  const joints = await page.evaluate(() => window.__projectStore.getState().project.assemblies[0].joints)
  expect(joints).toHaveLength(1)
  expect(joints[0]).toMatchObject({ type: 'screw', boardA: 'links', boardB: 'fach' })
  expect(joints[0].fasteners[0]).toMatchObject({ type: 'wood_screw', quantity: 2 })
  await selectBoard(page, 'a', 'fach')
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  await page.keyboard.press('Control+z')
  expect(await page.evaluate(() => window.__projectStore.getState().project.assemblies[0].joints.length)).toBe(0)
})
