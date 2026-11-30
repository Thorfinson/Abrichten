import { test, expect, type Page } from '@playwright/test'
import { bootWithSample } from './helpers'

/*
 * The parts of a step (decision 0292): no picker per row; rows are checked and moved to another step with one action,
 * a row's menu moves its one part, and "Split" takes the checked rows. Deleting a step is the last button of its row
 * and asks twice; Esc or leaving the button takes the question back. The paging hint stands once, in the band. Invented
 * data: a shelf "Musterregal".
 */
async function loadShelf(page: Page): Promise<void> {
  await bootWithSample(page)
  await page.evaluate(() => {
    const board = (id: string, name: string, [w, h, d]: number[], [x, y, z]: number[]) => ({
      id, name, width: w, height: h, depth: d, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', color: '#eeddcc', role: 'carcass'
    })
    const boards = [
      board('links', 'Seite links', [18, 720, 300], [0, 0, 0]), board('rechts', 'Seite rechts', [18, 720, 300], [582, 0, 0]),
      board('boden', 'Boden', [564, 18, 300], [18, 0, 0]), board('deckel', 'Deckel', [564, 18, 300], [18, 702, 0]),
      board('fach', 'Fachboden', [564, 18, 300], [18, 350, 0]), board('rueck', 'Rückwand', [600, 720, 8], [0, 0, -8])
    ]
    window.__projectStore.getState().loadProject({
      id: 'regal', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '', updatedAt: '',
      assemblies: [{ id: 'a', name: 'Musterregal', shortName: 'Regal', visible: true, boards, joints: [] }],
      assemblySteps: [{ id: 's1', title: 'Korpus', boardIds: ['links', 'rechts', 'boden', 'deckel', 'fach'] }, { id: 's2', title: 'Rückwand', boardIds: ['rueck'] }]
    })
    window.__uiStore.getState().setWorkspace('assembly')
    window.__uiStore.getState().setAssemblyLevel(2)
    // a row's menu, split and delete are planning tools: shown with the step's "Edit" (decision 0324)
    window.__uiStore.getState().setAssemblyEdit(true)
  })
}
const steps = (page: Page) => page.evaluate(() => (window.__projectStore.getState().project.assemblySteps ?? []).map((s: { id: string; boardIds: string[] }) => [s.id, s.boardIds]))

