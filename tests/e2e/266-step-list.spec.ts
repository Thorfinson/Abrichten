import { test, expect, type Page } from '@playwright/test'
import { bootWithSample } from './helpers'

/*
 * The step list of the assembly workspace (decision 0326): steps that follow each other and share a leading part of
 * their titles are a run — its header says that part once, with how many steps it holds, which they are and the worst
 * of their marks; its rows say what differs. A step on its own shows its whole title. No name is cut: it wraps. A run
 * folds to its header, but not the one that holds the shown step; what is folded is kept in no file.
 * Invented data: "Musterschrank", a frame of two posts and a rail put in before them, and blocks, one or two a step.
 */
const LONG = 'Ein eigener Name ohne Trennzeichen, lang genug für drei Zeilen in der schmalen Spalte'
const TITLES = [
  'Sockel',
  'Unterbau: Musterschrank › Musterrahmen, Riegel',
  'Unterbau: Musterschrank › Musterrahmen, Pfosten',
  'Unterbau: Musterschrank › Musterrahmen, Teil 4 (5)',
  'Unterbau: Musterschrank › Musterrahmen, Teil 4 (6)',
  'Sockel (2)',
  'Unterbau: Musterschrank › Musterrahmen, Teil 3',
  'Korpus: Musterregal › Musterboden',
  'Korpus: Musterregal › Musterseite (2)',
  LONG
]

async function loadPlan(page: Page): Promise<void> {
  await bootWithSample(page)
  await page.evaluate((titles) => {
    const board = (id: string, name: string, [w, h, d]: number[], [x, y, z]: number[], extra = {}) => ({
      id, name, width: w, height: h, depth: d, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'fichte', color: '#eeddcc', ...extra
    })
    const screws = [{ id: 's', type: 'wood_screw', diameter: 5, length: 60, quantity: 2, headType: 'countersunk', material: 'steel' }]
    const joint = (a: string, b: string) => ({ id: `${a}~${b}`, type: 'screw', boardA: a, boardB: b, position: { x: 0, y: 0, z: 0 }, fasteners: screws })
    const boards = [
      board('p0', 'Musterpfosten links', [40, 680, 40], [0, 0, 0], { role: 'substructure' }),
      board('p1', 'Musterpfosten rechts', [40, 680, 40], [600, 0, 0], { role: 'substructure' }),
      board('riegel', 'Musterriegel', [560, 40, 40], [40, 640, 0], { role: 'substructure' })
    ]
    for (let i = 0; i < 9; i++) boards.push(board(`k${i}`, `Musterklotz ${i + 1}`, [100, 50, 100], [i * 150, 0, 300]))
    // the rail before its posts: after its step nothing carries it yet, a temporary support (a warning in the list)
    const parts = [['k0'], ['riegel'], ['p0', 'p1'], ['k1'], ['k2'], ['k3'], ['k4'], ['k5'], ['k6', 'k7'], ['k8']]
    window.__projectStore.getState().loadProject({
      id: 'muster', name: 'Musterschrank', displayUnit: 'mm', language: 'de', createdAt: '', updatedAt: '',
      assemblies: [{ id: 'a', name: 'Musterschrank', shortName: 'Schrank', visible: true, boards, joints: [joint('riegel', 'p0'), joint('riegel', 'p1')] }],
      assemblySteps: titles.map((title, i) => ({ id: `st-${i}`, title, boardIds: parts[i] }))
    })
    window.__uiStore.getState().setWorkspace('assembly')
    window.__uiStore.getState().setAssemblyLevel(2)
  }, TITLES)
  await expect(page.getByTestId('assembly-step-row')).toHaveCount(TITLES.length)
}

/** The texts the list cuts, as the review counted them: an element with text of its own that hides what overflows it */
const cutTexts = (page: Page) => page.getByTestId('assembly-step-list').evaluate((list) =>
  [...list.querySelectorAll<HTMLElement>('*')]
    .filter((el) => [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim()))
    .filter((el) => { const cs = getComputedStyle(el); return (cs.textOverflow === 'ellipsis' || cs.overflow === 'hidden') && el.scrollWidth > el.clientWidth + 1 })
    .map((el) => el.textContent!.trim()))

