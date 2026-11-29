import { test, expect } from '@playwright/test'
import { bootWithSample, selectBoard } from './helpers'

/**
 * Where the person stands with a finding (utils/findingNotes, decision 0211), and the way from a part to its findings:
 * the properties card names what the checks find about the selected part and opens the list for it; in the list a
 * finding is marked seen (it still counts) or accepted with a reason (it leaves what needs attention, the light says
 * how many are accepted); a finding that changes afterwards is open again; one that is gone is listed as resolved.
 * The notes are in the project, so they come back with the file.
 */
test.describe('Finding notes', () => {
  test('the card shows the part\'s findings and opens the list for it; seen, accepted with a reason, changed, resolved', async ({ page }) => {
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
    const row = panel.locator('[data-testid="finding"][data-kind="collision"]')
    await expect(row).toHaveCount(1)
    await expect(row).toHaveAttribute('data-state', 'open')

    // seen: looked at, still to do — it stays in the list and in the light
    await row.locator('button').first().click()
    await row.getByTestId('finding-seen').click()
    await expect(row).toHaveAttribute('data-state', 'seen')
    await expect(light).toHaveAttribute('data-warn', 'true')

    // accepted needs its reason; then it no longer needs attention, and the light says one is accepted
    await row.getByTestId('finding-accept').click()
    await expect(row.getByTestId('finding-accept-ok')).toBeDisabled()
    await row.getByTestId('finding-reason-input').fill('Nut wird vor Ort gefräst')
    await row.getByTestId('finding-reason-input').press('Enter')
    await expect(row).toHaveAttribute('data-state', 'accepted')
    await expect(row.getByTestId('finding-reason')).toContainText('Nut wird vor Ort gefräst')
    await expect(light).toHaveAttribute('data-accepted', '1')
    await expect(card.getByTestId('card-findings-accepted')).toBeVisible()
    await expect(cardCollision).toHaveCount(0)
    await panel.getByTestId('findings-severity-attention').click()
    await expect(panel.locator('[data-testid="finding"][data-kind="collision"]')).toHaveCount(0)
    await panel.getByTestId('findings-state-accepted').click()
    await expect(row).toHaveCount(1)

    // the note is in the project file's content
    const notes = await page.evaluate(() => window.__projectStore.getState().project.findingNotes)
    expect(notes).toHaveLength(1)
    expect(notes![0]).toMatchObject({ state: 'accepted', kind: 'collision', severity: 'critical', reason: 'Nut wird vor Ort gefräst' })

    // the shelf moves further in: the finding is not the one that was accepted any more
    await move(6)
    await panel.getByTestId('findings-state-open').click()
    await expect(row).toHaveAttribute('data-state', 'open')
    await expect(row.getByTestId('finding-changed')).toContainText('Nut wird vor Ort gefräst')
    await expect(light).not.toHaveAttribute('data-accepted', '1')

    // the collision is fixed: the note is left over as resolved, and can be removed
    await move(18)
    await expect(panel.getByTestId('findings-state-resolved')).toBeVisible()
    await panel.getByTestId('findings-state-resolved').click()
    await expect(panel.getByTestId('finding-resolved')).toHaveCount(1)
    await expect(panel.getByTestId('finding-resolved')).toContainText('Nut wird vor Ort gefräst')
    await panel.getByTestId('findings-resolved-clear').click()
    expect(await page.evaluate(() => window.__projectStore.getState().project.findingNotes)).toBeUndefined()
  })
})
