import { test, expect, type Page } from '@playwright/test'
import { bootWithSample } from './helpers'

/*
 * The overview of the assembly workspace (level 1) answers what the step list does not (decision 0324; UI review of
 * 2026-11-30): the plan's summary is a row of chips that filter — steps with a part or fastener that does not work,
 * with a temporary support, for two people, that cannot be undone, and all — and below them only the steps the chosen
 * chip matches, each with what it is about in one line. It starts on what needs attention; "Suggest an order" and
 * "Print instructions" stand here. Invented data: a shelf "Musterregal" planned in a poor order on purpose.
 */
async function loadShelf(page: Page, order: 'poor' | 'good' = 'poor'): Promise<void> {
  await bootWithSample(page)
  await page.evaluate((poor) => {
    const board = (id: string, name: string, [w, h, d]: number[], [x, y, z]: number[], extra: Record<string, unknown> = {}) => ({
      id, name, width: w, height: h, depth: d, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex-birke', color: '#eeddcc', role: 'carcass', ...extra
    })
    const boards = [
      board('links', 'Musterseite links', [18, 700, 300], [0, 0, 0]), board('rechts', 'Musterseite rechts', [18, 700, 300], [582, 0, 0]),
      board('boden', 'Musterboden', [564, 18, 300], [18, 0, 0]), board('deckel', 'Musterdeckel', [564, 18, 300], [18, 682, 0]),
      board('rueck', 'Musterrückwand', [600, 700, 8], [0, 0, -8]), board('tuer', 'Mustertür', [600, 700, 19], [0, 0, 300]),
      board('fach', 'Musterfachboden', [564, 18, 280], [18, 340, 10]),
      board('platte', 'Musterplatte aus Stein', [600, 30, 300], [0, 700, 0], { materialId: 'granit', weightKg: 40 })
    ]
    const screws = [{ id: 's', type: 'wood_screw', diameter: 4, length: 50, quantity: 2, headType: 'countersunk', material: 'steel' }]
    const joint = (a: string, b: string, type = 'screw', fasteners: unknown[] = screws) => ({ id: `${a}~${b}`, type, boardA: a, boardB: b, position: { x: 0, y: 0, z: 0 }, fasteners })
    const joints = [joint('boden', 'links'), joint('boden', 'rechts'), joint('deckel', 'links'), joint('deckel', 'rechts'), joint('platte', 'links', 'bed', []), joint('platte', 'rechts', 'bed', [])]
    const steps = poor
      // the top before the sides (it hangs in the air), the shelf after the door and the back (it cannot come in)
      ? [['deckel'], ['links', 'rechts', 'boden'], ['rueck', 'tuer'], ['fach'], ['platte']]
      : [['links', 'rechts', 'boden', 'deckel'], ['rueck']]
    window.__projectStore.getState().loadProject({
      id: 'regal', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '', updatedAt: '',
      assemblies: [{ id: 'a', name: 'Musterregal', shortName: 'Regal', visible: true, boards: poor ? boards : boards.slice(0, 5), joints: poor ? joints : joints.slice(0, 4) }],
      assemblySteps: steps.map((boardIds, i) => ({ id: `s${i + 1}`, title: `Musterschritt ${i + 1}`, boardIds }))
    })
    const ui = window.__uiStore.getState()
    ui.setWorkspace('assembly'); ui.setAssemblyOverview('attention'); ui.setAssemblyLevel(1)
  }, order === 'poor')
}
const filter = (page: Page, name: string) => page.getByTestId('assembly-overview').locator(`[data-testid="assembly-overview-filter"][data-filter="${name}"]`)
const shown = (page: Page) => page.getByTestId('assembly-overview-step').evaluateAll((els) => els.map((e) => Number(e.getAttribute('data-step')) + 1))

test('the overview starts on the steps that need attention, each with what is wrong in one line', async ({ page }) => {
  await loadShelf(page)
  const panel = page.getByTestId('assembly-panel')
  const overview = panel.getByTestId('assembly-overview')
  // five chips; the first is chosen; a count is a number once the checks of the steps are worked out, never 0 before
  await expect(overview.getByTestId('assembly-overview-filter')).toHaveText([/Zu klären|Needs attention/, /Hilfsstütze|Temporary support/, /Zu zweit|Two people/, /Nicht rückgängig|Cannot be undone/, /Alle Schritte|All steps/])
  await expect(filter(page, 'attention')).toHaveAttribute('aria-pressed', 'true')
  await expect(filter(page, 'all')).toHaveAttribute('aria-pressed', 'false')
  expect(await filter(page, 'attention').evaluate((el) => el.hasAttribute('data-computing') || el.getAttribute('data-count') === '1')).toBe(true)
  await expect(filter(page, 'attention')).toHaveAttribute('data-count', '1', { timeout: 30_000 })
  await expect(filter(page, 'attention').locator('[data-state-dot="critical"]')).toHaveCount(1)
  // only the step with the shelf that has no straight way in, with the lead of its line and the part as a chip
  expect(await shown(page)).toEqual([4])
  const about = overview.getByTestId('assembly-overview-about')
  await expect(about.getByTestId('step-line')).toHaveCount(1)
  await expect(about.locator('[data-lead]')).toHaveText(/^(Kein gerader Weg mehr hinein|No straight way in any more):$/)
  await expect(about.getByTestId('step-line')).toHaveAttribute('data-state', 'critical')
  const chip = about.getByRole('button', { name: 'Regal 7 Musterfachboden' })
  await expect(chip).toHaveText('Regal 7')
  // the chip shows its part at its step, as a finding's part is shown (the step view hides a later step's parts)
  expect(await page.evaluate(() => window.__uiStore.getState().assemblyStep)).toBe(0)
  await chip.click()
  expect(await page.evaluate(() => { const s = window.__uiStore.getState(); return [s.assemblyStep, s.selectedBoardIds] })).toEqual([3, ['fach']])
  // "Suggest an order" belongs to the whole plan: it stands here, beside the instruction
  await expect(panel.getByTestId('assembly-suggest')).toBeVisible()
  await expect(panel.getByTestId('assembly-print')).toBeVisible()
})

