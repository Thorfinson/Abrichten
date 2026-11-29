import { test, expect, type Page } from '@playwright/test'
import { bootWithSample } from './helpers'

/**
 * The release gate shows what the checks report now (decision 0273): the open findings by state for the statics, the
 * room, the collisions and the whole list, each a link to its view, coloured by state — informing, never blocking.
 * Before, it said only, in grey, that releasing checks nothing. The state is the tinted banner of the release mark, and
 * three paragraphs became two short lists. Invented data on the app's own sample.
 */

const show = (page: Page, setter: string) => page.evaluate((s) => (window.__uiStore.getState() as any)[s](true), setter)

test('the gate counts what the checks report, each a link, and releasing stays open', async ({ page }) => {
  const { assemblyId } = await bootWithSample(page)
  // a second part where one already is: a collision
  await page.evaluate((a) => {
    const s = window.__projectStore.getState()
    const b = s.project.assemblies[0].boards[0]
    s.addBoard(a, { name: 'Musterdoppel', width: b.width, height: b.height, depth: b.depth, position: { ...b.position }, rotation: { x: 0, y: 0, z: 0 }, materialId: b.materialId, color: '#E8D5B7' } as any)
  }, assemblyId)
  await show(page, 'setShowReleasePanel')
  const gate = page.getByRole('dialog', { name: 'Freigabe zum Zuschnitt' })

  // the state as the release mark shows it: a tinted banner in the draft colour
  const state = gate.getByTestId('release-state')
  await expect(state).toHaveText('Entwurf – nicht freigegeben')
  await expect(state).toHaveClass(/border-state-critical\/60/)
  await expect(state).toHaveClass(/bg-state-critical\/15/)

  // the checks: never a 0 while one is still being worked out; then counted
  const checks = gate.getByTestId('release-checks')
  await expect(checks).toContainText('Was die Prüfungen jetzt melden')
  const statics = gate.getByTestId('release-check-statics')
  await expect(statics).toHaveAttribute('data-status', 'counted')
  await expect(statics).not.toContainText(/\b0 /)
  const collision = gate.getByTestId('release-check-collision')
  await expect(collision).toHaveAttribute('data-status', 'counted')
  await expect(collision).toHaveAttribute('data-state', 'critical')
  const critical = collision.getByTestId('release-check-count').filter({ hasText: /kritisch/ })
  await expect(critical).toHaveText(/^\d+ kritisch$/)
  await expect(critical).toHaveClass(/text-state-critical-soft/)
  // the sample has no room: said, not counted as 0
  await expect(gate.getByTestId('release-check-room')).toHaveAttribute('data-status', 'absent')
  await expect(gate.getByTestId('release-check-room')).toContainText('kein Raum angegeben')
  await expect(gate.getByTestId('release-check-all')).toHaveAttribute('data-state', 'critical')

  // two short lists in place of three paragraphs
  await expect(gate.getByTestId('release-applies')).toContainText('Teile mit ihren Wandbefestigungen')
  await expect(gate.getByTestId('release-not-applies')).toContainText('Freigeben prüft nichts')
  // informing, never blocking: releasing is open with critical findings
  await expect(gate.getByTestId('release-start')).toBeEnabled()

  // each group is a link to its view
  await gate.getByTestId('release-check-link-collision').click()
  await expect(gate).toHaveCount(0)
  expect(await page.evaluate(() => window.__uiStore.getState().showCollisionOverlay)).toBe(true)
  await show(page, 'setShowReleasePanel')
  await gate.getByTestId('release-check-link-all').click()
  await expect(gate).toHaveCount(0)
  expect(await page.evaluate(() => window.__uiStore.getState().showFindingsPanel)).toBe(true)
  await show(page, 'setShowReleasePanel')
  await gate.getByTestId('release-check-link-statics').click()
  expect(await page.evaluate(() => window.__uiStore.getState().showStaticSummary)).toBe(true)
})
