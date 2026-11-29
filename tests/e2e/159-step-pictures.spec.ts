import { test, expect, type Page } from '@playwright/test'
import { bootWithSample } from './helpers'

/*
 * What a step's pictures show since decision 0217: the picture of the step panel (since decision 0290 what stands after
 * the step on the dark chrome, the rest of the piece as an outline), and the picture of a step with a fastener out of
 * reach, which carries its mark. Invented data:
 * two shelf units "Regal" side by side; the left unit's side stands in the tool's path of the right unit's screws.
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
      ],
      assemblySteps: [{ id: 'a', title: 'Regal links', boardIds: ['neighbour'] }, { id: 'b', title: 'Regal rechts', boardIds: ['side', 'bottom'] }]
    })
    window.__uiStore.getState().setWorkspace('assembly')
    window.__uiStore.getState().setAssemblyLevel(2)
  })
}

test('the step panel shows what stands after the step, the rest of the piece as an outline, on the dark chrome', async ({ page }) => {
  await loadUnits(page)
  const panel = page.getByTestId('assembly-panel')
  const map = panel.getByTestId('assembly-step-map')
  await expect(map).toBeVisible()
  // the picture is drawn (an SVG from the model's geometry, no WebGL): after step 1 the left unit stands, in colour;
  // the right one is still to come, an outline
  const svg = async (): Promise<string> => decodeURIComponent((await map.getAttribute('src'))!.replace('data:image/svg+xml;utf8,', ''))
  const faces = (text: string, state: string): number => (text.match(new RegExp(`<polygon [^>]*data-state="${state}"`, 'g')) ?? []).length
  const first = await svg()
  expect((first.match(/<polygon /g) ?? []).length).toBe(9)
  expect(['current', 'earlier', 'later'].map((st) => faces(first, st))).toEqual([3, 0, 6])
  expect(await map.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true)
  // on the chrome: no white picture (its ground is the panel's dark canvas colour)
  expect(first).not.toContain('fill="#ffffff"')
  expect(await map.evaluate((img) => getComputedStyle(img).backgroundColor)).not.toBe('rgb(255, 255, 255)')
  // the next step: the same frame, everything stands, its two parts in colour — another picture
  await page.evaluate(() => window.__uiStore.getState().setAssemblyStep(1))
  await expect(panel.getByTestId('assembly-step-label')).toContainText('2')
  await expect(map).toHaveAttribute('data-step', '1')
  const second = await svg()
  expect(['current', 'earlier', 'later'].map((st) => faces(second, st))).toEqual([6, 3, 0])
  expect(second).not.toBe(first)
  // the overview of all steps has no map of one step
  await page.evaluate(() => window.__uiStore.getState().setAssemblyLevel(1))
  await expect(map).toHaveCount(0)
})

test('the picture of a hand move is still drawn at a step with a fastener out of reach', async ({ page }) => {
  await loadUnits(page)
  const panel = page.getByTestId('assembly-panel')
  await page.evaluate(() => window.__uiStore.getState().setAssemblyStep(1))
  await expect(panel.getByTestId('assembly-step-reach')).toContainText(/ist im Weg|is in the way/)
  await panel.getByTestId('assembly-open-part').first().click()
  const grip = panel.getByTestId('assembly-handgrip')
  await grip.getByTestId('assembly-handgrip-draw').click()
  // (drawn with its mark and the dashed edges where WebGL is there; the words say so where it is not)
  await expect(grip.getByTestId('assembly-handgrip-picture').or(grip.getByText(/WebGL/))).toBeVisible()
})
