import { test, expect } from '@playwright/test'
import { bootWithSample, selectBoard } from './helpers'

/*
 * The pulled-out check in the drawer calculator (spec 04): the selected drawer moves along its travel and the
 * panel names what it hits. Closed, nothing collides (the collision light stays off); pulled out by the runner's
 * nominal length, the front meets a post standing in front of the cabinet. Invented "Musterregal".
 */
test('a drawer that hits a post only when pulled out is reported in the calculator', async ({ page }) => {
  await bootWithSample(page)
  await page.evaluate(() => {
    const board = (id: string, w: number, h: number, d: number, x: number, y: number, z: number, extra = {}) => ({
      id, name: id, width: w, height: h, depth: d, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex-birke', color: '#eeddcc', ...extra
    })
    window.__projectStore.getState().loadProject({
      id: 'travel', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '', updatedAt: '',
      customHardware: [{ id: 'ms', name: 'Musterschiene', nameEn: 'Sample runner', category: 'slides', unitPrice: 20, nominalLengthMm: 450 }],
      assemblies: [
        { id: 'carcass', name: 'Musterregal', visible: true, joints: [], boards: [
          board('Seite links', 18, 720, 560, 0, 0, 0), board('Seite rechts', 18, 720, 560, 582, 0, 0), board('Boden', 564, 18, 560, 18, 0, 0)] },
        { id: 'drawer', name: 'Schubkasten', visible: true, joints: [], boards: [
          board('Kasten links', 16, 120, 500, 30, 50, 40, { role: 'drawer' }), board('Kasten rechts', 16, 120, 500, 554, 50, 40, { role: 'drawer' }),
          board('Kastenboden', 508, 16, 468, 46, 50, 56, { role: 'drawer', hardware: [{ hardwareId: 'ms', quantity: 1 }] }),
          board('Front', 560, 130, 19, 20, 45, 540, { role: 'visible' })] },
        { id: 'room', name: 'Pfosten', visible: true, joints: [], boards: [board('Pfosten', 40, 700, 40, 200, 0, 700)] }
      ]
    })
  })
  await selectBoard(page, 'drawer', 'Kastenboden')
  await page.evaluate(() => window.__uiStore.getState().setShowDrawerCalcPanel(true))
  const panel = page.getByTestId('drawer-travel')
  await expect(panel.getByTestId('drawer-travel-parts')).toContainText('4 Teile')
  await expect(panel).toContainText('Musterschiene, Nennlänge 450 mm')
  await expect(panel.getByLabel('Auszugsweg')).toHaveAttribute('placeholder', '450')
  await panel.getByRole('button', { name: 'Prüfen' }).click()
  await expect(panel.getByTestId('drawer-travel-use')).toContainText(/Front trifft .*Pfosten nach \d+(,\d)? mm Auszug/)
  await expect(panel.getByTestId('drawer-travel-put')).toContainText('Keine Montageschritte')

  // not far enough out: nothing in the way
  await panel.getByLabel('Auszugsweg').fill('100')
  await expect(panel).toContainText('erneut prüfen')
  await panel.getByRole('button', { name: 'Prüfen' }).click()
  await expect(panel.getByTestId('drawer-travel-use')).toHaveText('Nichts im Weg.')
})
