import { test, expect, type Locator, type Page } from '@playwright/test'
import { bootWithSample, selectBoard } from './helpers'
import { bootLargeKitchen, openFinding } from './findings-helpers'

/**
 * A finding is the same one-line row in the three places that show findings (decisions 0334, 0335): the list, the
 * manufacturing workspace's column and the properties card. The column showed each of the workshop's findings as a
 * paragraph of five to eight lines, the first eight of them, then "and 188 more"; now they stand under the output
 * they concern, in the order of the column's outputs — each group with its counts, folded but for the worst while it
 * is short —, one line each, and nothing is left out. The card lists a part's worst three the same way, two lines at
 * most, without naming the part again. Invented data: the row of cabinets "Musterzeile" (large-fixture.ts) and the sample.
 */

/** The height of each row's line, px */
const lineHeights = (rows: Locator) => rows.evaluateAll((els) => els.map((el) => Math.round(el.querySelector('[data-row-main]')!.getBoundingClientRect().height)))

async function manufacturing(page: Page): Promise<Locator> {
  await page.getByTestId('workspace-manufacturing').click()
  const column = page.getByTestId('manufacturing-column')
  await expect(column).toBeVisible()
  // the list of findings is worked out: the groups are there, none of them pending
  await expect(column.getByTestId('manufacturing-finding-group').first()).toBeVisible({ timeout: 60_000 })
  await expect(column.getByTestId('findings-pending')).toHaveCount(0, { timeout: 90_000 })
  return column
}

test('the workshop\'s findings stand under the output they concern, with their counts; nothing is left out', async ({ page }) => {
  test.setTimeout(180_000)
  await bootLargeKitchen(page)
  const column = await manufacturing(page)
  const section = column.getByTestId('manufacturing-findings')
  const groups = section.getByTestId('manufacturing-finding-group')

  // the groups: the outputs in the column's order, then the checks no single output shows
  const said = await groups.evaluateAll((els) => els.map((el) => ({
    id: el.getAttribute('data-group') ?? '', count: +(el.getAttribute('data-count') ?? '0'), worst: el.getAttribute('data-worst'), open: el.getAttribute('aria-expanded'),
    label: el.querySelector('span[title]')?.textContent ?? '', dots: [...el.querySelectorAll('[data-testid="findings-count"]')].map((c) => +(c.getAttribute('data-count') ?? '0'))
  })))
  expect(said.length).toBeGreaterThan(0)
  const ORDER = ['out:cutList', 'out:drilling', 'out:drawings', 'out:keyDims', 'check:collision', 'check:installation', 'check:release', 'check:crossCheck']
  expect(said.map((g) => g.id)).toEqual(ORDER.filter((id) => said.some((g) => g.id === id)))
  for (const g of said) {
    expect(g.count, g.id).toBeGreaterThan(0)
    expect(g.dots.reduce((a, c) => a + c, 0), `${g.id}: its dots add up`).toBe(g.count)
  }
  // an output's group says what the output's row in the index counts
  const drilling = said.find((g) => g.id === 'out:drilling')
  expect(drilling, 'the invented row has drilling notes').toBeTruthy()
  expect(drilling!.label).toBe('Bohrliste und Bohrbilder')
  await expect(column.getByTestId('manufacturing-out-drilling').getByTestId('manufacturing-out-count')).toContainText(String(drilling!.count))

  // the total stays, "and N more" is gone: the groups say how many there are
  const total = +(await section.getByTestId('manufacturing-findings-total').innerText())
  const twice = said.some((g) => g.id === 'out:drawings') ? said.find((g) => g.id === 'out:keyDims')?.count ?? 0 : 0
  expect(total).toBe(said.reduce((a, g) => a + g.count, 0) - twice)
  await expect(section).not.toContainText(/und \d+ weitere/)
  await expect(section.getByRole('button', { name: 'Alle Befunde …' })).toBeVisible()

  // folded, but for the worst group while it is short: the column stays an index
  const open = said.filter((g) => g.open === 'true')
  expect(open.length).toBeLessThanOrEqual(1)
  for (const g of open) expect(g.count).toBeLessThanOrEqual(8)
  const rows = section.getByTestId('manufacturing-finding')
  expect(await rows.count()).toBe(open.reduce((a, g) => a + g.count, 0))
  const height = await section.evaluate((el) => Math.round(el.getBoundingClientRect().height))
  test.info().annotations.push({ type: 'column findings', description: `${said.length} groups for ${total} findings, ${await rows.count()} rows open, ${height} px` })
  // a heading, at most eight groups, at most eight rows of the one that is open, and the button
  expect(height).toBeLessThan(480)

  // a group unfolds to its findings, one line each
  const group = section.locator('[data-testid="manufacturing-finding-group"][data-group="out:drilling"]')
  if ((await group.getAttribute('aria-expanded')) !== 'true') await group.click()
  await expect(group).toHaveAttribute('aria-expanded', 'true')
  for (let i = 0; i < 60; i++) {
    const part = section.locator('[data-testid="findings-part"][aria-expanded="false"]').first()
    if ((await part.count()) === 0) break
    await part.click()
  }
  const drillingRows = section.locator('[data-testid="manufacturing-finding"][data-kind="drilling"]')
  await expect(drillingRows).toHaveCount(drilling!.count)
  expect(Math.max(...await lineHeights(drillingRows))).toBeLessThanOrEqual(22)

  // the row is the control: a click shows its part and opens it — the whole sentence, and what can be done with it
  const row = drillingRows.first()
  await expect(row.locator('[data-state-dot]').first()).toBeVisible()
  await openFinding(row)
  expect((await page.evaluate(() => window.__uiStore.getState().selectedBoardIds)).length).toBe(1)
  const whole = (await row.getByTestId('finding-text').innerText()).trim()
  expect(whole.length).toBeGreaterThan(10)
  expect(await row.getByTestId('finding-line').getAttribute('title')).toBe(whole)
  await expect(row.getByTestId('finding-seen')).toBeVisible()
  // "Seen" is the window's own mark: offered here too, and the row says so
  await row.getByTestId('finding-seen').click()
  await expect(row).toHaveAttribute('data-state', 'seen')
  // "Open" goes to the view of its check: the drilling list, docked beside the model
  await row.getByTestId('finding-open').click()
  expect(await page.evaluate(() => window.__uiStore.getState().showBoringPanel)).toBe(true)

  // "All findings …" opens the list
  await section.getByRole('button', { name: 'Alle Befunde …' }).click()
  await expect(page.getByTestId('findings-panel')).toBeVisible()
})

