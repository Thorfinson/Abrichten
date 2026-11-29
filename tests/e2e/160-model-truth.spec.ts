import { test, expect, type Page } from '@playwright/test'
import { bootWithSample, selectBoard, showAllCardFields } from './helpers'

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

/** An invented tall unit along the left wall, its front toward +x, with an oven niche 560 wide, 600 high and 572 deep */
const loadHochschrank = async (page: Page): Promise<void> => {
  await page.evaluate(() => {
    // each part by its extent along x (from the back, 580 deep), up, and along z (across the front)
    const p = (id: string, name: string, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, extra = {}) => ({ id, name, width: x1 - x0, height: y1 - y0, depth: z1 - z0,
      position: { x: x0, y: y0, z: z0 }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', color: '#d2b48c', ...extra })
    window.__projectStore.getState().loadProject({
      id: 'hoch', name: 'Hochschrank', displayUnit: 'mm', language: 'de', createdAt: '', updatedAt: '',
      assemblies: [{ id: 'h', name: 'Hochschrank', visible: true, front: '+x', joints: [], boards: [
        p('links', 'Seite links', 0, 580, 0, 2000, 0, 18), p('rechts', 'Seite rechts', 0, 580, 0, 2000, 578, 596),
        p('unten', 'Boden unten', 8, 580, 400, 418, 18, 578), p('oben', 'Boden oben', 8, 580, 1018, 1036, 18, 578),
        p('rueck', 'Rückwand', 0, 8, 0, 2000, 18, 578),
        p('ofen', 'Backofen', 10, 560, 418, 1013, 19, 577, { role: 'appliance', materialId: 'stahl',
          installation: { source: 'Einbauanleitung S. 3', niche: { width: { min: 560, max: 568 }, height: { min: 590 }, depth: { min: 550 } } } })
      ] }],
      assemblySteps: [{ id: 's1', title: 'Korpus', boardIds: ['links', 'rechts', 'unten', 'oben', 'rueck'] }, { id: 's2', title: 'Gerät einbauen', boardIds: ['ofen'] }]
    })
  })
}

test('an oven facing +x states its niche across and along its front; the niche sizes are key dimensions', async ({ page }) => {
  await bootWithSample(page)
  await loadHochschrank(page)
  await selectBoard(page, 'h', 'ofen')
  const fields = page.getByTestId('appliance-installation')
  const checks = fields.getByTestId('install-checks')
  // the front comes from the assembly: width along z, depth along x
  await expect(checks.getByTestId('install-axes')).toHaveText('Breite und Tiefe der Nische folgen der Vorderseite des Geräts: Breite entlang z, Tiefe entlang x.')
  await expect(checks.locator('[data-state]')).toHaveText(['Nische Breite 560 mm – erfüllt 560–568 mm', 'Nische Höhe 600 mm – erfüllt ≥ 590 mm', 'Nische Tiefe 572 mm – erfüllt ≥ 550 mm'])
  await expect(checks.getByTestId('install-keys')).toContainText('Schlüsselmaße (K1, K2, K3)')

  // the key dimension list holds them, to read: no edit, no delete, the appliance named
  await page.evaluate(() => window.__uiStore.getState().setShowKeyDimensionsPanel(true))
  const panel = page.getByRole('dialog', { name: 'Schlüsselmaße' })
  await expect(panel.getByTestId('key-dimension-state')).toHaveText(['✓ 560 im Modell', '✓ 600 im Modell', '✓ 572 im Modell'])
  await expect(panel.getByTestId('key-dimension-from')).toHaveCount(3)
  await expect(panel.getByTestId('key-dimension-from').first()).toContainText('Einbauvorgabe von')
  await expect(panel.getByRole('button', { name: 'Ändern' })).toHaveCount(0)

  // the niche narrowed by moving the right side in: out, in the card and in the list, from the one rule
  await page.evaluate(() => {
    const s = window.__projectStore.getState()
    s.updateBoard('h', 'ofen', { depth: 550 })
    s.updateBoard('h', 'rechts', { position: { x: 0, y: 0, z: 570 } })
  })
  await expect(panel.getByTestId('key-dimension-state').first()).toHaveText('✗ 552 im Modell (−8)')
  await expect(checks.locator('[data-state="out"]')).toHaveText(['Nische Breite 552 mm – verlangt 560–568 mm'])
})

test('two plates marked as one piece are an angle with its section, and the statics joins them', async ({ page }) => {
  await bootWithSample(page)
  await page.evaluate(() => {
    const box = (id: string, name: string, x0: number, x1: number, y0: number, y1: number, extra = {}) => ({ id, name, width: x1 - x0, height: y1 - y0, depth: 300,
      position: { x: x0, y: y0, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'aluminium', color: '#cccccc', ...extra })
    const screws = [{ id: 's', type: 'wood_screw', diameter: 4, length: 16, quantity: 3, headType: 'pan', material: 'steel' }]
    window.__projectStore.getState().loadProject({
      id: 'winkel', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '', updatedAt: '',
      assemblies: [{ id: 'r', name: 'Regal', visible: true, boards: [
        box('links', 'Seite links', 0, 18, 0, 720, { materialId: 'multiplex-birke', grainDirection: 'height' }),
        box('steht', 'Winkel stehend', 18, 21, 300, 330), box('liegt', 'Winkel liegend', 21, 48, 300, 303)
      ], joints: [{ id: 'j', type: 'screw', boardA: 'steht', boardB: 'links', position: { x: 0, y: 0, z: 0 }, fasteners: screws }] }]
    })
  })
  const status = (id: string) => page.evaluate((x) => window.__staticSimulation?.()?.results.get(x)?.status, id)
  // a part of its own: the piece field waits under "+ N more" (decision 0251), opened before the statics view covers
  // the card; the main plate shows it of itself
  await selectBoard(page, 'r', 'liegt')
  await showAllCardFields(page)
  await page.evaluate(() => window.__uiStore.getState().setShowStaticSummary(true))
  await expect.poll(() => status('liegt')).toBe('unsupported')
  await selectBoard(page, 'r', 'liegt')
  const card = page.getByTestId('part-modelling')
  await card.getByTestId('piece-of').selectOption('steht')
  await expect(card.getByTestId('piece-section')).toHaveText(/^ein Stück mit Regal \d+ Winkel stehend: L 30 × 30 × 3, 300 lang – nicht einzeln zuschneiden oder bestellen$/)
  expect(await page.evaluate(() => window.__projectStore.getState().project.assemblies[0].boards[2].pieceOf)).toBe('steht')
  await expect.poll(() => status('liegt')).not.toBe('unsupported')
  // the main plate is no leg of another: its own field says what it is
  await selectBoard(page, 'r', 'steht')
  await expect(card.getByTestId('piece-of')).toBeDisabled()
  await expect(card.getByTestId('piece-section')).toContainText('L 30 × 30 × 3')
})
