import { test, expect, type Page } from '@playwright/test'
import { bootWithSample } from './helpers'
import { largeKitchen } from './large-fixture'

/**
 * The statics overview, level 1 of the statics view (decision 0082), as the UI review of 2026-11-29 asked for it
 * (5.1; decision 0293), on the sample cabinet with its loose shelf laid in without the shelf pins it has, and on the
 * invented kitchen-size row "Musterzeile" (tests/e2e/large-fixture.ts):
 *  - the table fits its dialog (a fixed layout, set widths), with the rating and the highest utilisation right after
 *    the part; what is said about a part is a row under it, the whole width, opened on its count;
 *  - the states take the palette's colours (decision 0181);
 *  - the answer and its counts come first; what it rests on (payload, what is not checked, the load balance, the
 *    stability) is one disclosure "Annahmen und Grenzen (4)", closed, and a piece that tips is one line that opens it;
 *  - it is a dialog like every other (components/ui/Dialog): focus stays in it, the shared ×, closed with a secondary
 *    button (it is read-only); levels 2 and 3 keep their docked panel with the same ×;
 *  - the crumbs show what can be reached: only "1 Hält es?" at level 1, all three once a part is chosen.
 */

const open = (page: Page) => page.evaluate(() => window.__uiStore.getState().setShowStaticSummary(true))
const row = (page: Page, id: string) => page.getByTestId('static-row').and(page.locator(`[data-board-id="${id}"]`))
const focusPanel = (page: Page) => page.getByTestId('static-focus')
/** The sample with its loose shelf laid in without the shelf pins it has: nothing holds it */
async function bootWithLooseShelf(page: Page): Promise<void> {
  await bootWithSample(page)
  await page.evaluate(() => window.__projectStore.getState().updateBoard('asm-1', 'b-einlegeboden', { hardware: [] }))
}
const focusInDialog = (page: Page) => page.evaluate(() => !!document.activeElement?.closest('[role="dialog"][aria-modal="true"]'))

/** The table fits its dialog: no column past its right edge, no scrolling sideways, the rating whole */
async function expectTableFits(page: Page): Promise<void> {
  const dialog = page.getByRole('dialog', { name: 'Statik-Übersicht' })
  const box = (await dialog.boundingBox())!
  const wrap = page.getByTestId('static-table-wrap')
  expect(await wrap.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0)
  for (const th of await page.getByTestId('static-table').locator('th').all()) {
    const b = (await th.boundingBox())!
    expect(b.x + b.width, await th.textContent() ?? '').toBeLessThanOrEqual(box.x + box.width + 0.5)
  }
  // the rating of the first rows is there, whole: not cut, not off the edge
  for (const badge of (await page.getByTestId('static-row').locator('[data-status]').all()).slice(0, 8)) {
    const b = (await badge.boundingBox())!
    expect(b.x + b.width).toBeLessThanOrEqual(box.x + box.width)
    expect(await badge.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0)
  }
}

test.describe('on a kitchen-size model', () => {
  test.use({ viewport: { width: 1600, height: 1000 } })

  test('the table fits its dialog: the rating and the utilisation right after the part, nothing past the right edge', async ({ page }) => {
    await bootWithSample(page)
    await page.evaluate((p) => window.__projectStore.getState().loadProject(p), largeKitchen() as unknown)
    await open(page)
    await expect.poll(() => page.getByTestId('static-row').count(), { timeout: 20_000 }).toBeGreaterThan(100)
    const cols = await page.getByTestId('static-table').locator('th').evaluateAll((els) => els.map((e) => e.getAttribute('data-col')))
    expect(cols).toEqual(['part', 'rating', 'utilisation', 'group', 'load', 'span', 'location', 'deflection', 'thickness'])
    await expect(page.getByTestId('static-table').locator('th').nth(1)).toHaveText('Bewertung')
    await expect(page.getByTestId('static-table').locator('th').nth(2)).toHaveText('Max. Auslastung')
    await expectTableFits(page)
    // a row is one line (the notes no longer stack in the part's cell), a header at most two
    const rowHeight = (await page.getByTestId('static-row').first().boundingBox())!.height
    expect(rowHeight).toBeLessThan(32)
    for (const th of await page.getByTestId('static-table').locator('th').all()) expect((await th.boundingBox())!.height).toBeLessThan(48)
    // the paragraphs before it are folded: at least 15 rows are in view below the answer (4 were)
    const wrap = (await page.getByTestId('static-table-wrap').boundingBox())!
    expect(wrap.height / rowHeight).toBeGreaterThan(15)
    // and in a smaller window
    await page.setViewportSize({ width: 1280, height: 720 })
    await expectTableFits(page)
  })
})

