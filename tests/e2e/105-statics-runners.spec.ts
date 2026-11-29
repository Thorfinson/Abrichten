import { test, expect, type Page } from '@playwright/test'
import { bootWithSample } from './helpers'

/*
 * The statics summary says what a drawer's runner pair carries against its capacity (decision 0121), and what a part
 * nothing holds is missing: the parts it only touches and a fitting the statics reads no connection from (decision 0124).
 * An invented "Musterregal": a carcass with one drawer on an invented runner of the project, and an end panel hung on a
 * post by an invented push-on fitting entered only as hardware.
 */

const loadModel = async (page: Page, capacity: number | null): Promise<void> => {
  await page.evaluate((cap) => {
    const board = (id: string, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, extra = {}) => ({ id, name: id, width: x1 - x0, height: y1 - y0, depth: z1 - z0,
      position: { x: x0, y: y0, z: z0 }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex-birke', color: '#eeddcc', ...extra })
    const screws = [{ id: 's', type: 'wood_screw', diameter: 4, length: 40, quantity: 4, headType: 'countersunk', material: 'steel' }]
    const joint = (a: string, b: string) => ({ id: `${a}-${b}`, type: 'screw', boardA: a, boardB: b, position: { x: 0, y: 0, z: 0 }, fasteners: screws })
    const drawer = { role: 'drawer' }
    window.__projectStore.getState().loadProject({
      id: 'runners', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '', updatedAt: '',
      customHardware: [
        { id: 'auszug', name: 'Auszug 450', nameEn: 'Runner 450', category: 'slides', unitPrice: 20, bridgesMm: [12.5, 13], nominalLengthMm: 450, ...(cap ? { loadCapacityKg: cap } : {}) },
        { id: 'haken', name: 'Einhängebeschlag', nameEn: 'Push-on fitting', category: 'other', unitPrice: 3 }
      ],
      assemblies: [
        { id: 'k', name: 'Musterregal', visible: true, boards: [
          board('links', 0, 19, 0, 720, 0, 500), board('rechts', 581, 600, 0, 720, 0, 500),
          board('boden', 19, 581, 0, 19, 0, 500), board('deckel', 19, 581, 701, 720, 0, 500),
          board('wange', -19, 0, 20, 720, 0, 500, { grainDirection: 'height', hardware: [{ hardwareId: 'haken', quantity: 2 }] })
        ], joints: [joint('boden', 'links'), joint('boden', 'rechts'), joint('deckel', 'links'), joint('deckel', 'rechts')] },
        { id: 'd', name: 'Schubkasten', visible: true, boards: [
          board('zL', 31.7, 47.7, 200, 350, 20, 470, { ...drawer, grainDirection: 'depth' }), board('zR', 552.3, 568.3, 200, 350, 20, 470, { ...drawer, grainDirection: 'depth' }),
          board('zB', 47.7, 552.3, 200, 216, 20, 470, { ...drawer, grainDirection: 'width', hardware: [{ hardwareId: 'auszug', quantity: 1 }] })
        ], joints: [joint('zB', 'zL'), joint('zB', 'zR')] }
      ]
    })
  }, capacity)
}

const status = (page: Page, id: string) => page.evaluate((x) => window.__staticSimulation?.()?.results.get(x)?.status, id)
/** What the summary says under a part: its notes row, opened with "Alle Hinweise" (decision 0293) */
const row = (page: Page, id: string) => page.locator(`[data-testid="static-row-notes"][data-board-id="${id}"]`)
const openNotes = (page: Page) => page.getByTestId('static-notes-all').check()

test('a drawer on its runner pair is carried, and the summary says what the pair carries against its capacity', async ({ page }) => {
  await bootWithSample(page)
  await loadModel(page, 30)
  await page.evaluate(() => window.__uiStore.getState().setShowStaticSummary(true))
  await expect.poll(() => status(page, 'zL')).not.toBe('unsupported')
  await openNotes(page)
  await expect(row(page, 'zB').getByTestId('static-runner')).toContainText(/Auszugspaar: trägt den Schubkasten \(3 Teil\(e\)\) an .* über 12,7 \/ 12,7 mm; .* kg von 30 kg|runner pair: carries the drawer \(3 part\(s\)\) on .* across 12.7 \/ 12.7 mm; .* kg of the 30 kg/)
  // the drawer side rests on the runner across the gap, shown with it
  expect(await page.evaluate(() => window.__staticSimulation?.()?.results.get('zL')?.gaps?.map((g: { hardwareId?: string }) => g.hardwareId))).toEqual(['auszug'])
})

test('without a capacity the runner is not checked, said; and a part hung by a fitting with no joint names what is missing', async ({ page }) => {
  await bootWithSample(page)
  await loadModel(page, null)
  await page.evaluate(() => window.__uiStore.getState().setShowStaticSummary(true))
  await openNotes(page)
  await expect(row(page, 'zB').getByTestId('static-runner')).toContainText(/nicht eingetragen, also nicht geprüft|not entered, so it is not checked/)
  await expect.poll(() => status(page, 'wange')).toBe('unsupported')
  await expect(row(page, 'wange').getByTestId('static-fittings-not-read')).toContainText(/Beschläge daran: Einhängebeschlag|fittings on it: Push-on fitting/)
  await expect(row(page, 'wange')).toContainText(/keine Verbindung ist zwischen ihnen gezeichnet|no joint is drawn between them/)
})
