import { test, expect, type Page } from '@playwright/test'
import { bootWithSample } from './helpers'
import { boardFirstSteps, musterbock, SECOND_BATTENS } from './order-carriers-fixture'

/*
 * Carriers before what rests on them (decision 0339), in the window. "Suggest an order" never installs a part after a
 * part that rests on it, and the two battens of a glued beam go in one step. A plan that does install a part after
 * what rests on it says so: the overview names the parts, the step that lays the board on a batten that is not there
 * does not read "is carried and does not tip", and the result of a suggestion counts them. Before, the second battens under a
 * board were suggested after the board — the statics has them hang on it — and the board's step read "stands on its
 * own". Invented data: the trestle "Musterbock" (order-carriers-fixture.ts).
 */
type Step = { title: string; boardIds: string[] }

async function load(page: Page, grade = 'unknown'): Promise<void> {
  await bootWithSample(page)
  await page.evaluate((project) => {
    window.__projectStore.getState().loadProject(project)
    window.__uiStore.getState().setWorkspace('assembly')
  }, musterbock({ grade }) as never)
}
const steps = (page: Page): Promise<Step[]> => page.evaluate(() => (window.__projectStore.getState().project.assemblySteps ?? []).map((s: Step) => ({ title: s.title, boardIds: s.boardIds })))
const overview = (page: Page) => page.evaluate(() => window.__uiStore.getState().setAssemblyLevel(1))
/** "Suggest an order" belongs to the whole plan: it stands in the overview, and where there are no steps yet */
const suggest = async (page: Page): Promise<void> => {
  await overview(page)
  await page.getByTestId('assembly-panel').getByRole('button', { name: /^(Reihenfolge vorschlagen|Suggest an order)$/ }).click()
}

test('the suggested order puts every batten under the board before it and the glued beam in one step, graded or not', async ({ page }) => {
  for (const grade of ['unknown', 'C24']) {
    await load(page, grade)
    await suggest(page)
    // nothing after what rests on it on either side: the line says steps and supports only
    await expect(page.getByTestId('app-toast')).toHaveText(/^(Vorschlag|Suggestion): 3 (Schritte|steps) · 0 (mit Stütze|with a support)$/, { timeout: 20_000 })
    const got = await steps(page)
    expect(got.map((s) => s.boardIds)).toEqual([
      ['pfostenHL', 'pfostenHR', 'pfostenVL', 'pfostenVR', 'riegelH', 'riegelV', 'traegerA', 'traegerB', 'klotz', 'querA'],
      // the batten that is only screwed beside the cross beam waits for the screws it would hide
      ['querB'],
      ['platte']
    ])
    await overview(page)
    await expect(page.getByTestId('assembly-overview')).toBeVisible()
    await expect(page.getByTestId('assembly-after-load')).toHaveCount(0)
  }
})

test('a plan with the board before its battens says so: in the overview, at the step of the board, and in the result of a suggestion', async ({ page }) => {
  await load(page)
  await page.evaluate((plan) => window.__projectStore.getState().setAssemblySteps(plan), boardFirstSteps())
  await overview(page)
  const panel = page.getByTestId('assembly-panel')
  // the overview names the parts that come after what rests on them, once, as chips
  const late = panel.getByTestId('assembly-after-load')
  await expect(late).toHaveCount(1)
  await expect(late).toHaveAttribute('data-count', String(SECOND_BATTENS.length))
  await expect(late.locator('[data-lead]')).toHaveText(/^(Kommt nach dem, was darauf liegt|Comes after what rests on it):$/)
  await expect(late.getByTestId('step-line')).toHaveAttribute('data-state', 'critical')
  await expect(late.getByTestId('part-ref')).toHaveCount(2)
  // the step that lays the board is marked as one that does not stand as planned, and only that one: in the step list
  // (the third step is marked for the batten the board shuts out) and by the overview's chip
  const marks = page.getByTestId('assembly-step-list').getByTestId('assembly-step-mark')
  await expect.poll(() => marks.count(), { timeout: 30_000 }).toBe(2)
  await expect(marks.first()).toHaveAttribute('data-marks', /support/)
  await expect(marks.nth(1)).toHaveAttribute('data-marks', /insert/)
  await expect(marks.nth(1)).not.toHaveAttribute('data-marks', /support/)
  const support = panel.locator('[data-testid="assembly-overview-filter"][data-filter="support"]')
  await expect(support).toHaveAttribute('data-count', '1', { timeout: 30_000 })
  await support.click()
  const rows = panel.getByTestId('assembly-overview-step')
  expect(await rows.evaluateAll((els) => els.map((e) => Number(e.getAttribute('data-step')) + 1))).toEqual([2])
  await expect(panel.getByTestId('assembly-overview-about').locator('[data-lead]')).toHaveText(/^(Liegt auf etwas, das noch fehlt|Rests on what is not there yet):$/)
  // at the step: what the board is laid on and when that comes, not "is carried and does not tip"
  const LAID = /liegt auf .+, noch nicht eingebaut \(bis Schritt 3\)|rests on .+, not installed yet \(until step 3\)/
  await rows.first().click()
  await expect(page.getByTestId('assembly-levels')).toHaveAttribute('data-level', '2')
  await expect(panel).toContainText(LAID)
  await expect(panel).not.toContainText(/kippt nicht|does not tip/)
  // it is said at the step that lays the board: not at the step before, and not again at the step that brings the battens
  for (const step of [0, 2]) {
    await page.evaluate((i) => window.__uiStore.getState().setAssemblyStep(i), step)
    await expect(panel).toContainText(new RegExp(`${step + 1} / 3 `))
    await expect(panel).not.toContainText(LAID)
  }

  // a suggestion says both sides, as it says the parts that cannot be put in
  await suggest(page)
  await expect(page.getByTestId('app-toast')).toHaveText(new RegExp('^(Vorschlag|Suggestion): 3 (Schritte|steps) · 0 (mit Stütze|with a support) · 0 (Teile ohne geraden Weg hinein|parts without a straight way in)'
    + ' · 0 (Teile nach dem, was auf ihnen liegt|parts after what rests on them) · (vorher|before) 3 (Schritte|steps) · 1 (mit Stütze|with a support)'
    + ' · 1 (Teil ohne geraden Weg hinein|part without a straight way in) · 2 (Teile nach dem, was auf ihnen liegt|parts after what rests on them)$'), { timeout: 20_000 })
  await overview(page)
  await expect(panel.getByTestId('assembly-overview')).toBeVisible()
  await expect(late).toHaveCount(0)
})