test('the notes are a row under their part, the whole width, opened on its count; readable, and the click stays in the table', async ({ page }) => {
  await bootWithLooseShelf(page)
  await open(page)
  const shelf = row(page, 'b-einlegeboden')
  const notesRow = page.getByTestId('static-row-notes').and(page.locator('[data-board-id="b-einlegeboden"]'))
  // closed by default; the part's cell holds its name only
  await expect(shelf.getByTestId('static-notes-toggle')).toHaveAttribute('aria-expanded', 'false')
  await expect(notesRow).toHaveCount(0)
  await expect(shelf.getByTestId('static-contact')).toHaveCount(0)
  await shelf.getByTestId('static-notes-toggle').click()
  await expect(notesRow).toBeVisible()
  await expect(shelf.getByTestId('static-notes-toggle')).toHaveAttribute('aria-expanded', 'true')
  // the click opened the notes, it did not choose the part (level 2)
  await expect(focusPanel(page)).toHaveCount(0)
  await expect(notesRow.getByTestId('static-unsupported-why')).toContainText(/kein ausreichendes Auflager: nichts hält/)
  // one cell across every column, as wide as the table
  expect(await notesRow.locator('td').evaluate((td) => (td as HTMLTableCellElement).colSpan)).toBe(9)
  const table = (await page.getByTestId('static-table').boundingBox())!
  expect((await notesRow.boundingBox())!.width).toBeGreaterThan(table.width - 2)
  // readable: at least 11 px (they were 10 px paragraphs in the part's cell)
  const size = await notesRow.getByTestId('static-contact').first().evaluate((e) => parseFloat(getComputedStyle(e).fontSize))
  expect(size).toBeGreaterThanOrEqual(11)
  // Enter on the count closes them again, and does not choose the part either
  await shelf.getByTestId('static-notes-toggle').focus()
  await page.keyboard.press('Enter')
  await expect(notesRow).toHaveCount(0)
  await expect(focusPanel(page)).toHaveCount(0)
  // "Alle Hinweise" opens every part's notes at once
  await page.getByTestId('static-notes-all').check()
  const toggles = await page.getByTestId('static-notes-toggle').count()
  expect(toggles).toBeGreaterThan(0)
  await expect(page.getByTestId('static-row-notes')).toHaveCount(toggles)
  // a click on the row itself still chooses the part
  await shelf.click()
  await expect(focusPanel(page)).toHaveAttribute('data-level', '2')
})

test('the states take the palette\'s colours: no support critical, not checked slate, unsure violet, each counter with its dot', async ({ page }) => {
  await bootWithLooseShelf(page)
  // the top of a material the project does not have: not checked, and its weight unknown to what carries it (unsure)
  await page.evaluate(() => window.__projectStore.getState().updateBoard('asm-1', 'b-deckel', { materialId: 'gibt-es-nicht' }))
  await open(page)
  await expect(page.getByTestId('static-chip-notChecked')).toBeVisible()
  const badge = row(page, 'b-einlegeboden').locator('[data-status="unsupported"]')
  await expect(badge).toHaveText('Ohne Auflager')
  await expect(badge).toHaveAttribute('title', 'Kein ausreichendes Auflager')
  await expect(badge).toHaveClass(/bg-state-critical\/15/)
  await expect(badge).not.toHaveClass(/ai-/)
  await expect(row(page, 'b-deckel').locator('[data-status="notChecked"]')).toHaveClass(/bg-state-not-checked\/15/)
  await expect(page.getByTestId('static-chip-unsupported').getByTestId('static-chip-dot')).toHaveClass(/bg-state-critical/)
  await expect(page.getByTestId('static-chip-notChecked')).toHaveClass(/text-state-not-checked-soft/)
  await expect(page.getByTestId('static-chip-notChecked').getByTestId('static-chip-dot')).toHaveClass(/bg-state-not-checked/)
  await expect(page.getByTestId('static-chip-unsure')).toHaveClass(/text-state-unknown-soft/)
  await expect(page.getByTestId('static-chip-unsure').getByTestId('static-chip-dot')).toHaveClass(/bg-state-unknown/)
  // OK is grey, no dot, never green
  await expect(page.getByTestId('static-chip-ok').getByTestId('static-chip-dot')).toHaveCount(0)
  await expect(row(page, 'b-boden').locator('[data-status="ok"]')).toHaveClass(/bg-state-ok\/15/)
  // an unsure note is not known (violet), not the warning's amber
  await page.getByTestId('static-notes-all').check()
  await expect(page.getByTestId('static-unsure').first()).toHaveClass(/text-state-unknown-soft/)
  await expect(page.getByTestId('static-not-checked')).toHaveClass(/text-state-not-checked-soft/)
})

