import { test, expect, type Page } from '@playwright/test'
import { bootWithSample, boardCentre, fitView, projectToCanvas, setView } from './helpers'
import { unfoldAllChecks, unfoldCheck } from './findings-helpers'

/*
 * A finding says how sure it is beside how bad it is, and a part shows its findings with their number while the pointer
 * rests on it in the 3D view (decision 0216). Invented data: two shelf units "Regal" side by side — the right one's
 * bottom is screwed through its side from outside, with the left unit's side in the path of the tool — and a shelf
 * that reaches 8 mm into a side.
 */
async function loadUnits(page: Page): Promise<void> {
  await bootWithSample(page)
  await page.evaluate(() => {
    const board = (id: string, name: string, x: number, y: number, width: number, height: number) => ({
      id, name, width, height, depth: 300, position: { x, y, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', color: '#eeddcc', role: 'carcass'
    })
    const screws = [{ id: 'f', type: 'wood_screw', diameter: 4, length: 40, quantity: 3, headType: 'countersunk', material: 'steel' }]
    window.__projectStore.getState().loadProject({
      id: 'regale', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '', updatedAt: '',
      assemblies: [
        { id: 'l', name: 'Regal links', shortName: 'Links', visible: true, boards: [board('neighbour', 'Seite', -118, 0, 18, 720)], joints: [] },
        { id: 'r', name: 'Regal rechts', shortName: 'Rechts', visible: true,
          boards: [board('side', 'Seite', 0, 0, 18, 720), board('bottom', 'Boden', 18, 0, 564, 18), board('shelf', 'Fachboden', 10, 400, 564, 18)],
          joints: [{ id: 'j', type: 'screw', boardA: 'bottom', boardB: 'side', position: { x: 0, y: 0, z: 0 }, fasteners: screws }] }
      ],
      assemblySteps: [{ id: 'a', title: 'Regal links', boardIds: ['neighbour'] }, { id: 'b', title: 'Regal rechts', boardIds: ['side', 'bottom', 'shelf'] }]
    })
    window.__uiStore.getState().setShowFindingsPanel(true)
  })
}

test('the list says "unsure" beside the severity where the check says so, and filters by it', async ({ page }) => {
  await loadUnits(page)
  const panel = page.getByTestId('findings-panel')
  // the fastener out of reach: critical for the tool the check assumes, and unsure, because that is a guide value
  // the list opens as its checks (decision 0334): the findings stand under them
  await unfoldCheck(panel, 'reach')
  await unfoldAllChecks(panel)
  const reach = panel.locator('[data-testid="finding"][data-kind="reach"]')
  await expect(reach).toHaveCount(1, { timeout: 15000 })
  await expect(reach).toHaveAttribute('data-severity', 'critical')
  await expect(reach).toHaveAttribute('data-certainty', 'unsure')
  await expect(reach.getByTestId('finding-certainty')).toContainText(/unsicher|unsure/)
  // the collision is decided: nothing beside its severity
  const collision = panel.locator('[data-testid="finding"][data-kind="collision"]')
  await expect(collision).toHaveAttribute('data-certainty', 'decided')
  await expect(collision.getByTestId('finding-certainty')).toHaveCount(0)
  // the filter leaves only what is unsure; the severity filter stays as it was
  const before = await panel.getByTestId('finding').count()
  await panel.getByTestId('findings-unsure').click()
  await expect(panel.locator('[data-testid="finding"]:not([data-certainty="unsure"])')).toHaveCount(0)
  await expect(reach).toHaveCount(1)
  await panel.getByTestId('findings-unsure').click()
  await expect(panel.getByTestId('finding')).toHaveCount(before)
})

test('while the list is open, a part shows its findings and their number when the pointer rests on it', async ({ page }) => {
  await loadUnits(page)
  await setView(page, '3d')
  await fitView(page)
  const panel = page.getByTestId('findings-panel')
  await unfoldCheck(panel, 'collision')
  await expect(panel.locator('[data-testid="finding"][data-kind="collision"]')).toHaveCount(1, { timeout: 15000 })
  // the shelf that reaches into the side: rest on its middle
  const at = await projectToCanvas(page, await boardCentre(page, 'shelf'))
  await page.mouse.move(at.x - 3, at.y - 3)
  await page.mouse.move(at.x, at.y)
  const hover = page.getByTestId('finding-hover')
  await expect(hover).toHaveAttribute('data-part', 'shelf')
  await expect(hover).toContainText(/Fachboden/)
  await expect(hover.locator('[data-kind="collision"]').getByTestId('finding-hover-value')).toContainText(/8 mm/)
  // it goes when the pointer moves on, and does not come with the list closed
  await page.mouse.move(at.x + 4, at.y + 4)
  await expect(hover).toHaveCount(0)
  await page.evaluate(() => window.__uiStore.getState().setShowFindingsPanel(false))
  await page.mouse.move(at.x, at.y)
  await page.waitForTimeout(700)
  await expect(page.getByTestId('finding-hover')).toHaveCount(0)
})
