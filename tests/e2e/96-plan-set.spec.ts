import { test, expect, type Page } from '@playwright/test'
import { bootWithSample } from './helpers'

/**
 * Plan sets (story #9 of the fork, utils/planSet, decision 0103): three views and the sections asked for, with
 * dimension chains, previewed as SVG; printing records a revision whose line says what changed since the last set;
 * the draft mark on every sheet until the plan is released; printing works in the assembly workspace too.
 */

/** Stub print() on every iframe window the app creates, keeping what would be printed. */
async function catchPrints(page: Page): Promise<() => Promise<string[]>> {
  await page.evaluate(() => {
    const w = window as any
    w.__printed = []
    const desc = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, 'contentWindow')!
    Object.defineProperty(HTMLIFrameElement.prototype, 'contentWindow', {
      configurable: true,
      get() {
        const win = desc.get!.call(this)
        if (win) win.print = () => w.__printed.push(win.document.documentElement.outerHTML)
        return win
      }
    })
  })
  return () => page.evaluate(() => (window as any).__printed as string[])
}

test.describe('Plan set', () => {
  test('views, a section, chains; printing records a revision that says what changed since', async ({ page }) => {
    await bootWithSample(page)
    const printed = await catchPrints(page)
    await page.evaluate(() => window.__uiStore.getState().setShowPlanSetPanel(true))
    const panel = page.getByRole('dialog', { name: 'Plansatz' })
    const preview = page.frameLocator('iframe[title="Vorschau des Plansatzes"]')
    await expect(preview.locator('svg[data-plan-sheet]')).toHaveCount(3)
    await expect(preview.locator('svg[data-plan-sheet="front"] [data-chain="overall"]')).toHaveCount(2)
    await expect(preview.locator('[data-draft]').first()).toHaveText('Entwurf – nicht freigegeben')
    await expect(panel.getByTestId('plan-set-changes')).toHaveText(/Noch kein Plansatz gedruckt/)
    await expect(panel.getByTestId('plan-set-revision')).toHaveText(/^Rev\. 1 · .* · Modell [0-9a-f]{8} · erster Plansatz \(noch nicht gedruckt\)$/)

    // a section from the front, through the middle of the cabinet's depth
    await panel.getByRole('combobox', { name: 'Schnitt, gesehen' }).selectOption('front')
    await panel.getByRole('textbox', { name: 'bei z (mm)' }).fill('150')
    await panel.getByTestId('plan-set-add-section').click()
    await expect(panel.getByTestId('plan-set-sections')).toHaveText(/Schnitt bei z = 150 mm, von vorn gesehen/)
    await expect(preview.locator('svg[data-plan-sheet]')).toHaveCount(4)
    expect(await preview.locator('svg[data-plan-sheet="front-section"] [data-cut]').count()).toBeGreaterThan(0)

    // printed: the revision is recorded first, so the sheets carry it
    await panel.getByRole('button', { name: 'Plansatz drucken' }).click()
    await expect.poll(async () => (await printed()).length).toBe(1)
    const first = (await printed())[0]
    expect(first.match(/class="plan-sheet"/g)?.length).toBe(4)
    expect(first).toMatch(/data-revision="?">?Rev\. 1 · [^<]* · erster Plansatz</)
    expect(first).not.toContain('noch nicht gedruckt')
    expect(await page.evaluate(() => window.__projectStore.getState().project.planSets.revisions.length)).toBe(1)
    await expect(panel.getByTestId('plan-set-changes')).toHaveText('Seit dem letzten gedruckten Plansatz unverändert.')

    // a part made wider: the next set says so
    const label = await page.evaluate(() => {
      const s = window.__projectStore.getState()
      const b = s.project.assemblies[0].boards.find((x: any) => x.id === 'b-einlegeboden')
      s.updateBoard('asm-1', 'b-einlegeboden', { depth: b.depth - 20 })
      return `Wandschrank ${b.partNo}`
    })
    await expect(panel.getByTestId('plan-set-changes')).toHaveText(new RegExp(`^Seit Rev\\. 1 geändert: ${label} .*geändert \\(Maße\\)`))
    await expect(panel.getByTestId('plan-set-revision')).toHaveText(/^Rev\. 2 · /)
    await panel.getByRole('button', { name: 'Plansatz drucken' }).click()
    await expect.poll(async () => (await printed()).length).toBe(2)
    expect((await printed())[1]).toMatch(new RegExp(`Rev\\. 2 · [^<]* · seit Rev\\. 1: ${label} [^<]*geändert \\(Maße\\)`))

    // the assembly workspace may print a set too: it is about the documents, not the design
    await page.evaluate(() => window.__uiStore.getState().setWorkspace('assembly'))
    await page.evaluate(() => window.__uiStore.getState().setShowPlanSetPanel(true))
    await panel.getByRole('button', { name: 'Plansatz drucken' }).click()
    await expect.poll(async () => (await printed()).length).toBe(3)
    expect(await page.evaluate(() => window.__projectStore.getState().project.planSets.revisions.map((r: any) => r.n))).toEqual([1, 2, 3])
  })
})
