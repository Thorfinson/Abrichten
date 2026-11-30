import { test, expect, type Page } from '@playwright/test'
import { bootWithSample } from './helpers'

/**
 * The assembly workspace in three levels (decision 0183): the overview of every step with its marks, the step, and the
 * hand move of one fastener line or one part with its picture and check; Esc goes back one level. A step that cannot be
 * undone (it glues) gets a hold point with the check list, two people and a temporary support, and the workshop tips
 * that belong to it, each with its source (decision 0185). E30: an empty step shows the parts not planned yet, to be
 * picked and added.
 */

async function plan(page: Page): Promise<void> {
  await page.evaluate(() => {
    const s = window.__projectStore.getState()
    // the back glued to the bottom: its step cannot be undone
    s.addJoint('asm-1', { type: 'glued', boardA: 'b-rueckwand', boardB: 'b-boden', position: { x: 0, y: 0, z: 0 }, fasteners: [] })
    s.setAssemblySteps([
      { id: 's0', title: 'Erst leer', boardIds: [] },
      { id: 's1', title: 'Korpus', boardIds: ['b-links', 'b-rechts', 'b-boden', 'b-deckel'] },
      { id: 's2', title: 'Rückwand', boardIds: ['b-rueckwand'] }
    ])
    window.__uiStore.getState().setWorkspace('assembly')
    window.__uiStore.getState().setAssemblyStep(0)
  })
}

test.describe('Assembly in three levels', () => {
  test('E30: an empty step shows the parts not planned yet, so they can be picked and added', async ({ page }) => {
    await bootWithSample(page)
    await plan(page)
    const panel = page.getByTestId('assembly-panel')
    await expect(panel.getByTestId('assembly-unplanned-shown')).toBeVisible()
    // what the view shows can be picked: the part in no step, not the parts of later steps
    await page.evaluate(() => window.__uiStore.getState().selectAllBoards('asm-1'))
    expect(await page.evaluate(() => window.__uiStore.getState().selectedBoardIds)).toEqual(['b-einlegeboden'])
    await panel.getByRole('button', { name: /Auswahl hinzufügen|Add selection/ }).click()
    expect(await page.evaluate(() => window.__projectStore.getState().project.assemblySteps[0].boardIds)).toEqual(['b-einlegeboden'])
    await expect(panel.getByTestId('assembly-unplanned-shown')).toHaveCount(0)
  })

  test('overview, step and hand move; Esc goes back one level', async ({ page }) => {
    await bootWithSample(page)
    await plan(page)
    const panel = page.getByTestId('assembly-panel')
    await page.evaluate(() => window.__uiStore.getState().setAssemblyStep(1))
    await expect(page.getByTestId('assembly-levels')).toHaveAttribute('data-level', '2')

    // a line of fasteners opens as a hand move: what it joins, its check, its picture on request
    await panel.getByTestId('assembly-open-fastener').first().click()
    await expect(page.getByTestId('assembly-levels')).toHaveAttribute('data-level', '3')
    const grip = panel.getByTestId('assembly-handgrip')
    await expect(grip).toHaveAttribute('data-kind', 'fastener')
    await expect(grip.getByTestId('assembly-handgrip-joins')).toContainText('Wandschrank')
    await expect(grip.getByTestId('assembly-handgrip-checks')).toBeVisible()
    // its picture is drawn without asking (decision 0325)
    await expect(grip.getByTestId('assembly-handgrip-picture').or(grip.getByText(/WebGL/))).toBeVisible()

    // Esc: back to the step, and with nothing selected on to the overview
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('assembly-levels')).toHaveAttribute('data-level', '2')
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('assembly-levels')).toHaveAttribute('data-level', '1')

    // the overview, with all steps chosen (it starts on those that need attention, decision 0324): every step with its
    // marks; the glued one says it cannot be undone
    await panel.locator('[data-testid="assembly-overview-filter"][data-filter="all"]').click()
    const rows = panel.getByTestId('assembly-overview-step')
    await expect(rows).toHaveCount(3)
    await expect(rows.nth(2).locator('[data-mark="glue"]')).toHaveCount(1)
    await rows.nth(2).click()
    await expect(page.getByTestId('assembly-levels')).toHaveAttribute('data-level', '2')
    expect(await page.evaluate(() => window.__uiStore.getState().assemblyStep)).toBe(2)

    // a part opens as a hand move too
    await panel.getByTestId('assembly-open-part').first().click()
    await expect(panel.getByTestId('assembly-handgrip')).toHaveAttribute('data-kind', 'part')
    // another step brings the hand move back to its step
    await page.evaluate(() => window.__uiStore.getState().setAssemblyStep(1))
    await expect(page.getByTestId('assembly-levels')).toHaveAttribute('data-level', '2')
  })

  test('a step that cannot be undone has a hold point and the tips that belong to it, with their sources', async ({ page }) => {
    await bootWithSample(page)
    await plan(page)
    await page.evaluate(() => window.__uiStore.getState().setAssemblyStep(2))
    const hold = page.getByTestId('assembly-hold-point')
    await expect(hold).toBeVisible()
    await expect(hold).toContainText(/nicht rückgängig|cannot be undone/)
    // the tips of the hold point are one disclosure with their count, closed as it starts
    await expect(hold.getByTestId('assembly-hold-tips-fold').locator('summary')).toHaveText(/^(Werkstatt-Hinweise|Workshop tips)\s*\d$/)
    await hold.getByTestId('assembly-hold-tips-fold').locator('summary').click()
    const tips = hold.getByTestId('assembly-hold-tips')
    // the glue tips, and the screws' one (the back is screwed in its rabbets too)
    await expect(tips.locator('[data-tip="glueAssemblyTime"]')).toHaveCount(1)
    await expect(tips.locator('[data-tip="glueWaterClass"]')).toHaveCount(1)
    await tips.locator('[data-tip="glueWaterClass"] button').click()
    await expect(tips.getByTestId('workshop-tip-source')).toContainText('EN 204')
    // a step that only screws has no hold point, but its tip for the screws
    await page.evaluate(() => window.__uiStore.getState().setAssemblyStep(1))
    await expect(page.getByTestId('assembly-hold-point')).toHaveCount(0)
    await expect(page.getByTestId('workshop-tips').locator('[data-tip="screwLeadHole"]')).toHaveCount(1)
  })
})
