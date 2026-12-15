import { test, expect, type Page } from '@playwright/test'
import { bootWithSample, setView, fitView } from './helpers'

/*
 * The fixings of a step (decision 0454): every screw and nail of the step's joints stands where the drilling list
 * places it, and stepping forward they are driven in after the step's parts have moved in; a click ends it with every
 * piece in place. The hand move of a line of fasteners dims the step's other pieces, drives its own in, and its picture
 * draws them. Invented data: a shelf "Musterregal" of boards named "Muster…".
 */
async function load(page: Page): Promise<void> {
  await bootWithSample(page)
  await page.evaluate(() => {
    const board = (id: string, [w, h, d]: number[], [x, y, z]: number[]) => ({
      id, name: `Muster ${id}`, width: w, height: h, depth: d, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex-birke', color: '#eeddcc'
    })
    const screws = (id: string, quantity: number, length: number) => [{ id, type: 'wood_screw', diameter: 4, length, quantity, headType: 'countersunk', material: 'steel' }]
    const joint = (a: string, b: string, fasteners: unknown[]) => ({ id: `${a}~${b}`, type: 'screw', boardA: a, boardB: b, position: { x: 0, y: 0, z: 0 }, fasteners })
    window.__projectStore.getState().loadProject({
      id: 'regal', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '', updatedAt: '',
      assemblies: [{ id: 'a', name: 'Musterregal', shortName: 'Regal', visible: true,
        boards: [board('links', [18, 700, 300], [0, 0, 0]), board('rechts', [18, 700, 300], [582, 0, 0]), board('boden', [564, 18, 300], [18, 0, 0])].map((b, i) => ({ ...b, partNo: i + 1 })),
        // two lines in the step's list: 2 × 4 × 50 on the left, 3 × 4 × 40 on the right
        joints: [joint('boden', 'links', screws('s', 2, 50)), joint('boden', 'rechts', screws('t', 3, 40))] }],
      assemblySteps: [{ id: 's1', title: 'Seiten', boardIds: ['links', 'rechts'] }, { id: 's2', title: 'Boden', boardIds: ['boden'] }]
    })
    const ui = window.__uiStore.getState()
    ui.setWorkspace('assembly'); ui.setAssemblyLevel(2); ui.setAssemblyStep(0)
  })
  await setView(page, '3d')
  await fitView(page)
  await expect.poll(() => page.evaluate(() => {
    const run = (window as any).__checkRuns.getState().steps
    return !!run.done && !run.computing && run.done.input.assemblySteps === window.__projectStore.getState().project.assemblySteps
  }), { timeout: 30_000 }).toBe(true)
}

interface Piece { at: number[]; visible: boolean; line: number; dim: boolean }
const READ = `() => {
  const out = []
  window.__r3f.scene.traverse((o) => {
    if (o.name !== 'step-fixing') return
    const shank = o.children[0].children[0]
    out.push({ at: o.position.toArray().map((v) => Math.round(v * 10) / 10), visible: o.visible, line: o.userData.line, dim: shank.material.opacity < 0.5 })
  })
  return out
}`
const pieces = (page: Page): Promise<Piece[]> => page.evaluate(`(${READ})()`)
const running = (page: Page) => page.locator('canvas').first().getAttribute('data-step-fixing')
const ended = (page: Page) => expect(page.locator('canvas').first()).not.toHaveAttribute('data-step-fixing', 'running', { timeout: 8_000 })

test('stepping forward, the step\'s screws are driven in after its parts, each to where the drilling list places it', async ({ page }) => {
  await load(page)
  // the first step joins nothing yet: no fixings
  expect(await pieces(page)).toEqual([])
  await page.evaluate(() => window.__uiStore.getState().setAssemblyStep(1))
  // the parts move in first, then the screws go in: the canvas says so for each
  await expect(page.locator('canvas').first()).toHaveAttribute('data-step-fixing', 'running')
  const during = await pieces(page)
  expect(during).toHaveLength(5)
  await ended(page)
  const done = await pieces(page)
  // in the end every piece stands with its head on the side's outer face, on the bottom's middle (y 9)
  expect(done.every((p) => p.visible && !p.dim)).toBe(true)
  expect(done.filter((p) => p.at[0] === 0 && p.at[1] === 9)).toHaveLength(2)
  expect(done.filter((p) => p.at[0] === 600 && p.at[1] === 9)).toHaveLength(3)
  // two lines of the step's list, each piece with its own
  const perLine = Object.values(done.reduce<Record<number, number>>((n, p) => ({ ...n, [p.line]: (n[p.line] ?? 0) + 1 }), {}))
  expect(perLine.sort()).toEqual([2, 3])
  // stepping back plays nothing, and the first step has none
  await page.evaluate(() => window.__uiStore.getState().setAssemblyStep(0))
  await expect.poll(() => pieces(page)).toEqual([])
  expect(await running(page)).toBeNull()
})

test('a click ends it at once with every piece in place', async ({ page }) => {
  await load(page)
  await page.evaluate(() => window.__uiStore.getState().setAssemblyStep(1))
  await expect(page.locator('canvas').first()).toHaveAttribute('data-step-fixing', 'running')
  const box = (await page.locator('canvas').first().boundingBox())!
  await page.mouse.click(box.x + 10, box.y + box.height - 10)
  expect(await running(page)).toBeNull()
  const now = await pieces(page)
  expect(now.every((p) => p.visible && (p.at[0] === 0 || p.at[0] === 600) && p.at[1] === 9)).toBe(true)
})

test('the hand move of a line: its own pieces lit and driven in, the others faint; its picture draws them', async ({ page }) => {
  await load(page)
  await page.evaluate(() => window.__uiStore.getState().setAssemblyStep(1))
  await ended(page)
  const panel = page.getByTestId('assembly-panel')
  await panel.getByTestId('assembly-open-fastener').first().click()
  const grip = panel.getByTestId('assembly-handgrip')
  await expect(grip).toHaveAttribute('data-kind', 'fastener')
  // the line's pieces go in once more, the rest stand faint
  const line = await page.evaluate(() => (window.__uiStore.getState().assemblyFocus as { index: number }).index)
  await expect(page.locator('canvas').first()).toHaveAttribute('data-step-fixing', 'running')
  await ended(page)
  const shown = await pieces(page)
  expect(shown.filter((p) => !p.dim).every((p) => p.line === line)).toBe(true)
  expect(shown.filter((p) => p.dim).every((p) => p.line !== line)).toBe(true)
  expect(shown.filter((p) => !p.dim).length).toBeGreaterThan(0)
  // the picture draws the line's pieces, and the line under it says it shows them all
  const map = grip.getByTestId('assembly-handgrip-map')
  const svg = decodeURIComponent((await map.getAttribute('src'))!.replace('data:image/svg+xml;utf8,', ''))
  const count = shown.filter((p) => !p.dim).length
  expect(svg).toContain(`<g data-fixings="${count}">`)
  const said = grip.getByTestId('assembly-handgrip-fixings')
  await expect(said).toHaveAttribute('data-shown', String(count))
  await expect(said).toHaveAttribute('data-total', String(count))
  // back to the step: every piece lit again
  await page.keyboard.press('Escape')
  await expect(grip).toHaveCount(0)
  await expect.poll(async () => (await pieces(page)).every((p) => !p.dim)).toBe(true)
})