test('the worst group is unfolded while it is short: a collision is listed as the column opens', async ({ page }) => {
  const { assemblyId } = await bootWithSample(page)
  // the loose shelf pushed 8 mm into the left side panel: a collision, which no single output shows
  await page.evaluate((a) => window.__projectStore.getState().updateBoard(a, 'b-einlegeboden', { position: { x: 10, y: 340, z: 10 } }), assemblyId)
  const column = await manufacturing(page)
  const group = column.locator('[data-testid="manufacturing-finding-group"][data-group="check:collision"]')
  await expect(group).toHaveAttribute('aria-expanded', 'true')
  await expect(group).toHaveAttribute('data-worst', 'critical')
  await expect(group).toContainText('Kollisionen')
  const row = column.locator('[data-testid="manufacturing-finding"][data-kind="collision"]')
  await expect(row).toHaveCount(1)
  // one line: both parts as chips, the sentence without their names
  expect((await lineHeights(row))[0]).toBeLessThanOrEqual(22)
  await expect(row.getByTestId('finding-line').getByTestId('part-ref')).toHaveCount(2)
  const names = await page.evaluate(() => window.__projectStore.getState().project.assemblies[0].boards.filter((b: { id: string }) => ['b-links', 'b-einlegeboden'].includes(b.id)).map((b: { name: string }) => b.name))
  const line = await row.getByTestId('finding-line').innerText()
  for (const name of names) expect(line).not.toContain(name)
  expect(line).toContain('8 mm')
  // every other group is folded
  expect(await column.locator('[data-testid="manufacturing-finding-group"][aria-expanded="true"]').count()).toBe(1)

  // on a row that is not opened, "Open" shows while the pointer is on it, and goes to the collision boxes
  await expect(row).not.toHaveAttribute('data-opened', 'true')
  await row.hover()
  await row.getByTestId('finding-open').click()
  expect(await page.evaluate(() => window.__uiStore.getState().showCollisionOverlay)).toBe(true)
})

test('the properties card lists a part\'s worst findings as the same rows, without naming the part again', async ({ page }) => {
  const { assemblyId } = await bootWithSample(page)
  await page.evaluate((a) => window.__projectStore.getState().updateBoard(a, 'b-einlegeboden', { position: { x: 10, y: 340, z: 10 } }), assemblyId)
  await expect(page.getByTestId('hud-findings')).toHaveAttribute('data-warn', 'true', { timeout: 15_000 })
  await selectBoard(page, assemblyId, 'b-einlegeboden')
  const card = page.getByTestId('card-findings')
  await expect(card).toBeVisible()
  const rows = card.getByTestId('card-finding')
  await expect(card.locator('[data-testid="card-finding"][data-kind="collision"]')).toHaveCount(1, { timeout: 15_000 })
  expect(await rows.count()).toBeLessThanOrEqual(3)
  // two lines of 16 px at most: the card is narrow, and a second line tells one finding from the next
  expect(Math.max(...await lineHeights(rows))).toBeLessThanOrEqual(34)
  // the line is kept for the sentence: the step and "unsure" stand in the opened row
  await expect(card.getByTestId('finding-certainty')).toHaveCount(0)

  const own = await page.evaluate(() => window.__projectStore.getState().project.assemblies[0].boards.find((b: { id: string }) => b.id === 'b-einlegeboden').name as string)
  const collision = card.locator('[data-testid="card-finding"][data-kind="collision"]')
  const line = await collision.getByTestId('finding-line').innerText()
  // the check is named; the parts are chips, no name is written out
  expect(line).toContain('Kollisionen')
  expect(line).not.toContain(own)
  expect(line).toContain('8 mm')
  await expect(collision.getByTestId('finding-line').locator('[data-testid="part-ref"][data-part="b-links"]')).toHaveCount(1)
  // a sentence that starts with the card's part ("<part>: …") does not name it again, not even as a chip
  const statics = card.locator('[data-testid="card-finding"][data-kind="statics"]').first()
  await expect(statics).toBeVisible()
  await expect(statics.getByTestId('finding-line').locator('[data-testid="part-ref"][data-part="b-einlegeboden"]')).toHaveCount(0)
  expect(await statics.getByTestId('finding-line').innerText()).not.toContain(own)

  // a click opens the row and leaves the card on its part
  await openFinding(collision)
  expect(await page.evaluate(() => window.__uiStore.getState().selectedBoardIds)).toEqual(['b-einlegeboden'])
  await expect(collision.getByTestId('finding-text')).toContainText(own)
  await expect(collision.getByTestId('finding-actions')).toBeVisible()
  // a click on the opened row goes to the view of its check
  await collision.locator('[data-row-main]').click({ position: { x: 3, y: 8 } })
  expect(await page.evaluate(() => window.__uiStore.getState().showCollisionOverlay)).toBe(true)
})
