import { test, expect, type Page } from '@playwright/test'
import { bootWithSample } from './helpers'
import { musterregal } from './step-order-fixture'

/*
 * "Suggest an order" in the window (decisions 0336, 0337): the order keeps a kind of work together and comes back to an
 * earlier kind only for a part that could not go in before, it is the same whatever the strength class of the timber,
 * and a step of a group that comes in parts says which of the group's parts it installs instead of counting. Before,
 * the order of this frame went to the plinth four times, was another one once the timber had a class, and named its
 * steps "Sockel (2)", "Sockel (3)", "Sockel (4)". Invented data: the frame "Musterregal" (step-order-fixture.ts).
 */
type Step = { title: string; boardIds: string[] }

async function load(page: Page, grade: string): Promise<void> {
  await bootWithSample(page)
  await page.evaluate((project) => {
    window.__projectStore.getState().loadProject(project)
    window.__uiStore.getState().setWorkspace('assembly')
  }, musterregal({ grade }) as never)
}
const steps = (page: Page): Promise<Step[]> => page.evaluate(() => (window.__projectStore.getState().project.assemblySteps ?? []).map((s: Step) => ({ title: s.title, boardIds: s.boardIds })))

/** The suggested order is worked out in the background: the steps once it is taken */
async function suggest(page: Page): Promise<Step[]> {
  await page.getByTestId('assembly-panel').getByRole('button', { name: /^(Reihenfolge vorschlagen|Suggest an order)$/ }).click()
  await expect.poll(async () => (await steps(page)).length, { timeout: 20_000 }).toBeGreaterThan(0)
  return steps(page)
}
/** The kind of work of a step, by the first of its parts (the fixture's ids say it) */
const kindOf = (s: Step): string => {
  const id = s.boardIds[0]
  if (/^(fuss|blende)/.test(id)) return 'plinth'
  if (/^(pfosten|schwelle|riegel|traeger|anschlag)/.test(id)) return 'substructure'
  if (id === 'rueckwand') return 'back'
  if (/^(boden|seite)/.test(id)) return 'carcass'
  if (id === 'platte') return 'worktop'
  if (/^kasten/.test(id)) return 'drawer'
  return 'fronts'
}

test('the suggested order keeps a kind of work together, and its steps say which', async ({ page }) => {
  await load(page, 'unknown')
  const got = await suggest(page)
  expect(got.map(kindOf)).toEqual(['plinth', 'substructure', 'substructure', 'substructure', 'plinth', 'back', 'carcass', 'carcass', 'carcass',
    'plinth', 'substructure', 'worktop', 'drawer', 'fronts'])
  const at = (id: string): number => got.findIndex((s) => s.boardIds.includes(id))
  // the frame goes up in one go, then both plinth covers in one step
  expect(got[at('blendeL')].boardIds).toEqual(['blendeL', 'blendeR'])
  expect(at('blendeL')).toBeGreaterThan(at('traegerA'))
  // what carries a part comes before it: a post after its pad, the batten after the bottom it lies on
  expect(at('pfosten0h')).toBeGreaterThan(at('fuss0h'))
  expect(at('anschlag')).toBeGreaterThan(at('boden0'))
  // no step is counted, no two are named alike; the three steps of the plinth say which
  const titles = got.map((s) => s.title)
  expect(titles.filter((t) => /\(\d+\)$/.test(t))).toEqual([])
  expect(new Set(titles).size).toBe(titles.length)
  expect(titles.filter((_, i) => kindOf(got[i]) === 'plinth')).toEqual([
    expect.stringMatching(/^(Sockel|Plinth): Stellfuß$/),
    expect.stringMatching(/^(Sockel|Plinth): Sockelblende – /),
    expect.stringMatching(/^(Sockel|Plinth): \S+ \d+ Stellfuß$/)
  ])
  // the kind and the path lead: the three bays of the frame begin alike
  expect(titles.slice(1, 4)).toEqual([1, 2, 3].map((n) => expect.stringMatching(new RegExp(`^(Unterkonstruktion|Substructure): Musterregal › Musterrahmen, (Feld|bay) ${n} – `))))
  // the step list shows them
  await expect(page.getByTestId('assembly-step-list')).toContainText('Sockelblende')
  // one undo takes the suggestion back
  await page.evaluate(() => window.__projectStore.temporal.getState().undo())
  expect(await steps(page)).toEqual([])
})

test('the same frame with graded timber gets the same order', async ({ page }) => {
  await load(page, 'unknown')
  const ungraded = await suggest(page)
  await load(page, 'C24')
  const graded = await suggest(page)
  expect(graded).toEqual(ungraded)
})
