import { test, expect, type Page } from '@playwright/test'
import { bootWithSample } from './helpers'

/*
 * The frame of the assembly workspace (decision 0291): the step timeline numbers its pills — every tenth of 75 here,
 * the first, the last and the shown one —, marks the shown step and colours a step with a mark in its state's colour,
 * the same as the step list; wider than the canvas it scrolls and keeps its ‹ › buttons. A step's name keeps its end in
 * the band, on its one line; the list says it whole, without the part its run shares (decision 0326,
 * 266-step-list.spec.ts). One word leaves either workspace (decision 0292).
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
      { id: 'st-r', title: 'Unterkonstruktion: Musterküche › Musterrahmen, Riegel', boardIds: ['riegel'] },
      { id: 'st-p', title: 'Unterkonstruktion: Musterküche › Musterrahmen, Pfosten', boardIds: ['p0', 'p1'] }
    ]
    for (let i = 0; steps.length < n; i++) {
      boards.push(board(`k${i}`, `Klotz ${i + 1}`, [100, 50, 100], [(i % 10) * 150, 0, 300 + Math.floor(i / 10) * 150]))
      steps.push({ id: `st-${i}`, title: `Unterkonstruktion: Musterküche › Musterrahmen, Feld ${i + 1}`, boardIds: [`k${i}`] })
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

test('the timeline numbers its pills, marks the shown step, colours a step with a mark, and scrolls rather than clip its buttons', async ({ page }) => {
  await loadRow(page)
  const timeline = page.getByTestId('assembly-timeline')
  const pills = timeline.getByTestId('assembly-timeline-step')
  await expect(pills).toHaveCount(STEPS)
  // the numbers: every tenth, the first, the last and the shown one; the other pills carry none
  const numbered = async (): Promise<number[]> => (await pills.allTextContents()).flatMap((text, i) => (text.trim() ? [i + 1] : []))
  expect(await numbered()).toEqual([1, 10, 20, 30, 40, 50, 60, 70, 75])
  for (const [i, text] of (await pills.allTextContents()).entries()) if (text.trim()) expect(text.trim()).toBe(String(i + 1))
  // the shown step: marked as such, taller than the others
  await expect(pills.nth(0)).toHaveAttribute('aria-current', 'step')
  await expect(timeline.locator('[aria-current="step"]')).toHaveCount(1)
  expect((await pills.nth(0).boundingBox())!.height).toBeGreaterThan((await pills.nth(3).boundingBox())!.height)

  // a step with a mark in its state's colour, the same as the step list once the checks of every step are there
  await expect(page.getByTestId('assembly-marks-computing')).toHaveCount(0, { timeout: 30_000 })
  await expect(timeline).not.toHaveAttribute('data-computing', 'true')
  const list = page.getByTestId('assembly-step-list')
  await expect(list.getByTestId('assembly-step-mark').first()).toHaveAttribute('data-marks', /support/)
  await expect(pills.nth(0)).toHaveAttribute('data-state', 'warning')
  await expect.poll(() => pills.nth(0).evaluate((el) => getComputedStyle(el).backgroundColor)).toBe('rgb(245, 158, 11)')
  // the rows of the steps, not the header of their run (decision 0326)
  const marked = await list.getByTestId('assembly-step-row').evaluateAll((rows) => rows.map((row) => !!row.querySelector('[data-testid="assembly-step-mark"]')))
  expect(await pills.evaluateAll((els) => els.map((el) => el.hasAttribute('data-state')))).toEqual(marked)
  // a step without a mark is neutral: no state colour
  expect(await pills.nth(5).getAttribute('data-state')).toBe(null)

  // another step: the mark moves, its number shows, the band says it
  await pills.nth(19).click()
  await expect(pills.nth(19)).toHaveAttribute('aria-current', 'step')
  await expect(page.getByTestId('assembly-band')).toContainText(/(Schritt|Step) 20 (von|of) 75/)
  await page.evaluate(() => window.__uiStore.getState().setAssemblyStep(32))
  await expect(pills.nth(32)).toHaveAttribute('aria-current', 'step')
  expect(await numbered()).toEqual([1, 10, 20, 30, 33, 40, 50, 60, 70, 75])

  // a narrow window: the strip scrolls, the ‹ › buttons stay whole inside the canvas, the shown step stays in sight
  await page.setViewportSize({ width: 1024, height: 768 })
  const strip = timeline.getByTestId('assembly-timeline-steps')
  await expect.poll(() => strip.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true)
  const main = (await page.locator('main').boundingBox())!
  for (const button of [timeline.getByTestId('assembly-timeline-prev'), timeline.getByTestId('assembly-timeline-next')]) {
    await expect(button).toBeVisible()
    const box = (await button.boundingBox())!
    expect(box.x).toBeGreaterThanOrEqual(main.x)
    expect(box.x + box.width).toBeLessThanOrEqual(main.x + main.width)
  }
  const inSight = async (i: number): Promise<boolean> => {
    const [s, p] = [(await strip.boundingBox())!, (await pills.nth(i).boundingBox())!]
    return p.x >= s.x - 1 && p.x + p.width <= s.x + s.width + 1
  }
  await page.evaluate(() => window.__uiStore.getState().setAssemblyStep(74))
  await expect.poll(() => inSight(74)).toBe(true)
  await timeline.getByTestId('assembly-timeline-prev').click()
  await expect(pills.nth(73)).toHaveAttribute('aria-current', 'step')
  await page.evaluate(() => window.__uiStore.getState().setAssemblyStep(0))
  await expect.poll(() => inSight(0)).toBe(true)
})

test('a step\'s name is whole in the list, without the part its run shares, and keeps its end in the band', async ({ page }) => {
  await loadRow(page)
  const list = page.getByTestId('assembly-step-list')
  // the part that tells the steps apart is shown whole; the path they share is said once, by their run's header, and no
  // head is cut with "…" any more (decision 0326, in part superseding 0291); the whole name is the row's tooltip
  await expect(list.getByTestId('assembly-step-run')).toHaveCount(1)
  await expect(list.getByTestId('assembly-step-run-head')).toContainText('Unterkonstruktion: Musterküche')
  for (const n of [1, 2, 12]) {
    const name = list.locator(`[data-step-name="Unterkonstruktion: Musterküche › Musterrahmen, Feld ${n}"]`)
    await expect(name).toHaveText(`Musterrahmen, Feld ${n}`)
    await expect(list.getByTestId('assembly-step-row').nth(n + 1)).toHaveAttribute('title', `Unterkonstruktion: Musterküche › Musterrahmen, Feld ${n}`)
    expect(await name.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
    await expect(name.locator('[data-part="head"]')).toHaveCount(0)
  }
  // the band has one line: there the end stays and the head gives way
  await page.evaluate(() => window.__uiStore.getState().setAssemblyStep(5))
  const band = page.getByTestId('assembly-band')
  await expect(band.locator('[data-part="tail"]')).toHaveText('Feld 4')
})

test('one word leaves the assembly and the manufacturing workspace', async ({ page }) => {
  await loadRow(page)
  const band = page.getByTestId('assembly-band')
  const word = (await band.getByRole('button').textContent())!.trim()
  expect(word).toMatch(/^(Verlassen|Exit)$/)
  await page.evaluate(() => window.__uiStore.getState().setWorkspace('manufacturing'))
  // (the manufacturing band also holds the way to the release gate, decision 0329: its leave button by its name)
  await expect(page.getByTestId('manufacturing-band').getByRole('button', { name: word, exact: true })).toBeVisible()
})
