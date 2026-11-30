import { expect, type Locator, type Page } from '@playwright/test'
import { bootWithSample } from './helpers'
import { largeKitchen } from './large-fixture'

/**
 * Helpers for the specs that read the list of findings. The list opens as its checks (decision 0334): one row per
 * check, folded — unless the list is short or a filter leaves one check —, a check unfolds to its parts and findings,
 * and only what is unfolded is in the page.
 */

/** The row of a check in the list (or of a group in another tree of findings) */
export const checkRow = (scope: Locator, kind: string): Locator => scope.locator(`[data-testid="findings-check"][data-group="${kind}"]`)

/**
 * Unfolds the check `kind` and the parts under it that have several findings, so its findings are rows of the page.
 * Waits for the check's row. A check the list unfolded itself (a short list, one check left by a filter) is folded and
 * unfolded once, so it stays unfolded when the list grows: what a person unfolds stays so.
 */
export async function unfoldCheck(scope: Locator, kind: string): Promise<void> {
  const row = checkRow(scope, kind)
  await expect(row).toBeVisible({ timeout: 20_000 })
  if ((await row.getAttribute('aria-expanded')) === 'true') { await row.click(); await expect(row).toHaveAttribute('aria-expanded', 'false') }
  await row.click()
  await expect(row).toHaveAttribute('aria-expanded', 'true')
  for (let i = 0; i < 80; i++) {
    const part = scope.locator('[data-testid="findings-part"][aria-expanded="false"]').first()
    if ((await part.count()) === 0) return
    await part.click()
  }
}

/**
 * Opens a finding's row: a click on it shows the finding's part in the model and makes it the row the list is on, with
 * the whole sentence and what can be done with the finding (seen, accept, its entry). A row that is open stays so.
 */
export async function openFinding(row: Locator): Promise<void> {
  // on the row's own line, at its dot: a chip or a button in the line keeps its own click
  if ((await row.getAttribute('data-opened')) !== 'true') await row.locator('[data-row-main]').click({ position: { x: 3, y: 8 } })
  await expect(row).toHaveAttribute('data-opened', 'true')
}

/** Unfolds every check that is in the list now (a list that is still being worked out may get more) */
export async function unfoldAllChecks(scope: Locator): Promise<void> {
  const kinds = await scope.locator('[data-testid="findings-check"][aria-expanded]').evaluateAll((rows) => rows.map((r) => r.getAttribute('data-group') ?? ''))
  for (const kind of kinds) await unfoldCheck(scope, kind)
}

/**
 * Every finding of the list as a row of the page: waits until every check of the list is worked out for the model as
 * it is, then unfolds each check. For a spec that looks a finding up by its key.
 */
export async function unfoldWorkedOut(scope: Locator): Promise<void> {
  await expect(scope.getByTestId('findings-check').first()).toBeVisible({ timeout: 30_000 })
  await expect(scope.getByTestId('findings-pending')).toHaveCount(0, { timeout: 60_000 })
  await unfoldAllChecks(scope)
}

/** The invented row of cabinets "Musterzeile" (tests/e2e/large-fixture.ts: about 160 parts and 69 steps), loaded */
export async function bootLargeKitchen(page: Page): Promise<void> {
  await bootWithSample(page)
  await page.evaluate((p) => window.__projectStore.getState().loadProject(p), largeKitchen() as unknown)
  await expect.poll(() => page.evaluate(() => window.__projectStore.getState().project.assemblies[0].boards.length)).toBeGreaterThan(150)
}

/** Opens the list of findings and waits until every check of it is worked out for the model as it is */
export async function openFindingsWorkedOut(page: Page): Promise<Locator> {
  await page.evaluate(() => window.__uiStore.getState().setShowFindingsPanel(true))
  const panel = page.getByTestId('findings-panel')
  await expect(panel).toBeVisible()
  await expect(panel.getByTestId('findings-check').first()).toBeVisible({ timeout: 60_000 })
  await expect(panel.getByTestId('findings-pending')).toHaveCount(0, { timeout: 90_000 })
  return panel
}
