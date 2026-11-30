import { test, expect } from '@playwright/test'
import { bootWithSample } from './helpers'
import { checkRow, openFinding, unfoldCheck } from './findings-helpers'

/**
 * The one list of findings (utils/findings, components/findings, decision 0180): the HUD's findings light counts what
 * every check finds, a click opens the list docked beside the model; a finding names its parts and its reason, a click
 * selects and frames its part while the list stays open, "Open" goes to the view of its check. Calm by default: the
 * draft of the release is under "All", not under "Needs attention". The list opens as its checks and a finding is one
 * line (decision 0334, 274-findings-summary.spec.ts): a finding stands under its check, and a click opens its row.
 */
test.describe('Findings', () => {
  test('a collision lights the findings light, is listed as critical, leads to its part and its overlay', async ({ page }) => {
    const { assemblyId } = await bootWithSample(page)
    const light = page.getByTestId('hud-findings')
    await expect(light).toBeVisible()
    await expect(light).not.toHaveAttribute('data-state', 'pending', { timeout: 10_000 })

    // the loose shelf pushed 8 mm into the left side panel: a collision
    await page.evaluate((a) => window.__projectStore.getState().updateBoard(a, 'b-einlegeboden', { position: { x: 10, y: 340, z: 10 } }), assemblyId)
    await expect(light).toHaveAttribute('data-warn', 'true')
    await expect(page.getByTestId('hud-findings-count')).not.toHaveText('0')

    await light.click()
    const panel = page.getByTestId('findings-panel')
    await expect(panel).toBeVisible()
    await unfoldCheck(panel, 'collision')
    const row = panel.locator('[data-testid="finding"][data-kind="collision"]')
    await expect(row).toHaveCount(1)
    await expect(row).toHaveAttribute('data-severity', 'critical')
    await expect(row).toContainText('8 mm')

    // a click shows the part: one of the two is selected, the list stays open, and the row says the whole sentence
    await openFinding(row)
    const selected = await page.evaluate(() => window.__uiStore.getState().selectedBoardIds)
    expect(selected.length).toBe(1)
    expect(['b-links', 'b-einlegeboden']).toContain(selected[0])
    await expect(panel).toBeVisible()
    await expect(row.getByTestId('finding-text')).toContainText('8 mm')

    // "Open" goes to the view of its check: the collision boxes
    await row.getByTestId('finding-open').click()
    expect(await page.evaluate(() => window.__uiStore.getState().showCollisionOverlay)).toBe(true)
    await expect(page.getByTestId('collision-label').first()).toBeVisible()
  })

  test('calm by default: the draft mark is for the record, shown under All; filters by check; Esc closes', async ({ page }) => {
    await bootWithSample(page)
    await page.evaluate(() => window.__uiStore.getState().setShowFindingsPanel(true))
    const panel = page.getByTestId('findings-panel')
    await expect(panel).toBeVisible()
    // what needs attention: the release's draft mark is not among it — its check has no row
    await expect(panel.getByTestId('findings-check').first()).toBeVisible({ timeout: 15_000 })
    await expect(checkRow(panel, 'release')).toHaveCount(0)
    await panel.getByTestId('findings-severity-all').click()
    await unfoldCheck(panel, 'release')
    const release = panel.locator('[data-testid="finding"][data-kind="release"]')
    await expect(release).toHaveCount(1)
    await expect(release).toHaveAttribute('data-severity', 'info')
    await expect(release).toContainText('Entwurf – nicht freigegeben')

    // the filter by check lists only that check
    await panel.getByTestId('findings-kind').selectOption('release')
    await expect(panel.locator('[data-testid="finding"]')).toHaveCount(1)
    // "Open" shows on a row while the pointer is on it, and goes to the release gate
    await release.hover()
    await release.getByTestId('finding-open').click()
    expect(await page.evaluate(() => window.__uiStore.getState().showReleasePanel)).toBe(true)
    await page.keyboard.press('Escape')
    expect(await page.evaluate(() => window.__uiStore.getState().showReleasePanel)).toBe(false)

    // Esc inside the list closes it
    await panel.getByTestId('findings-kind').focus()
    await panel.getByTestId('findings-kind').press('Escape')
    await expect(panel).toHaveCount(0)
  })
})
