import { test, expect } from '@playwright/test'
import { bootWithSample, selectBoard } from './helpers'
import { openFinding, unfoldCheck } from './findings-helpers'

/**
 * Where the person stands with a finding without a project file (utils/findingStates, decision 0233), and the way from
 * a part to its findings: the properties card names what the checks find about the selected part and opens the list
 * for it; in the list a finding is marked seen — it still counts, and the mark is the window's: the project does not
 * change by looking. Accepting a finding writes an entry into the entries file beside the project file, so without a
 * project file it is not offered, and the list says why. A finding that changes after it was seen is open again.
 * (With a project file: 171-finding-accepted.spec.ts.)
 */
test.describe('Finding states', () => {
  test('the card shows the part\'s findings and opens the list for it; seen is the window\'s mark and changes no file', async ({ page }) => {
    const { assemblyId } = await bootWithSample(page)
    const light = page.getByTestId('hud-findings')
    await expect(light).not.toHaveAttribute('data-state', 'pending', { timeout: 10_000 })

    // the loose shelf pushed 8 mm into the left side panel: a collision
    const move = (x: number) => page.evaluate(([a, to]) => window.__projectStore.getState().updateBoard(a as string, 'b-einlegeboden', { position: { x: to as number, y: 340, z: 10 } }), [assemblyId, x])
    await move(10)
    await expect(light).toHaveAttribute('data-warn', 'true')

    // from the part to its findings: the card names the collision and opens the list for this part
    await selectBoard(page, assemblyId, 'b-einlegeboden')
    const card = page.getByTestId('card-findings')
    await expect(card).toBeVisible()
    // (the shelf pushed aside has lost a support too: the statics' finding stands beside the collision)
    const cardCollision = card.locator('[data-testid="card-finding"][data-severity="critical"]').filter({ hasText: '8 mm' })
    await expect(cardCollision).toHaveCount(1)
    await expect(card.locator('[data-testid="card-findings-count"][data-severity="critical"]')).toBeVisible()
    await card.getByTestId('card-findings-open').click()
    const panel = page.getByTestId('findings-panel')
    await expect(panel).toBeVisible()
    await expect(panel.getByTestId('findings-only-part')).toBeChecked()
    // the list opens as its checks (decision 0334); the collision stands under its check
    await unfoldCheck(panel, 'collision')
    const row = panel.locator('[data-testid="finding"][data-kind="collision"]')
    await expect(row).toHaveCount(1)
    await expect(row).toHaveAttribute('data-state', 'open')

    // seen: looked at, still to do — it stays in the list and in the light, and the project is what it was
    const before = await page.evaluate(() => JSON.stringify(window.__projectStore.getState().project))
    // what can be done with a finding shows on the row that is opened
    await openFinding(row)
    await row.getByTestId('finding-seen').click()
    await expect(row).toHaveAttribute('data-state', 'seen')
    await expect(row.getByTestId('finding-state')).toContainText('gesehen')
    await expect(light).toHaveAttribute('data-warn', 'true')
    await expect(cardCollision).toHaveCount(1)
    expect(await page.evaluate(() => JSON.stringify(window.__projectStore.getState().project))).toBe(before)
    expect(await page.evaluate(() => window.__projectStore.getState().project.findingNotes)).toBeUndefined()
    await panel.getByTestId('findings-state-seen').click()
    await expect(row).toHaveCount(1)
    await panel.getByTestId('findings-state-seen').click()

    // no project file is held: an acceptance has no entries file to go into, and the list says so
    const accept = row.getByTestId('finding-accept')
    await expect(accept).toBeDisabled()
    await expect(accept).toHaveAttribute('title', /Projektdatei/)

    // the shelf moves further in: it is no longer the finding that was looked at
    await move(6)
    await expect(row).toHaveAttribute('data-state', 'open')
    // back as it was: the mark holds for the finding that was seen
    await move(10)
    await expect(row).toHaveAttribute('data-state', 'seen')
    // and it is taken back
    await openFinding(row)
    await row.getByTestId('finding-reopen').click()
    await expect(row).toHaveAttribute('data-state', 'open')
  })
})
