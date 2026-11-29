import { test, expect, type Page } from '@playwright/test'
import { bootWithSample, selectBoard } from './helpers'

/*
 * A wall fixing (decision 0091), entered in the joint dialog with "the wall" as Board B: it is stored on the part, the
 * statics then holds the wall cabinet at the wall and compares what the fixing carries with its capacity, and the
 * summary shows the stability block (decision 0092). Invented "Musterregal".
 */

const loadWallCabinet = async (page: Page): Promise<void> => {
  await page.evaluate(() => {
    const board = (id: string, w: number, h: number, d: number, x: number, y: number, extra = {}) => ({ id, name: id, width: w, height: h, depth: d,
      position: { x, y, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex-birke', color: '#eeddcc', ...extra })
    const screws = [{ id: 's', type: 'wood_screw', diameter: 4, length: 40, quantity: 4, headType: 'countersunk', material: 'steel' }]
    const joint = (a: string, b: string) => ({ id: `${a}-${b}`, type: 'screw', boardA: a, boardB: b, position: { x: 0, y: 0, z: 0 }, fasteners: screws })
    window.__projectStore.getState().loadProject({
      id: 'wall', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '', updatedAt: '',
      assemblies: [{ id: 'h', name: 'Hängeschrank', visible: true, boards: [
        board('links', 18, 720, 320, 0, 1400, { grainDirection: 'height' }),
        board('rechts', 18, 720, 320, 582, 1400, { grainDirection: 'height' }),
        board('boden', 564, 18, 320, 18, 1400, { grainDirection: 'width' })
      ], joints: [joint('boden', 'links'), joint('boden', 'rechts')] }]
    })
  })
}

test('the joint dialog enters a wall fixing on the part; the wall cabinet is then held at the wall', async ({ page }) => {
  await bootWithSample(page)
  await loadWallCabinet(page)
  const status = (id: string) => page.evaluate((x) => window.__staticSimulation?.()?.results.get(x)?.status, id)
  await page.evaluate(() => window.__uiStore.getState().setShowStaticSummary(true))
  await expect.poll(() => status('links')).toBe('unsupported')
  await page.evaluate(() => window.__uiStore.getState().setShowStaticSummary(false))

  await selectBoard(page, 'h', 'links')
  await page.evaluate(() => window.__uiStore.getState().setShowJointDialog(true))
  const dialog = page.getByRole('dialog', { name: /Verbindung hinzufügen|Add Joint/ })
  await dialog.getByRole('combobox', { name: /Bauteil B|Board B/ }).selectOption('__wall')
  const fixings = dialog.getByTestId('wall-fixings')
  await expect(fixings).toContainText(/Noch keine Wandbefestigung|No wall fixing yet/)
  await fixings.getByTestId('wall-fixing-add').click()
  await fixings.getByTestId('wall-fixing-capacity').fill('40')
  await expect(fixings).toContainText(/Trägt das Gewicht des Teils|Carries the part's weight/)
  await dialog.getByRole('button', { name: /Wandbefestigungen speichern|Save wall fixings/ }).click()
  await expect(dialog).toBeHidden()

  const saved = await page.evaluate(() => window.__projectStore.getState().project.assemblies[0].boards.find((b: any) => b.id === 'links').wallFixings)
  expect(saved).toEqual([expect.objectContaining({ kind: 'hanger', quantity: 2, capacityKg: 40 })])
  // no joint was made: the wall is no part
  expect(await page.evaluate(() => window.__projectStore.getState().project.assemblies[0].joints.length)).toBe(2)

  await page.evaluate(() => window.__uiStore.getState().setShowStaticSummary(true))
  await expect.poll(() => status('links')).not.toBe('unsupported')
  await expect(page.getByTestId('static-wall-load').first()).toContainText(/Wandbefestigung: 2 Stück tragen .* kg, zusammen halten sie 80 kg|wall fixing: 2 piece\(s\) carry .* kg, together they hold 80 kg/)
  // hung on the wall alone: no free-standing piece
  await expect(page.getByTestId('static-stability')).toContainText(/hängt allein an der Wand|hangs on the wall alone/)
})