test('steps that share a leading part are a run: its header says it once, its rows what differs, and no name is cut', async ({ page }) => {
  await loadPlan(page)
  const list = page.getByTestId('assembly-step-list')
  const rows = list.getByTestId('assembly-step-row')
  const name = (n: number) => list.locator(`[data-testid="assembly-step-row"][data-step="${n}"] [data-step-name]`)

  // two runs: steps 2–5 of one path, steps 8–9 of another; the others stand on their own
  const runs = list.getByTestId('assembly-step-run')
  await expect(runs).toHaveCount(2)
  await expect(runs.nth(0)).toHaveAttribute('data-lead', 'Unterbau: Musterschrank › ')
  await expect(runs.nth(1)).toHaveAttribute('data-lead', 'Korpus: Musterregal › ')
  const head = runs.nth(0).getByTestId('assembly-step-run-head')
  // the shared part once, without its closing separator, its kind told apart; how many steps, and which
  await expect(head).toContainText('Unterbau: Musterschrank')
  await expect(head.locator('[data-part="kind"]')).toHaveText('Unterbau:')
  await expect(head.getByTestId('assembly-step-run-range')).toHaveText(/^4 (Schritte|steps) · 2–5$/)
  await expect(runs.nth(1).getByTestId('assembly-step-run-range')).toHaveText(/^2 (Schritte|steps) · 8–9$/)
  await expect(runs.nth(0).getByTestId('assembly-step-row')).toHaveCount(4)

  // a row of a run says only what differs; the whole title is its tooltip
  await expect(name(2)).toHaveText('Musterrahmen, Riegel')
  await expect(name(4)).toHaveText('Musterrahmen, Teil 4 (5)')
  await expect(name(5)).toHaveText('Musterrahmen, Teil 4 (6)')
  await expect(name(9)).toHaveText('Musterseite (2)')
  await expect(rows.nth(3)).toHaveAttribute('title', TITLES[3])
  // a step on its own shows its whole title, the kind before ": " in the muted colour
  await expect(name(1)).toHaveText('Sockel')
  await expect(name(6)).toHaveText('Sockel (2)')
  await expect(name(7)).toHaveText(TITLES[6])
  await expect(name(7).locator('[data-part="kind"]')).toHaveText('Unterbau:')
  expect(await name(7).locator('[data-part="kind"]').evaluate((el) => getComputedStyle(el).color))
    .not.toBe(await name(7).evaluate((el) => getComputedStyle(el).color))
  // the list's own order and numbers stay: every step once, 1 to 10
  expect(await rows.evaluateAll((els) => els.map((el) => el.getAttribute('data-step')))).toEqual(TITLES.map((_, i) => String(i + 1)))

  // nothing is cut: a name that does not fit wraps, inside its row and inside the column
  expect(await cutTexts(page)).toEqual([])
  await expect(name(10)).toHaveText(LONG)
  const column = (await list.boundingBox())!
  for (const n of [4, 7, 10]) {
    const box = (await name(n).boundingBox())!
    expect(box.x + box.width, `the name of step ${n} ends inside the column`).toBeLessThanOrEqual(column.x + column.width)
    expect(await name(n).evaluate((el) => el.scrollWidth <= el.clientWidth), `the name of step ${n} is whole`).toBe(true)
  }
  expect((await name(10).boundingBox())!.height, 'a long name takes more than one line').toBeGreaterThan(2 * (await name(1).boundingBox())!.height - 1)

  // the worst mark of a run's steps on its header: the rail's temporary support, a warning, in one of its four steps
  await expect(page.getByTestId('assembly-marks-computing')).toHaveCount(0, { timeout: 30_000 })
  await expect(list.locator('[data-testid="assembly-step-row"][data-step="2"]').getByTestId('assembly-step-mark')).toHaveAttribute('data-marks', 'support')
  const runMark = runs.nth(0).getByTestId('assembly-run-mark')
  await expect(runMark).toHaveAttribute('data-marks', 'support')
  await expect(runMark).toHaveAttribute('title', /(In 1 dieser Schritte|In 1 of these steps): /)
  await expect(runs.nth(1).getByTestId('assembly-run-mark')).toHaveCount(0)

  // renaming a step regroups the list: step 3 with a name of its own splits its run — step 2 stands alone, 4–5 go on
  await page.evaluate(() => window.__projectStore.getState().updateAssemblyStep('st-2', { title: 'Hier zuerst ausrichten' }))
  await expect(runs).toHaveCount(2)
  await expect(runs.nth(0).getByTestId('assembly-step-run-range')).toHaveText(/^2 (Schritte|steps) · 4–5$/)
  await expect(name(2)).toHaveText(TITLES[1])
  await expect(name(3)).toHaveText('Hier zuerst ausrichten')
  await expect(name(4)).toHaveText('Musterrahmen, Teil 4 (5)')
  expect(await cutTexts(page)).toEqual([])
})

