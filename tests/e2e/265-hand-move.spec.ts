import { test, expect, type Page } from '@playwright/test'
import { bootWithSample } from './helpers'
import { largeKitchen } from './large-fixture'

/*
 * The hand move (level 3 of the assembly workspace) is worth opening (decision 0325; UI review of 2026-11-30): a part
 * with its number as a chip, its name, its cut size and the way it comes in; its pictures drawn without a click and
 * without a long task on the window's thread — the close-up from the model's geometry at once, the picture as the
 * print draws it once the window is idle; its checks as lines with chips. Invented data: a shelf "Musterregal"; the row of cabinets "Musterzeile" for the cost.
 */
const LONG_TASK_MS = 400

async function loadShelf(page: Page): Promise<void> {
  await bootWithSample(page)
  await page.evaluate(() => {
    const board = (id: string, name: string, [w, h, d]: number[], [x, y, z]: number[], extra: Record<string, unknown> = {}) => ({
      id, name, width: w, height: h, depth: d, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex-birke', color: '#eeddcc', role: 'carcass', ...extra
    })
    const boards = [
      board('links', 'Musterseite links', [18, 700, 300], [0, 0, 0]), board('rechts', 'Musterseite rechts', [18, 700, 300], [582, 0, 0]),
      board('boden', 'Musterboden (Eiche, geölt)', [564, 18, 300], [18, 0, 0]),
      board('platte', 'Musterplatte aus Stein', [600, 30, 300], [0, 700, 0], { materialId: 'granit', weightKg: 40 })
    ]
    const screws = [{ id: 's', type: 'wood_screw', diameter: 4, length: 50, quantity: 2, headType: 'countersunk', material: 'steel' }]
    const joint = (a: string, b: string, type = 'screw', fasteners: unknown[] = screws) => ({ id: `${a}~${b}`, type, boardA: a, boardB: b, position: { x: 0, y: 0, z: 0 }, fasteners })
    window.__projectStore.getState().loadProject({
      id: 'regal', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '', updatedAt: '',
      assemblies: [{ id: 'a', name: 'Musterregal', shortName: 'Regal', visible: true, boards,
        joints: [joint('boden', 'links'), joint('boden', 'rechts'), joint('platte', 'links', 'bed', []), joint('platte', 'rechts', 'bed', [])] }],
      assemblySteps: [{ id: 's1', title: 'Korpus', boardIds: ['links', 'rechts', 'boden'] }, { id: 's2', title: 'Platte', boardIds: ['platte'] }]
    })
    const ui = window.__uiStore.getState()
    ui.setWorkspace('assembly'); ui.setAssemblyLevel(2); ui.setAssemblyStep(0)
  })
}

test('a part\'s hand move: its number, name, cut size and way in, its picture at once, its checks as lines', async ({ page }) => {
  await loadShelf(page)
  const panel = page.getByTestId('assembly-panel')
  // from the part's row
  await panel.getByRole('button', { name: /^(Handgriff zeigen|Show the hand move): Regal 3 Musterboden/ }).click()
  const grip = panel.getByTestId('assembly-handgrip')
  await expect(grip).toHaveAttribute('data-kind', 'part')
  const part = grip.getByTestId('assembly-handgrip-part')
  await expect(part.getByTestId('part-ref')).toHaveText('Regal 3')
  await expect(part.getByRole('heading')).toHaveText(/^Regal 3\s*Musterboden \(Eiche, geölt\)$/)
  await expect(part.getByTestId('assembly-handgrip-size')).toHaveText('564 × 300 × 18 mm')
  await expect(part.getByTestId('assembly-handgrip-way')).toHaveText(/^(Von (vorn|oben|links|rechts|hinten)|From (the front|above|the left|the right|the back))$/)
  // its picture is there without a click: what stands, the part in colour, the arrow of its way in
  const map = grip.getByTestId('assembly-handgrip-map')
  await expect(map).toBeVisible()
  const svg = decodeURIComponent((await map.getAttribute('src'))!.replace('data:image/svg+xml;utf8,', ''))
  expect(svg).toMatch(/data-state="current"/)
  expect(svg).toMatch(/data-state="earlier"/)
  expect(svg).toMatch(/<g data-arrow="(front|top|left|right|back)">/)
  // it loads as an image and takes its room
  await expect.poll(() => map.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true)
  await expect.poll(async () => (await map.boundingBox())!.height).toBeGreaterThan(120)
  // the breadcrumbs: the step with its number, the part by its number, on one line
  await expect(page.getByTestId('assembly-levels')).toHaveText(/^(Übersicht›Schritt 1›Regal 3|Overview›Step 1›Regal 3)$/)
  // the picture as the print draws it comes by itself, in the room kept for it (where WebGL draws none, that is said)
  await expect(grip.getByTestId('assembly-handgrip-draw')).toHaveCount(0)
  await expect(grip.getByTestId('assembly-handgrip-picture').or(grip.getByText(/WebGL/))).toBeVisible()
  await expect(grip.getByTestId('assembly-handgrip-3d')).not.toHaveAttribute('data-computing', 'true')

  // the stone top: two people, as a line with its marker, its lead and the part as a chip
  await page.evaluate(() => { const s = window.__uiStore.getState(); s.setAssemblyStep(1); s.setAssemblyLevel(3, { kind: 'part', id: 'platte' }) })
  const checks = grip.getByTestId('assembly-handgrip-checks')
  const crew = checks.locator('[data-kind="crew"]')
  await expect(crew).toHaveAttribute('data-state', 'warning')
  await expect(crew.locator('[data-lead]')).toHaveText(/^(Zwei Personen|Two people):$/)
  await expect(crew.getByTestId('part-ref')).toHaveText('Regal 4')
  await expect(crew).toContainText(/40 kg/)
})

