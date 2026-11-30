import { test, expect, type Page } from '@playwright/test'
import { bootWithSample } from './helpers'
import { musterregal } from './step-order-fixture'

/*
 * What a suggestion did is said in one line after it is applied, against the plan it replaced (decision 0337), and the
 * plan is marked as a suggestion in the same undo step (decision 0338). Before, a suggestion replaced a plan without a
 * word, and that an order was only proposed could be said by a note on every step alone. Invented data: the frame
 * "Musterregal" (step-order-fixture.ts).
 */
type Step = { id: string; title: string; boardIds: string[] }

async function load(page: Page): Promise<string[]> {
  await bootWithSample(page)
  const project = musterregal({ grade: 'unknown' })
  await page.evaluate((p) => {
    window.__projectStore.getState().loadProject(p)
    window.__uiStore.getState().setWorkspace('assembly')
  }, project as never)
  return (project.assemblies as { boards: { id: string }[] }[]).flatMap((a) => a.boards.map((b) => b.id))
}
const plan = (page: Page): Promise<{ steps: Step[]; state: string | undefined }> => page.evaluate(() => {
  const p = window.__projectStore.getState().project
  return { steps: (p.assemblySteps ?? []).map((s: Step) => ({ id: s.id, title: s.title, boardIds: s.boardIds })), state: p.assemblyOrderState }
})
/** "Suggest an order" belongs to the whole plan, so it stands in the overview (level 1, decision 0324), not at a step */
const suggest = async (page: Page): Promise<void> => {
  await page.evaluate(() => window.__uiStore.getState().setAssemblyLevel(1))
  await page.getByTestId('assembly-panel').getByRole('button', { name: /^(Reihenfolge vorschlagen|Suggest an order)$/ }).click()
}

test('the first suggestion says how many steps it has, and marks the order as a suggestion', async ({ page }) => {
  await load(page)
  expect((await plan(page)).state).toBeUndefined()
  await suggest(page)
  await expect(page.getByTestId('app-toast')).toHaveText(/^(Vorschlag|Suggestion): 16 (Schritte|steps) · 0 (mit Stütze|with a support)$/, { timeout: 20_000 })
  const got = await plan(page)
  expect(got.steps).toHaveLength(16)
  expect(got.state).toBe('suggested')
  // one undo takes the steps and the mark back
  await page.evaluate(() => window.__projectStore.temporal.getState().undo())
  expect(await plan(page)).toEqual({ steps: [], state: undefined })
})

test('a suggestion that replaces a plan says both, and undo gives the plan back as it was', async ({ page }) => {
  const ids = await load(page)
  // a plan by hand: the plinth covers first, on nothing, then everything else
  const covers = ['blendeL', 'blendeR']
  await page.evaluate((steps) => window.__projectStore.getState().setAssemblySteps(steps), [
    { id: 'hand1', title: 'Blenden zuerst', boardIds: covers },
    { id: 'hand2', title: 'Der Rest', boardIds: ids.filter((id) => !covers.includes(id)) }
  ])
  const before = await plan(page)
  expect(before.state).toBeUndefined()
  // its checks are worked out in the background: the step list marks the step that needs a support
  const list = page.getByTestId('assembly-step-list')
  await expect.poll(() => list.getByTestId('assembly-step-mark').count(), { timeout: 20_000 }).toBeGreaterThan(0)
  await expect(list.getByTestId('assembly-step-mark').first()).toHaveAttribute('data-marks', /support/)

  await suggest(page)
  await expect(page.getByTestId('app-toast')).toHaveText(
    /^(Vorschlag|Suggestion): 16 (Schritte|steps) · 0 (mit Stütze|with a support) · (vorher|before) 2 (Schritte|steps) · 1 (mit Stütze|with a support)$/, { timeout: 20_000 })
  const got = await plan(page)
  expect(got.steps).toHaveLength(16)
  expect(got.state).toBe('suggested')
  // it never blocks: the window goes on at once, and one undo takes the suggestion back
  await page.evaluate(() => window.__projectStore.temporal.getState().undo())
  expect(await plan(page)).toEqual(before)
})
