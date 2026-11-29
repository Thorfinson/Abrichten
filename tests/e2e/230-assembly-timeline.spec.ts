import { test, expect, type Page } from '@playwright/test'
import { bootWithSample } from './helpers'

/*
 * The frame of the assembly workspace: one word leaves either workspace (decision 0292).
 * Invented data: "Musterküche", a frame of two posts and a rail put in before them, and 72 blocks, one step each.
 */
const STEPS = 75

async function loadRow(page: Page): Promise<void> {
  await bootWithSample(page)
  await page.evaluate((n) => {
    const board = (id: string, name: string, [w, h, d]: number[], [x, y, z]: number[], extra = {}) => ({
      id, name, width: w, height: h, depth: d, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'fichte', color: '#eeddcc', ...extra
    })
    const screws = [{ id: 's', type: 'wood_screw', diameter: 5, length: 60, quantity: 2, headType: 'countersunk', material: 'steel' }]
    const joint = (a: string, b: string) => ({ id: `${a}~${b}`, type: 'screw', boardA: a, boardB: b, position: { x: 0, y: 0, z: 0 }, fasteners: screws })
    const boards = [
      board('p0', 'Pfosten links', [40, 680, 40], [0, 0, 0], { role: 'substructure' }),
      board('p1', 'Pfosten rechts', [40, 680, 40], [600, 0, 0], { role: 'substructure' }),
      board('riegel', 'Riegel', [560, 40, 40], [40, 640, 0], { role: 'substructure' })
    ]
    // the rail first: after its step it is carried by nothing yet, a temporary support (a warning in the step list)
    const steps = [
      { id: 'st-r', title: 'Unterkonstruktion: Musterküche › Gestell, Riegel', boardIds: ['riegel'] },
      { id: 'st-p', title: 'Unterkonstruktion: Musterküche › Gestell, Pfosten', boardIds: ['p0', 'p1'] }
    ]
    for (let i = 0; steps.length < n; i++) {
      boards.push(board(`k${i}`, `Klotz ${i + 1}`, [100, 50, 100], [(i % 10) * 150, 0, 300 + Math.floor(i / 10) * 150]))
      steps.push({ id: `st-${i}`, title: `Unterkonstruktion: Musterküche › Gestell, Feld ${i + 1}`, boardIds: [`k${i}`] })
    }
    window.__projectStore.getState().loadProject({
      id: 'zeile', name: 'Musterküche', displayUnit: 'mm', language: 'de', createdAt: '', updatedAt: '',
      assemblies: [{ id: 'a', name: 'Musterküche', shortName: 'Küche', visible: true, boards, joints: [joint('riegel', 'p0'), joint('riegel', 'p1')] }],
      assemblySteps: steps
    })
    window.__uiStore.getState().setWorkspace('assembly')
    window.__uiStore.getState().setAssemblyLevel(2)
  }, STEPS)
}

test('one word leaves the assembly and the manufacturing workspace', async ({ page }) => {
  await loadRow(page)
  const band = page.getByTestId('assembly-band')
  const word = (await band.getByRole('button').textContent())!.trim()
  expect(word).toMatch(/^(Verlassen|Exit)$/)
  await page.evaluate(() => window.__uiStore.getState().setWorkspace('manufacturing'))
  await expect(page.getByTestId('manufacturing-band').getByRole('button')).toHaveText(word)
})
