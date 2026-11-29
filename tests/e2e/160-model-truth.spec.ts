import { test, expect, type Page } from '@playwright/test'
import { bootWithSample, selectBoard } from './helpers'

/*
 * What the model can state since wave 6, through the window (decisions 0220 and following). Invented shelf unit
 * "Musterregal": two sides on the floor, a bottom screwed between them 100 mm up, an 8 mm plinth facing on the floor
 * under the bottom's front edge.
 */

const loadRegal = async (page: Page): Promise<void> => {
  await page.evaluate(() => {
    const board = (id: string, name: string, w: number, h: number, d: number, x: number, y: number, z: number, extra = {}) => ({ id, name, width: w, height: h, depth: d,
      position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex-birke', color: '#eeddcc', ...extra })
    const screws = [{ id: 's', type: 'wood_screw', diameter: 4, length: 40, quantity: 4, headType: 'countersunk', material: 'steel' }]
    const joint = (a: string, b: string) => ({ id: `${a}-${b}`, type: 'screw', boardA: a, boardB: b, position: { x: 0, y: 0, z: 0 }, fasteners: screws })
    window.__projectStore.getState().loadProject({
      id: 'truth', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '', updatedAt: '',
      assemblies: [{ id: 'r', name: 'Regal', visible: true, boards: [
        board('links', 'Seite links', 18, 720, 300, 0, 0, 0, { grainDirection: 'height', role: 'carcass' }),
        board('rechts', 'Seite rechts', 18, 720, 300, 582, 0, 0, { grainDirection: 'height', role: 'carcass' }),
        board('boden', 'Boden', 564, 18, 300, 18, 100, 0, { grainDirection: 'width', role: 'carcass' }),
        board('blende', 'Sockelblende', 564, 100, 8, 18, 0, 292, { role: 'plinth' })
      ], joints: [joint('boden', 'links'), joint('boden', 'rechts')] }]
    })
  })
}

/** The newtons a part hands to another in the last statics run */
const handsTo = (page: Page, from: string, to: string) => page.evaluate(([f, t]) => {
  const r = window.__staticSimulation?.()?.results.get(f) as { reactions: { to: string | null; F: number }[] } | undefined
  return r ? Math.round(r.reactions.filter((x) => x.to === t).reduce((s, x) => s + x.F, 0)) : null
}, [from, to])

test('a plinth facing marked as carrying nothing is no support; the list of findings says what lies on it', async ({ page }) => {
  await bootWithSample(page)
  await loadRegal(page)
  await page.evaluate(() => window.__uiStore.getState().setShowStaticSummary(true))
  // unmarked: the facing carries a share of the bottom, as before
  await expect.poll(() => handsTo(page, 'boden', 'blende')).toBeGreaterThan(1)
  await selectBoard(page, 'r', 'blende')
  const mark = page.getByTestId('part-modelling').getByTestId('carries-nothing')
  await expect(mark).toHaveValue('')
  await mark.selectOption('nothing')
  expect(await page.evaluate(() => window.__projectStore.getState().project.assemblies[0].boards[3].carriesNothing)).toBe(true)
  await expect.poll(() => handsTo(page, 'boden', 'blende')).toBe(0)
  await expect.poll(() => handsTo(page, 'boden', 'links')).toBeGreaterThan(1)
  expect(await page.evaluate(() => (window.__staticSimulation?.()?.results.get('boden') as { onIdle?: { by: string }[] }).onIdle?.map((x) => x.by))).toEqual(['blende'])
  // one undo step takes the mark away again
  await page.evaluate(() => window.__projectStore.temporal.getState().undo())
  expect(await page.evaluate(() => window.__projectStore.getState().project.assemblies[0].boards[3].carriesNothing)).toBeUndefined()
  await expect(mark).toHaveValue('')
})