test('a line of fasteners: what it joins as chips, the same picture of where', async ({ page }) => {
  await loadShelf(page)
  const panel = page.getByTestId('assembly-panel')
  await panel.getByTestId('assembly-open-fastener').first().click()
  const grip = panel.getByTestId('assembly-handgrip')
  await expect(grip).toHaveAttribute('data-kind', 'fastener')
  const joins = grip.getByTestId('assembly-handgrip-joins')
  await expect(joins.locator('[data-lead]')).toHaveText(/^(Verbindet|Joins):$/)
  await expect(joins.getByTestId('part-ref')).toHaveText(['Regal 1', 'Regal 2', 'Regal 3'])
  await expect(joins.getByRole('button', { name: 'Regal 1 Musterseite links' })).toBeVisible()
  await expect(grip.getByTestId('assembly-handgrip-map')).toBeVisible()
  // one line, also with a long name beside the step
  expect((await page.getByTestId('assembly-levels').boundingBox())!.height).toBeLessThan(22)
})

test('opening a hand move on a large model leaves no long task on the window\'s thread', async ({ page }) => {
  await page.addInitScript(() => {
    (window as unknown as { __longTasks: { start: number; duration: number }[] }).__longTasks = []
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) (window as unknown as { __longTasks: { start: number; duration: number }[] }).__longTasks.push({ start: e.startTime, duration: e.duration })
    }).observe({ type: 'longtask', buffered: true })
  })
  await bootWithSample(page)
  await page.evaluate((p) => window.__projectStore.getState().loadProject(p), largeKitchen() as unknown)
  await expect.poll(() => page.evaluate(() => window.__projectStore.getState().project.assemblies[0].boards.length)).toBeGreaterThan(150)
  await page.evaluate(() => { const s = window.__uiStore.getState(); s.setWorkspace('assembly'); s.setAssemblyLevel(2); s.setAssemblyStep(30) })
  const panel = page.getByTestId('assembly-panel')
  await expect(panel.getByTestId('assembly-step-state')).not.toHaveAttribute('data-computing', 'true', { timeout: 30_000 })
  await expect(page.getByTestId('assembly-marks-computing')).toHaveCount(0, { timeout: 30_000 })
  await page.waitForTimeout(500)
  const t0 = await page.evaluate(() => performance.now())
  await panel.getByTestId('assembly-open-part').first().click()
  await expect(panel.getByTestId('assembly-handgrip-map')).toBeVisible()
  // the picture as the print draws it is drawn too, by itself
  await expect(panel.getByTestId('assembly-handgrip-3d')).not.toHaveAttribute('data-computing', 'true', { timeout: 15_000 })
  await page.waitForTimeout(800)
  const longest = await page.evaluate((t) => Math.round(Math.max(0, ...(window as unknown as { __longTasks: { start: number; duration: number }[] }).__longTasks.filter((x) => x.start >= t).map((x) => x.duration))), t0)
  console.log(`longest task after opening a hand move: ${longest} ms`)
  expect(longest, 'the longest task after opening a hand move, with both its pictures drawn, ms').toBeLessThan(LONG_TASK_MS)
})