test('each chip filters; all steps is one more chip; a step is one click away', async ({ page }) => {
  await loadShelf(page)
  const panel = page.getByTestId('assembly-panel')
  const overview = panel.getByTestId('assembly-overview')
  await expect(filter(page, 'support')).toHaveAttribute('data-count', '1', { timeout: 30_000 })
  await expect(filter(page, 'support').locator('[data-state-dot="warning"]')).toHaveCount(1)
  // a temporary support: the top that hangs before the sides are in
  await filter(page, 'support').click()
  expect(await shown(page)).toEqual([1])
  await expect(overview.getByTestId('assembly-overview-about').first().locator('[data-lead]')).toHaveText(/^(Braucht eine Hilfsstütze|Needs a temporary support):$/)
  await expect(overview.getByTestId('assembly-overview-about').first().getByTestId('part-ref')).toHaveText('Regal 4')
  // two people: the stone top, with its weight
  await filter(page, 'twoPeople').click()
  expect(await shown(page)).toEqual([5])
  await expect(overview.getByTestId('assembly-overview-about')).toContainText(/Zwei Personen: Regal 8 wiegt 40 kg|Two people: Regal 8 weighs 40 kg/)
  // cannot be undone: why
  await filter(page, 'holdPoint').click()
  expect(await shown(page)).toEqual([5])
  await expect(overview.getByTestId('assembly-overview-about')).toHaveText(/^(setzt Stein, Keramik oder Glas ab|sets down stone, ceramic or glass)$/)
  // all steps: one more chip, with every step's parts, fasteners and marks
  await filter(page, 'all').click()
  await expect(filter(page, 'all')).toHaveAttribute('data-count', '5')
  expect(await shown(page)).toEqual([1, 2, 3, 4, 5])
  const rows = overview.getByTestId('assembly-overview-step')
  await expect(rows.nth(3).locator('[data-mark="insert"]')).toHaveAttribute('data-state', 'critical')
  await expect(rows.nth(4).locator('[data-mark="glue"]')).toHaveCount(1)
  await expect(overview.locator('li').nth(1)).toContainText(/3 (Teile|parts) · 8 (Verbindungsmittel|fasteners)/)
  // a click shows the step; back on the overview the chosen chip is still the one
  await rows.nth(1).click()
  await expect(page.getByTestId('assembly-levels')).toHaveAttribute('data-level', '2')
  expect(await page.evaluate(() => window.__uiStore.getState().assemblyStep)).toBe(1)
  await panel.getByTestId('assembly-level-1').click()
  await expect(filter(page, 'all')).toHaveAttribute('aria-pressed', 'true')
  // the chips are one line each and stay inside the panel
  const edge = (await panel.boundingBox())!
  for (const chip of await overview.getByTestId('assembly-overview-filter').all()) {
    const box = (await chip.boundingBox())!
    expect(box.height).toBeLessThanOrEqual(26)
    expect(box.x + box.width).toBeLessThanOrEqual(edge.x + edge.width)
  }
})

test('nothing to attend to is said as what the checks found, not as a blank list', async ({ page }) => {
  await loadShelf(page, 'good')
  const overview = page.getByTestId('assembly-panel').getByTestId('assembly-overview')
  await expect(filter(page, 'attention')).toHaveAttribute('data-count', '0', { timeout: 30_000 })
  await expect(filter(page, 'attention').locator('[data-state-dot]')).toHaveCount(0)
  await expect(overview.getByTestId('assembly-overview-none')).toHaveText(/(kein Nachweis|no proof)\)\.$/)
  await expect(overview.getByTestId('assembly-overview-step')).toHaveCount(0)
  await filter(page, 'holdPoint').click()
  await expect(overview.getByTestId('assembly-overview-none')).toHaveText(/^(Jeder Schritt ist rückgängig zu machen|Every step can be undone)/)
})
