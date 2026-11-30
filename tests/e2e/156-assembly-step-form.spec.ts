import { test, expect, type Page } from '@playwright/test'
import { bootWithSample } from './helpers'

/*
 * The suggested order reads the reach of the tool (decision 0210), and a step says how its parts come in, what it
 * builds on and what is only placed (decision 0212), in the step panel of the assembly workspace. Invented data: two
 * shelf units "Regal" side by side; the right one's bottom is screwed through its side from outside, and the left
 * unit's side stands in the path of the tool.
 */
async function loadUnits(page: Page): Promise<void> {
  await bootWithSample(page)
  await page.evaluate(() => {
    const board = (id: string, name: string, x: number, width: number, height: number) => ({
      id, name, width, height, depth: 300, position: { x, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', color: '#eeddcc', role: 'carcass'
    })
    const screws = [{ id: 'f', type: 'wood_screw', diameter: 4, length: 40, quantity: 3, headType: 'countersunk', material: 'steel' }]
    window.__projectStore.getState().loadProject({
      id: 'regale', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '', updatedAt: '',
      assemblies: [
        { id: 'l', name: 'Regal links', shortName: 'Links', visible: true, boards: [board('neighbour', 'Seite', -118, 18, 720)], joints: [] },
        { id: 'r', name: 'Regal rechts', shortName: 'Rechts', visible: true, boards: [board('side', 'Seite', 0, 18, 720), board('bottom', 'Boden', 18, 564, 18)],
          joints: [{ id: 'j', type: 'screw', boardA: 'bottom', boardB: 'side', position: { x: 0, y: 0, z: 0 }, fasteners: screws }] }
      ]
    })
    window.__uiStore.getState().setWorkspace('assembly')
  })
}
const steps = (page: Page) => page.evaluate(() => (window.__projectStore.getState().project.assemblySteps ?? []).map((s: any) => s.boardIds))

test('the suggestion puts the unit whose side would close the access after the screws are driven', async ({ page }) => {
  await loadUnits(page)
  const panel = page.getByTestId('assembly-panel')
  // the order of the assemblies alone would close the access: the reach check says so on those steps
  await page.evaluate(() => window.__projectStore.getState().setAssemblySteps([
    { id: 'a', title: 'Regal links', boardIds: ['neighbour'] }, { id: 'b', title: 'Regal rechts', boardIds: ['side', 'bottom'] }]))
  await page.evaluate(() => window.__uiStore.getState().setAssemblyStep(1))
  await expect(panel.getByTestId('assembly-step-reach')).toContainText(/ist im Weg|is in the way/)

  // the suggestion reads the same check: the right unit first, then the left one, and nothing is out of reach
  // "Suggest an order" replaces the whole plan: it stands with the overview (decision 0324)
  await panel.getByTestId('assembly-level-1').click()
  await panel.getByRole('button', { name: /^(Reihenfolge vorschlagen|Suggest an order)$/ }).click()
  // worked out in the background (decision 0260): taken a moment later
  await expect.poll(() => steps(page)).toEqual([['side', 'bottom'], ['neighbour']])
  await page.evaluate(() => window.__uiStore.getState().setAssemblyLevel(2))
  for (const i of [0, 1]) {
    await page.evaluate((n) => window.__uiStore.getState().setAssemblyStep(n), i)
    await expect(panel.getByTestId('assembly-step-label')).toContainText(String(i + 1))
    await expect(panel.getByTestId('assembly-step-reach')).toHaveCount(0)
  }
})

test('a step says how its parts come in, what it builds on and what is only placed', async ({ page }) => {
  await loadUnits(page)
  const panel = page.getByTestId('assembly-panel')
  await page.evaluate(() => window.__projectStore.getState().setAssemblySteps([
    { id: 'a', title: 'Seite', boardIds: ['side'] }, { id: 'b', title: 'Boden', boardIds: ['bottom'] }, { id: 'c', title: 'Nachbar', boardIds: ['neighbour'] }]))
  await page.evaluate(() => window.__uiStore.getState().setAssemblyStep(0))
  // the side stands alone in its step: its only joint is made when the bottom goes in
  // (what follows a step stands under "after" since the step has its fixed form, decision 0215)
  // a line names its part by its chip (decision 0322): the number in the text, the full name as the chip's name
  const placed = panel.getByTestId('assembly-step-after').locator('[data-kind="placed"]')
  await expect(placed).toContainText(/nur gestellt, noch nicht verbunden: Rechts 1 .* Schritt 2|Only placed here, not joined yet: Rechts 1 .* step 2/)
  await expect(placed.getByRole('button', { name: 'Rechts 1 Seite' })).toBeVisible()
  await expect(panel.getByTestId('assembly-step-way')).toHaveText(/^(Von oben|From above): Rechts 1$/)

  await page.evaluate(() => window.__uiStore.getState().setAssemblyStep(1))
  await expect(panel.getByTestId('assembly-step-before')).toContainText(/Vorher fertig und geprüft: Schritt 1|Done and checked before: step 1/)
  await expect(panel.getByTestId('assembly-panel-form')).not.toContainText(/nur gestellt|Only placed here/)
  await expect(panel.getByTestId('assembly-step-way')).toHaveCount(1)
})
