import { test, expect, type Page } from '@playwright/test'
import { bootWithSample } from './helpers'

/**
 * Spec 05, item 6 in the assembly workspace: the sample's Confirmat screws go in through the left side panel from
 * outside. A neighbouring panel installed in an earlier step stands in the screwdriver's way: the step says so,
 * and putting the neighbour in a later step clears it.
 */

const steps = (page: Page, order: string[][]) => page.evaluate((o) => {
  window.__projectStore.getState().setAssemblySteps(o.map((ids, i) => ({ id: `s${i}`, title: `Schritt ${i + 1}`, boardIds: ids })))
}, order)
const CARCASS = ['b-links', 'b-rechts', 'b-boden', 'b-deckel', 'b-einlegeboden', 'b-rueckwand']

test('a screw behind a part of an earlier step is reported; reordering the steps clears it', async ({ page }) => {
  await bootWithSample(page)
  const neighbour = await page.evaluate(() => window.__projectStore.getState().addBoard('asm-1', {
    name: 'Nachbarwand', width: 18, height: 720, depth: 300, position: { x: -118, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 },
    materialId: 'multiplex-birke', color: '#E8D5B7'
  }))
  await steps(page, [[neighbour], CARCASS])
  await page.evaluate(() => { window.__uiStore.getState().setWorkspace('assembly'); window.__uiStore.getState().setAssemblyStep(1) })
  const panel = page.getByTestId('assembly-panel')
  await expect(panel.getByTestId('assembly-step-label')).toContainText('2')
  const reach = panel.getByTestId('assembly-step-reach')
  // bottom and top are screwed through the left side (three Confirmat each), the back nailed through it (six nails)
  // the two screwed joints through the one side are one line, their pieces summed; a part is its chip, named by its
  // full name (decision 0322)
  await expect(reach.locator('li')).toHaveCount(2)
  await expect(reach.locator('li').first()).toHaveText(/Confirmat durch Wandschrank 1: Wandschrank 7 \(Schritt 1\) ist im Weg \(6 Stück\)/)
  await expect(reach.locator('li').first().getByRole('button').nth(0)).toHaveAccessibleName('Wandschrank 1 Seitenwand Links')
  await expect(reach.locator('li').first().getByRole('button').nth(1)).toHaveAccessibleName('Wandschrank 7 Nachbarwand')
  await expect(reach.locator('li').first()).toHaveAttribute('data-state', 'critical')
  await expect(reach.locator('li').last()).toHaveText(/Klammer\/Nagel durch Wandschrank 1: .* \(6 Stück\)/)
  await expect(panel).toContainText(/freier Werkzeugweg von 250 mm/)

  // the neighbour goes in after the carcass: nothing in the way any more
  await page.evaluate(() => window.__projectStore.getState().moveAssemblyStep('s0', 1))
  await page.evaluate(() => window.__uiStore.getState().setAssemblyStep(0))
  await expect(panel.getByTestId('assembly-step-label')).toContainText('1')
  await expect(panel.getByTestId('assembly-step-reach')).toHaveCount(0)
})