test('the answer and its counts come first; payload, limits, balance and stability are one closed disclosure, nothing gone from it', async ({ page }) => {
  await bootWithLooseShelf(page)
  await open(page)
  const answer = page.getByTestId('static-answer')
  const toggle = page.getByTestId('static-assumptions-toggle')
  const box = page.getByTestId('static-assumptions')
  await expect(answer).toContainText('Hält nicht: 1 Teil ohne Auflager.')
  await expect(toggle).toHaveText(/^Annahmen und Grenzen \(4\)/)
  await expect(toggle).toHaveAttribute('aria-expanded', 'false')
  await expect(box).toBeHidden()
  // order: the answer, its counts, the disclosure, the table
  const y = async (id: string) => (await page.getByTestId(id).boundingBox())!.y
  expect(await y('static-answer')).toBeLessThan(await y('static-counts'))
  expect(await y('static-counts')).toBeLessThan(await y('static-assumptions-toggle'))
  expect(await y('static-assumptions-toggle')).toBeLessThan(await y('static-table'))
  // the load stuck in the loose shelf: the answer says it, and the closed disclosure says something in it is unsure
  await expect(page.getByTestId('static-assumptions-unsure')).toHaveText('Lastbilanz unsicher')
  await expect(page.getByTestId('static-assumptions-unsure')).toHaveClass(/text-state-unknown-soft/)
  // the counts keep their numbers
  await expect(page.getByTestId('static-chip-unsupported')).toHaveText('1 ohne Auflager')
  await expect(page.getByTestId('static-chip-ok')).toHaveText('5 OK')
  await toggle.click()
  await expect(toggle).toHaveAttribute('aria-expanded', 'true')
  for (const id of ['static-payload', 'static-limits', 'static-balance', 'static-stability']) await expect(box.getByTestId(id)).toBeVisible()
  await expect(box.getByTestId('static-payload')).toContainText('Nutzlast: 20 kg je Fachboden')
  await expect(box.getByTestId('static-limits')).toContainText(/^Nicht geprüft: Kippen über eine Ecke/)
  await expect(box.getByTestId('static-limits')).toHaveClass(/text-state-not-checked-soft/)
  await expect(box.getByTestId('static-balance')).toHaveClass(/text-state-unknown-soft/)
  // one number format: the answer's weight is the balance's, with the decimal comma
  const kg = (await answer.textContent())!.match(/(\d+,\d) kg kommen nicht am Boden an/)?.[1]
  expect(kg, await answer.textContent() ?? '').toBeTruthy()
  await expect(box.getByTestId('static-balance')).toContainText(`Unsicher: ${kg} von`)
  await toggle.click()
  await expect(box).toBeHidden()
})