test('a run folds to its header, the run of the shown step stays open, and folding is kept in no file', async ({ page }) => {
  await loadPlan(page)
  const list = page.getByTestId('assembly-step-list')
  const rows = list.getByTestId('assembly-step-row')
  const runs = list.getByTestId('assembly-step-run')
  const head = (i: number) => runs.nth(i).getByTestId('assembly-step-run-head')
  await expect(page.getByTestId('assembly-marks-computing')).toHaveCount(0, { timeout: 30_000 })
  const project = await page.evaluate(() => JSON.stringify(window.__projectStore.getState().project))
  const stored = await page.evaluate(() => Object.keys(localStorage).sort())

  // step 1 is shown: both runs are open and fold
  await expect(head(0)).toHaveAttribute('aria-expanded', 'true')
  await head(0).click()
  await expect(head(0)).toHaveAttribute('aria-expanded', 'false')
  await expect(rows).toHaveCount(TITLES.length - 4)
  // folded, the header still says how many steps, which, and their worst mark
  await expect(runs.nth(0).getByTestId('assembly-step-run-range')).toHaveText(/^4 (Schritte|steps) · 2–5$/)
  await expect(runs.nth(0).getByTestId('assembly-run-mark')).toHaveAttribute('data-marks', 'support')
  await head(1).click()
  await expect(rows).toHaveCount(TITLES.length - 6)
  await head(1).click()
  await expect(head(1)).toHaveAttribute('aria-expanded', 'true')
  await expect(rows).toHaveCount(TITLES.length - 4)

  // a step of the folded run shown from elsewhere (the timeline): its run opens, and stays open while it holds it
  await page.getByTestId('assembly-timeline-step').nth(3).click()
  await expect(head(0)).toHaveAttribute('aria-expanded', 'true')
  await expect(rows).toHaveCount(TITLES.length)
  await expect(list.locator('[data-testid="assembly-step-row"][data-step="4"]')).toHaveAttribute('aria-current', 'step')
  await expect(head(0)).toHaveAttribute('aria-disabled', 'true')
  // a click all the same (the header says it is disabled; Playwright would wait for it): it does not fold
  await head(0).click({ force: true })
  await expect(head(0)).toHaveAttribute('aria-expanded', 'true')
  await expect(rows).toHaveCount(TITLES.length)
  // shown another step outside it, it folds again when asked; it did not fold by itself
  await rows.nth(0).click()
  await expect(head(0)).toHaveAttribute('aria-expanded', 'true')
  await expect(head(0)).not.toHaveAttribute('aria-disabled', 'true')
  await head(0).click()
  await expect(head(0)).toHaveAttribute('aria-expanded', 'false')

  // a view preference of the session: not in the project, not in the browser's storage, and gone with another project
  expect(await page.evaluate(() => JSON.stringify(window.__projectStore.getState().project))).toBe(project)
  expect(await page.evaluate(() => Object.keys(localStorage).sort())).toEqual(stored)
  expect(await page.evaluate(() => window.__uiStore.getState().foldedStepRuns)).toEqual(['st-1'])
  await page.evaluate(() => {
    const p = window.__projectStore.getState().project
    window.__projectStore.getState().loadProject({ ...p, id: 'muster-2' })
  })
  await expect.poll(() => page.evaluate(() => window.__uiStore.getState().foldedStepRuns)).toEqual([])
})