test('the parts of a step: checked rows move with one action, a row\'s menu moves one part, split takes the checked rows', async ({ page }) => {
  await loadShelf(page)
  const panel = page.getByTestId('assembly-panel')
  const parts = panel.getByTestId('assembly-step-parts')
  await expect(parts.locator('> li')).toHaveCount(5)
  // no picker in every row: nothing to move to a step until rows are checked
  await expect(panel.getByRole('combobox', { name: /In Schritt verschieben|Move .*to step/ })).toHaveCount(0)
  await expect(panel.getByTestId('assembly-parts-bulk')).toHaveCount(0)

  // two rows checked, one action moves both
  await parts.getByRole('checkbox', { name: / Deckel$/ }).check()
  await parts.getByRole('checkbox', { name: / Fachboden$/ }).check()
  await expect(panel.getByTestId('assembly-parts-checked')).toHaveText(/^2 (angekreuzt|checked)$/)
  await expect(panel.getByTestId('assembly-parts-check-all')).toHaveJSProperty('indeterminate', true)
  await panel.getByTestId('assembly-parts-move').selectOption('s2')
  expect(await steps(page)).toEqual([['s1', ['links', 'rechts', 'boden']], ['s2', ['rueck', 'deckel', 'fach']]])
  await expect(parts.locator('> li')).toHaveCount(3)
  await expect(panel.getByTestId('assembly-parts-bulk')).toHaveCount(0)
  // one undo step
  await page.evaluate(() => window.__projectStore.temporal.getState().undo())
  expect(await steps(page)).toEqual([['s1', ['links', 'rechts', 'boden', 'deckel', 'fach']], ['s2', ['rueck']]])
  await page.evaluate(() => window.__projectStore.temporal.getState().redo())
  await expect(parts.locator('> li')).toHaveCount(3)

  // one part through its row's menu: out of every step
  await parts.getByRole('button', { name: /(Mehr zu|More for) .* Boden$/ }).click()
  const one = panel.getByRole('combobox', { name: /(In Schritt verschieben|Move to step): .* Boden$/ })
  await expect(one).toBeFocused()
  await one.selectOption('__unplanned')
  expect(await steps(page)).toEqual([['s1', ['links', 'rechts']], ['s2', ['rueck', 'deckel', 'fach']]])
  await expect(panel.getByTestId('assembly-unplanned')).toContainText(/1 (Teil noch nicht eingeplant|part not planned yet)/)
  // the menu closes with Esc without leaving the step
  await parts.getByRole('button', { name: /(Mehr zu|More for) .* Seite links$/ }).click()
  await page.keyboard.press('Escape')
  await expect(panel.getByTestId('assembly-part-menu-body')).toHaveCount(0)
  expect(await page.evaluate(() => window.__uiStore.getState().assemblyLevel)).toBe(2)

  // split takes the checked row: a new step right after this one
  await expect(panel.getByTestId('assembly-split')).toBeDisabled()
  await parts.getByRole('checkbox', { name: / Seite rechts$/ }).check()
  await expect(panel.getByTestId('assembly-split')).toBeEnabled()
  await panel.getByTestId('assembly-split').click()
  const now = await steps(page)
  expect(now).toHaveLength(3)
  expect(now[0]).toEqual(['s1', ['links']])
  expect(now[1][1]).toEqual(['rechts'])
  expect(now[2]).toEqual(['s2', ['rueck', 'deckel', 'fach']])
})

test('deleting a step is the last of its row and asks twice; Esc or leaving it takes the question back', async ({ page }) => {
  await loadShelf(page)
  const panel = page.getByTestId('assembly-panel')
  const remove = panel.getByTestId('assembly-remove-step')
  const confirm = panel.getByTestId('assembly-remove-step-confirm')
  // the last button of the step's row, not a red one
  expect(await remove.evaluate((el) => el === el.parentElement!.lastElementChild)).toBe(true)
  expect(await remove.evaluate((el) => getComputedStyle(el).color)).not.toBe('rgb(239, 68, 68)')

  // the first click only asks
  await remove.click()
  await expect(confirm).toBeFocused()
  await expect(confirm).toHaveText(/^(Wirklich löschen|Really delete)$/)
  expect(await steps(page)).toHaveLength(2)
  // Esc takes the question back and stays on the step
  await page.keyboard.press('Escape')
  await expect(confirm).toHaveCount(0)
  await expect(remove).toBeVisible()
  expect(await page.evaluate(() => window.__uiStore.getState().assemblyLevel)).toBe(2)
  // so does going elsewhere
  await remove.click()
  await panel.getByRole('textbox', { name: /Titel des Schritts|Step title/ }).click()
  await expect(confirm).toHaveCount(0)
  expect(await steps(page)).toHaveLength(2)

  // asked twice, the step goes; its parts are not planned
  await remove.click()
  await confirm.click()
  expect(await steps(page)).toEqual([['s2', ['rueck']]])
  await expect(panel.getByTestId('assembly-unplanned')).toContainText(/5 (Teile noch nicht eingeplant|parts not planned yet)/)
})

test('the paging hint stands once, in the band; the step panel\'s arrows say their key in their tooltip', async ({ page }) => {
  await loadShelf(page)
  await expect(page.getByText(/← → (blättern|to step)/)).toHaveCount(1)
  await expect(page.getByTestId('assembly-band').getByText(/← → (blättern|to step)/)).toBeVisible()
  const panel = page.getByTestId('assembly-panel')
  await expect(panel.getByText(/← → (blättern|to step)/)).toHaveCount(0)
  await expect(panel.getByRole('button', { name: /^(Nächster Schritt|Next step)/ })).toHaveAttribute('title', /→/)
})