test('a piece that tips is one line above the disclosure; the line opens it at the stability', async ({ page }) => {
  await bootWithSample(page)
  // a tall narrow shelf: pushed at worktop height it tips; nobody leaning on it, it stands (as in 90-wall-fixing)
  await page.evaluate(() => {
    const board = (id: string, w: number, h: number, d: number, x: number, y: number) => ({ id, name: id, width: w, height: h, depth: d,
      position: { x, y, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex-birke', color: '#eeddcc' })
    const screws = [{ id: 's', type: 'wood_screw', diameter: 4, length: 40, quantity: 4, headType: 'countersunk', material: 'steel' }]
    const joint = (a: string, b: string) => ({ id: `${a}-${b}`, type: 'screw', boardA: a, boardB: b, position: { x: 0, y: 0, z: 0 }, fasteners: screws })
    window.__projectStore.getState().loadProject({
      id: 'tall', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '', updatedAt: '',
      assemblies: [{ id: 'r', name: 'Regal', visible: true, boards: [
        board('links', 18, 1800, 250, 0, 0), board('rechts', 18, 1800, 250, 582, 0), board('fach', 564, 19, 250, 18, 900)
      ], joints: [joint('fach', 'links'), joint('fach', 'rechts')] }]
    })
  })
  await open(page)
  await expect(page.getByTestId('static-answer')).toContainText('Standsicherheit: 1 Stück kippt (siehe unten).')
  const line = page.getByTestId('static-stability-line')
  await expect(line).toHaveAttribute('data-state', 'tips')
  await expect(line).toContainText('Standsicherheit: 1 Stück kippt')
  await expect(line).toHaveClass(/text-state-critical-soft/)
  await expect(page.getByTestId('static-assumptions')).toBeHidden()
  await line.click()
  await expect(page.getByTestId('static-assumptions-toggle')).toHaveAttribute('aria-expanded', 'true')
  const stability = page.getByTestId('static-stability')
  await expect(stability).toBeInViewport()
  await expect(stability).toHaveAttribute('data-state', 'tips')
  await expect(stability).toHaveClass(/text-state-critical-soft/)
  // nobody leaning on it: it stands, and the line is gone
  await page.evaluate(() => window.__uiStore.getState().setStaticOutsideLoad({ verticalKg: 0, horizontalKg: 0 }))
  await expect(stability).toHaveAttribute('data-state', 'stands')
  await expect(line).toHaveCount(0)
})

test('level 1 is a dialog like every other: focus stays in it, the shared ×, closed with a secondary button', async ({ page }) => {
  await bootWithLooseShelf(page)
  await open(page)
  const dialog = page.getByRole('dialog', { name: 'Statik-Übersicht' })
  await expect(dialog.getByTestId('static-answer')).toBeVisible()
  await expect(dialog).toHaveAttribute('aria-modal', 'true')
  // Tab and Shift+Tab go round inside it, never to the window behind (it said aria-modal without holding the focus)
  for (let i = 0; i < 30; i++) {
    await page.keyboard.press('Tab')
    expect(await focusInDialog(page), `Tab ${i + 1}`).toBe(true)
  }
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press('Shift+Tab')
    expect(await focusInDialog(page), `Shift+Tab ${i + 1}`).toBe(true)
  }
  // the × of every dialog, and a secondary "Schließen" in the footer (it was a primary blue button)
  const closes = dialog.getByRole('button', { name: 'Schließen', exact: true })
  await expect(closes).toHaveCount(2)
  await expect(closes.first()).toHaveClass(/h-7 w-7/)
  await expect(closes.last()).toHaveClass(/bg-chrome-surface/)
  await expect(closes.last()).not.toHaveClass(/bg-action/)
  await closes.last().click()
  await expect(dialog).toHaveCount(0)
  expect(await page.evaluate(() => window.__uiStore.getState().showStaticSummary)).toBe(false)
})

test('the crumbs show what can be reached: only "1 Hält es?" at level 1, all three once a part is chosen', async ({ page }) => {
  await bootWithLooseShelf(page)
  await open(page)
  await expect(page.getByTestId('static-crumb-1')).toHaveText('1 Hält es?')
  await expect(page.getByTestId('static-crumb-1')).toHaveAttribute('aria-current', 'step')
  // no greyed-out levels ahead, as in a locked wizard
  await expect(page.getByTestId('static-crumb-2')).toHaveCount(0)
  await expect(page.getByTestId('static-crumb-3')).toHaveCount(0)
  await row(page, 'b-einlegeboden').click()
  await expect(focusPanel(page)).toHaveAttribute('data-level', '2')
  await expect(page.getByTestId('static-crumb-1')).toBeEnabled()
  await expect(page.getByTestId('static-crumb-2')).toHaveAttribute('aria-current', 'step')
  await expect(page.getByTestId('static-crumb-3')).toBeEnabled()
  await page.getByTestId('static-crumb-3').click()
  await expect(focusPanel(page)).toHaveAttribute('data-level', '3')
  // the docked levels keep their place beside the model, with the × of every dialog
  const close = focusPanel(page).getByRole('button', { name: 'Schließen', exact: true })
  await expect(close).toHaveClass(/h-7 w-7/)
  await expect(close).toHaveClass(/focus-visible:ring-2/)
  await close.click()
  await expect(focusPanel(page)).toHaveCount(0)
  expect(await page.evaluate(() => window.__uiStore.getState().showStaticSummary)).toBe(false)
})
