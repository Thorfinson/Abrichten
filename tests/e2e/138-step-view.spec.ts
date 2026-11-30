import { test, expect } from '@playwright/test'
import { bootWithSample } from './helpers'

/**
 * A step's own picture view (AssemblyStep.view, utils/stepView, decision 0184): chosen in the step panel, kept in the
 * project as part of the plan (so it changes in the assembly workspace, one undo step), drawn here as the printed
 * instruction and the binder draw it; "the fixed view" takes it away again.
 */
test('a step chooses where its picture looks from and what it frames', async ({ page }) => {
  await bootWithSample(page)
  await page.evaluate(() => {
    window.__projectStore.getState().setAssemblySteps([
      { id: 's1', title: 'Korpus', boardIds: ['b-links', 'b-rechts', 'b-boden', 'b-deckel'] },
      { id: 's2', title: 'Rückwand', boardIds: ['b-rueckwand'] }
    ])
    window.__uiStore.getState().setWorkspace('assembly')
    window.__uiStore.getState().setAssemblyStep(1)
  })
  // the picture view is a planning tool: shown with the step's "Edit" (decision 0324)
  await expect(page.getByTestId('assembly-step-view')).toHaveCount(0)
  await page.getByTestId('assembly-panel').getByTestId('assembly-edit').click()
  const view = page.getByTestId('assembly-step-view')
  await expect(view).toBeVisible()
  const from = view.getByTestId('assembly-step-view-from')
  await expect(from).toHaveValue('fixed')
  await expect(view.getByTestId('assembly-step-view-frame')).toHaveCount(0)

  // the back is put in from behind: the picture looks from behind
  await from.selectOption('backLeft')
  const stored = () => page.evaluate(() => window.__projectStore.getState().project.assemblySteps[1].view)
  expect(await stored()).toEqual({ from: { x: -1, y: 0.8, z: -1.35 } })
  await view.getByTestId('assembly-step-view-frame').selectOption('step')
  expect(await stored()).toEqual({ from: { x: -1, y: 0.8, z: -1.35 }, frame: 'step' })
  // the other step keeps the fixed view
  expect(await page.evaluate(() => window.__projectStore.getState().project.assemblySteps[0].view)).toBeUndefined()

  // drawn as the print draws it (a picture, or the words that WebGL draws none here)
  await view.getByTestId('assembly-step-view-draw').click()
  await expect(view.getByTestId('assembly-step-view-picture').or(view.getByText(/WebGL/))).toBeVisible()

  // one undo step in the assembly workspace; the fixed view again takes it away
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  await page.keyboard.press('Control+z')
  expect(await stored()).toEqual({ from: { x: -1, y: 0.8, z: -1.35 } })
  await from.selectOption('fixed')
  expect(await stored()).toBeUndefined()
})
