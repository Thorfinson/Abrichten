import { test, expect } from '@playwright/test'
import { bootWithSample } from './helpers'

/*
 * Checks per build state (decision 0093): the step panel of the assembly workspace says whether what stands after the
 * shown step is carried and does not tip, gives the step's check list, and marks a step that needs two people. Invented
 * "Musterregal": one side and the bottom first (they tip), then the other side and the top.
 */
test('the step panel says what stands after each step, what to check, and when two people are needed', async ({ page }) => {
  await bootWithSample(page)
  await page.evaluate(() => {
    const board = (id: string, w: number, h: number, d: number, x: number, y: number, extra = {}) => ({ id, name: id, width: w, height: h, depth: d,
      position: { x, y, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex-birke', color: '#eeddcc', ...extra })
    const screws = [{ id: 's', type: 'wood_screw', diameter: 4, length: 40, quantity: 4, headType: 'countersunk', material: 'steel' }]
    const joint = (a: string, b: string) => ({ id: `${a}-${b}`, type: 'screw', boardA: a, boardB: b, position: { x: 0, y: 0, z: 0 }, fasteners: screws })
    window.__projectStore.getState().loadProject({
      id: 'steps', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '', updatedAt: '',
      assemblies: [{ id: 'r', name: 'Regal', shortName: 'Regal', visible: true, boards: [
        board('links', 18, 1800, 300, 0, 0, { grainDirection: 'height', name: 'Seite links' }),
        board('rechts', 18, 1800, 300, 582, 0, { grainDirection: 'height', name: 'Seite rechts' }),
        board('boden', 564, 18, 300, 18, 100, { grainDirection: 'width', name: 'Boden' }),
        board('deckel', 564, 18, 300, 18, 1782, { grainDirection: 'width', name: 'Deckel' }),
        board('platte', 1200, 40, 600, 2000, 0, { materialId: 'granit', name: 'Platte' })
      ], joints: [joint('boden', 'links'), joint('boden', 'rechts'), joint('deckel', 'links'), joint('deckel', 'rechts')] }],
      assemblySteps: [
        { id: 's1', title: 'Seite und Boden', boardIds: ['links', 'boden'] },
        { id: 's2', title: 'Zweite Seite und Deckel', boardIds: ['rechts', 'deckel'] },
        { id: 's3', title: 'Platte', boardIds: ['platte'] }
      ],
      // a key dimension checked at step 2 (utils/keyDims): the clear height between the bottom and the top
      keyDimensions: [{ id: 'k1', name: 'Lichte Höhe', a: { boardId: 'boden', face: '+y' }, b: { boardId: 'deckel', face: '-y' }, target: 1664, minus: 0, plus: 1, checkStepId: 's2' }]
    })
    window.__uiStore.getState().setWorkspace('assembly')
    window.__uiStore.getState().setAssemblyStep(0)
  })
  const panel = page.getByTestId('assembly-panel')
  const state = panel.getByTestId('assembly-step-state')
  // each line names its parts by their chips (decision 0322): the lead and the sentence in the text, the names on the chips
  await expect(state).toContainText(/Kippt für sich, abstützen: .* \(nach rechts\)|Tips on its own, prop it: .* \(towards right\)/)
  await expect(state.getByRole('button', { name: /Seite links$/ })).toBeVisible()
  await expect(state.getByRole('button', { name: /Boden$/ })).toBeVisible()
  const checks = panel.getByTestId('assembly-step-checks')
  await expect(checks.locator('[data-kind="plumb"]')).toContainText(/^(Lot|Plumb): /)
  await expect(checks.locator('[data-kind="plumb"]').getByRole('button', { name: /Seite links$/ })).toBeVisible()
  // what follows the step stands under "after" since the step has its fixed form (decision 0215)
  await expect(panel.getByTestId('assembly-step-after')).toContainText(/Spätere Schritte bauen auf Teilen dieses Schritts auf: Schritt 2|Later steps build on the parts of this step: step 2/)

  // the key dimension is checked at step 2, not here
  await expect(panel.getByTestId('assembly-step-keydims')).toHaveCount(0)
  await panel.getByRole('button', { name: /Nächster|Next/ }).click()
  await expect(state).toContainText(/kippt nicht .*Nicht geprüft: ob es seitlich schwankt|does not tip .*Not checked: whether it sways sideways/)
  // the key dimension to check here, in the words the print and the workshop binder use
  await expect(panel.getByTestId('assembly-step-keydims')).toContainText(/K1 Lichte Höhe: 1664 \+1 \/ −0/)
  // the frame is closed here: the diagonals of its opening, 564 × 1664 mm between the four parts
  await expect(checks).toContainText(/Winkel: .* die beiden Diagonalen der Öffnung \(564 × 1\.?664 mm\)|Square: .* the two diagonals of the opening \(564 × 1,?664 mm\)/)

  // the granite slab weighs more than one person lifts: the step says so, and the step list marks it
  await panel.getByRole('button', { name: /Nächster|Next/ }).click()
  // (who does the step stands under "before" in its fixed form, decision 0215)
  const crew = panel.getByTestId('assembly-step-before').locator('[data-kind="crew"]')
  await expect(crew).toContainText(/Zwei Personen: .* wiegt|Two people: .* weighs/)
  await expect(crew.getByRole('button', { name: /Platte$/ })).toBeVisible()
  await expect(page.getByTestId('assembly-step-list').getByTestId('assembly-two-people')).toHaveCount(1)
})
