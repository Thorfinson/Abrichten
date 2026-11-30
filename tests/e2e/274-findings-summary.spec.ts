import { test, expect } from '@playwright/test'
import { bootWithSample } from './helpers'
import { bootLargeKitchen, checkRow, openFinding, openFindingsWorkedOut, unfoldCheck } from './findings-helpers'

/**
 * The list of findings has a summary level (decision 0334). On a project of kitchen size it was one flat list: 690
 * rows on the example, 240 screen heights of scroll. It opens as its checks now — one row per check with its counts
 * by severity, the worst check first, folded —, a check unfolds to its parts and findings, a part with several
 * findings to them, and only what is unfolded is in the page. A check still being worked out says so in its row. The
 * list is a tree for the keyboard. Invented data: the row of cabinets "Musterzeile" (large-fixture.ts) and the sample.
 */

const RANK = ['critical', 'warning', 'unknown', 'notChecked', 'info']
/** The rows of the tree that are in the page now */
const rowsInPage = (page: import('@playwright/test').Page) => page.getByTestId('findings-list').locator('[role="treeitem"]')

test('a long list opens as its checks, worst first and folded, and fits two screen heights', async ({ page }) => {
  test.setTimeout(150_000)
  await bootLargeKitchen(page)
  const panel = await openFindingsWorkedOut(page)

  // one row per check, none of a finding: the page holds the summary and nothing else
  const checks = panel.getByTestId('findings-check')
  const n = await checks.count()
  expect(n).toBeGreaterThanOrEqual(3)
  expect(n).toBeLessThanOrEqual(18)
  await expect(panel.getByTestId('finding')).toHaveCount(0)
  await expect(rowsInPage(page)).toHaveCount(n)
  await expect(panel.getByTestId('findings-scroll').locator('button')).toHaveCount(0)

  // each row counts its findings by severity, and together they are what the head says is shown
  const rows = await checks.evaluateAll((els) => els.map((el) => ({
    kind: el.getAttribute('data-group'), count: +(el.getAttribute('data-count') ?? '0'), worst: el.getAttribute('data-worst'), expanded: el.getAttribute('aria-expanded'),
    counts: [...el.querySelectorAll('[data-testid="findings-count"]')].map((c) => [c.getAttribute('data-severity'), +(c.getAttribute('data-count') ?? '0')] as [string, number])
  })))
  const shown = +((await panel.getByTestId('findings-shown').innerText()).match(/^(\d+)/)?.[1] ?? '-1')
  expect(shown).toBeGreaterThan(40)
  expect(rows.reduce((a, r) => a + r.count, 0)).toBe(shown)
  for (const r of rows) {
    expect(r.expanded, `${r.kind} is folded`).toBe('false')
    expect(r.counts.reduce((a, [, c]) => a + c, 0), `${r.kind}: its dots add up to its findings`).toBe(r.count)
    expect(r.counts.every(([, c]) => c > 0), `${r.kind}: no count of 0`).toBe(true)
    expect(r.counts[0][0], `${r.kind}: its first dot is its worst`).toBe(r.worst)
  }
  // the worst check first
  const ranks = rows.map((r) => RANK.indexOf(r.worst ?? ''))
  expect(ranks).toEqual([...ranks].sort((a, b) => a - b))

  // at most two screen heights as it opens (1280 × 720, the smallest window the review looked at)
  const scroll = await panel.getByTestId('findings-scroll').evaluate((el) => ({ client: el.clientHeight, scroll: el.scrollHeight }))
  test.info().annotations.push({ type: 'list height', description: `${scroll.scroll} px in a pane of ${scroll.client} px, ${n} rows for ${shown} findings` })
  expect(scroll.scroll).toBeLessThanOrEqual(2 * scroll.client)
})

test('a check unfolds to its parts and findings, a part with several findings to them; folded, they leave the page', async ({ page }) => {
  test.setTimeout(150_000)
  await bootLargeKitchen(page)
  const panel = await openFindingsWorkedOut(page)
  const n = await panel.getByTestId('findings-check').count()

  // the check with the most findings about parts
  const kind = await panel.getByTestId('findings-check').evaluateAll((els) => {
    const of = (k: string) => els.find((el) => el.getAttribute('data-group') === k)
    return ['statics', 'drilling', 'reach'].map((k) => [k, +(of(k)?.getAttribute('data-count') ?? '0')] as [string, number]).sort((a, b) => b[1] - a[1])[0][0]
  })
  const check = checkRow(panel, kind)
  const count = +((await check.getAttribute('data-count')) ?? '0')
  expect(count).toBeGreaterThan(8)
  await check.click()
  await expect(check).toHaveAttribute('aria-expanded', 'true')

  // under it: a row per part that has several findings, and the findings of the parts that have one
  const under = panel.getByTestId('findings-list').locator('[role="treeitem"][aria-level="2"]')
  const parts = panel.getByTestId('findings-part')
  const single = panel.locator('[data-testid="finding"][aria-level="2"]')
  const partCounts = await parts.evaluateAll((els) => els.map((el) => +(el.getAttribute('data-count') ?? '0')))
  expect(partCounts.every((c) => c >= 2), 'a part row stands for several findings').toBe(true)
  expect(partCounts.reduce((a, c) => a + c, 0) + (await single.count())).toBe(count)
  await expect(under).toHaveCount(partCounts.length + (await single.count()))
  await expect(rowsInPage(page)).toHaveCount(n + partCounts.length + (await single.count()))

  if (partCounts.length > 0) {
    // a part: its number as a chip, how many findings, and they unfold under it
    const part = parts.first()
    await expect(part.getByTestId('part-ref')).toHaveCount(1)
    await expect(part).toHaveAttribute('aria-expanded', 'false')
    await part.click()
    await expect(part).toHaveAttribute('aria-expanded', 'true')
    await expect(panel.locator('[data-testid="finding"][aria-level="3"]')).toHaveCount(partCounts[0])
    await part.click()
    await expect(panel.locator('[data-testid="finding"][aria-level="3"]')).toHaveCount(0)
  }

  // folded again, the page holds the checks alone
  await check.click()
  await expect(check).toHaveAttribute('aria-expanded', 'false')
  await expect(rowsInPage(page)).toHaveCount(n)
})

test('a filter that leaves one check unfolds it; a short list opens unfolded', async ({ page }) => {
  test.setTimeout(150_000)
  await bootLargeKitchen(page)
  const panel = await openFindingsWorkedOut(page)
  await expect(panel.getByTestId('finding')).toHaveCount(0)

  // the filter by check: one check is left, and it shows its findings
  await panel.getByTestId('findings-kind').selectOption('drilling')
  await expect(panel.getByTestId('findings-check')).toHaveCount(1)
  await expect(checkRow(panel, 'drilling')).toHaveAttribute('aria-expanded', 'true')
  expect(await panel.locator('[data-testid="finding"], [data-testid="findings-part"]').count()).toBeGreaterThan(0)
  await panel.getByTestId('findings-kind').selectOption('all')
  await expect(panel.getByTestId('finding')).toHaveCount(0)

  // the severity filter keeps its meaning: the rows count only what it lets through
  await panel.getByTestId('findings-severity-all').click()
  const all = +((await panel.getByTestId('findings-shown').innerText()).match(/^(\d+)/)?.[1] ?? '-1')
  expect(await panel.getByTestId('findings-check').evaluateAll((els) => els.reduce((a, el) => a + +(el.getAttribute('data-count') ?? '0'), 0))).toBe(all)
  await expect(checkRow(panel, 'release')).toHaveAttribute('data-worst', 'info')

  // to the selected part: its few findings are a short list, unfolded as it opens
  await panel.getByTestId('findings-severity-attention').click()
  const partId = await page.evaluate(() => window.__projectStore.getState().project.assemblies[0].boards[0].id)
  await page.evaluate((id) => { const a = window.__projectStore.getState().project.assemblies[0]; window.__uiStore.getState().selectBoard(a.id, id) }, partId)
  await panel.getByTestId('findings-only-part').check()
  const few = +((await panel.getByTestId('findings-shown').innerText()).match(/^(\d+)/)?.[1] ?? '-1')
  expect(few).toBeLessThanOrEqual(8)
  if (few > 0) await expect(panel.getByTestId('finding')).toHaveCount(few)
})

test('the small sample: a short list opens unfolded, under its checks', async ({ page }) => {
  await bootWithSample(page)
  await page.evaluate(() => window.__uiStore.getState().setShowFindingsPanel(true))
  const panel = page.getByTestId('findings-panel')
  await panel.getByTestId('findings-severity-all').click()
  await expect(panel.getByTestId('findings-check').first()).toBeVisible({ timeout: 30_000 })
  await expect(panel.getByTestId('findings-pending')).toHaveCount(0, { timeout: 30_000 })
  const shown = +((await panel.getByTestId('findings-shown').innerText()).match(/^(\d+)/)?.[1] ?? '-1')
  expect(shown).toBeGreaterThan(0)
  if (shown <= 8) await expect(panel.getByTestId('finding')).toHaveCount(shown)
  else await expect(panel.getByTestId('finding')).toHaveCount(0)
  // the release's draft mark is a finding for the record, under its check
  await unfoldCheck(panel, 'release')
  await expect(panel.locator('[data-testid="finding"][data-kind="release"]')).toHaveCount(1)
})

test('a check that is still being worked out says so in its row, never a 0', async ({ page }) => {
  test.setTimeout(150_000)
  await bootLargeKitchen(page)
  const panel = await openFindingsWorkedOut(page)
  // a check is unfolded: it stays so while the list is worked out anew
  await checkRow(panel, 'statics').click()
  await expect(checkRow(panel, 'statics')).toHaveAttribute('aria-expanded', 'true')

  // a part is moved by 1 mm: the checks of the model as it is now are not there for a moment (the statics, then the
  // checks of every assembly step, each from its worker)
  const seen = await page.evaluate(async () => {
    const a = window.__projectStore.getState().project.assemblies[0]
    const b = a.boards[0]
    window.__projectStore.getState().updateBoard(a.id, b.id, { position: { ...b.position, x: b.position.x + 1 } })
    const frame = () => new Promise((r) => requestAnimationFrame(() => r(null)))
    const said: { kind: string | null; text: string; counts: (string | null)[] }[] = []
    for (let i = 0; i < 600 && said.length < 3; i++) {
      await frame()
      for (const row of document.querySelectorAll('[data-testid="findings-check"][data-pending="true"]')) {
        const kind = row.getAttribute('data-group')
        if (!said.some((s) => s.kind === kind)) said.push({ kind, text: (row as HTMLElement).innerText, counts: [...row.querySelectorAll('[data-testid="findings-count"]')].map((c) => c.getAttribute('data-count')) })
      }
      if (said.length && !document.querySelector('[data-testid="findings-check"][data-pending="true"]')) break
    }
    return said
  })
  expect(seen.length, 'a check said in its row that it is being worked out').toBeGreaterThan(0)
  for (const row of seen) {
    expect(row.text, String(row.kind)).toContain('noch nicht berechnet')
    expect(row.counts, String(row.kind)).not.toContain('0')
  }
  // and then every check is worked out again, and the one unfolded is still unfolded
  await expect(panel.getByTestId('findings-check').first()).toBeVisible({ timeout: 60_000 })
  await expect(panel.getByTestId('findings-pending')).toHaveCount(0, { timeout: 90_000 })
  await expect(checkRow(panel, 'statics')).toHaveAttribute('aria-expanded', 'true')
  expect(+((await checkRow(panel, 'statics').getAttribute('data-count')) ?? '0')).toBeGreaterThan(0)
})

test('the list is a tree for the keyboard: one tab stop, arrows walk and unfold, Enter opens, Esc closes', async ({ page }) => {
  test.setTimeout(150_000)
  await bootLargeKitchen(page)
  const panel = await openFindingsWorkedOut(page)
  const tree = panel.getByTestId('findings-list')
  await expect(tree).toHaveAttribute('role', 'tree')
  // one tab stop among the rows
  expect(await tree.locator('[role="treeitem"]').evaluateAll((els) => els.filter((el) => (el as HTMLElement).tabIndex === 0).length)).toBe(1)

  const first = tree.locator('[role="treeitem"]').first()
  await first.focus()
  const kind = await first.getAttribute('data-group')
  // → unfolds the check, → again moves into it
  await page.keyboard.press('ArrowRight')
  await expect(first).toHaveAttribute('aria-expanded', 'true')
  await page.keyboard.press('ArrowRight')
  const inside = page.locator('[role="treeitem"]:focus')
  await expect(inside).toHaveAttribute('aria-level', '2')
  // down to a finding of the check (through a part that has several, unfolding it)
  for (let i = 0; i < 6 && (await inside.getAttribute('data-testid')) !== 'finding'; i++) {
    if ((await inside.getAttribute('aria-expanded')) === 'false') await page.keyboard.press('ArrowRight')
    await page.keyboard.press((await inside.getAttribute('aria-expanded')) === 'true' ? 'ArrowRight' : 'ArrowDown')
  }
  await expect(inside).toHaveAttribute('data-testid', 'finding')
  await expect(inside).toHaveAttribute('data-kind', kind!)
  // walking onto a finding shows its part in the model; the arrows never nudge it
  expect((await page.evaluate(() => window.__uiStore.getState().selectedBoardIds)).length).toBe(1)
  const before = await page.evaluate(() => JSON.stringify(window.__projectStore.getState().project.assemblies[0].boards.map((b: { position: unknown }) => b.position)))
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowRight')
  expect(await page.evaluate(() => JSON.stringify(window.__projectStore.getState().project.assemblies[0].boards.map((b: { position: unknown }) => b.position)))).toBe(before)
  // still one tab stop, and it is the row the keyboard is on
  const stops = await tree.locator('[role="treeitem"]').evaluateAll((els) => els.filter((el) => (el as HTMLElement).tabIndex === 0).map((el) => el.getAttribute('data-row-id')))
  expect(stops).toEqual([await inside.getAttribute('data-row-id')])

  // ← goes back to what holds the finding, and folds it
  for (let i = 0; i < 4 && (await inside.getAttribute('aria-level')) !== '1'; i++) await page.keyboard.press('ArrowLeft')
  await expect(inside).toHaveAttribute('data-group', kind!)
  await expect(inside).toHaveAttribute('aria-expanded', 'true')
  await page.keyboard.press('ArrowLeft')
  await expect(inside).toHaveAttribute('aria-expanded', 'false')
  await expect(panel.getByTestId('finding')).toHaveCount(0)

  // in the assembly workspace the arrows walk the list, not the plan
  await page.evaluate(() => { window.__uiStore.getState().setWorkspace('assembly'); window.__uiStore.getState().setAssemblyStep(3) })
  await tree.locator('[role="treeitem"]').first().focus()
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowLeft')
  expect(await page.evaluate(() => window.__uiStore.getState().assemblyStep)).toBe(3)
  await expect(page.locator('[role="treeitem"]:focus')).toHaveAttribute('data-testid', 'findings-check')

  // Esc on a row closes the list
  await page.keyboard.press('Escape')
  await expect(panel).toHaveCount(0)
})

test('Enter on a finding opens the view of its check; the ‹ › of the head walk the findings check by check', async ({ page }) => {
  await bootWithSample(page)
  const { assemblyId } = await page.evaluate(() => ({ assemblyId: window.__projectStore.getState().project.assemblies[0].id }))
  // the loose shelf pushed 8 mm into the left side panel: a collision
  await page.evaluate((a) => window.__projectStore.getState().updateBoard(a, 'b-einlegeboden', { position: { x: 10, y: 340, z: 10 } }), assemblyId)
  await page.evaluate(() => window.__uiStore.getState().setShowFindingsPanel(true))
  const panel = page.getByTestId('findings-panel')
  await unfoldCheck(panel, 'collision')
  const row = panel.locator('[data-testid="finding"][data-kind="collision"]')
  await expect(row).toHaveCount(1)
  await row.focus()
  await page.keyboard.press('Enter')
  expect(await page.evaluate(() => window.__uiStore.getState().showCollisionOverlay)).toBe(true)

  // the head's "next finding" goes to the first finding of the worst check and shows its part
  await page.evaluate(() => window.__uiStore.getState().selectBoard(null, null))
  await panel.getByRole('button', { name: 'Nächster Befund' }).click()
  await expect(page.locator('[data-testid="finding"]:focus')).toHaveCount(1)
  expect((await page.evaluate(() => window.__uiStore.getState().selectedBoardIds)).length).toBe(1)
  const firstKey = await page.locator('[data-testid="finding"]:focus').getAttribute('data-finding-key')
  await panel.getByRole('button', { name: 'Nächster Befund' }).click()
  await expect(page.locator('[data-testid="finding"]:focus')).not.toHaveAttribute('data-finding-key', firstKey!)
  await panel.getByRole('button', { name: 'Voriger Befund' }).click()
  await expect(page.locator('[data-testid="finding"]:focus')).toHaveAttribute('data-finding-key', firstKey!)
})

/** The height of a row's line, px */
const lineHeights = (rows: import('@playwright/test').Locator) => rows.evaluateAll((els) => els.map((el) => Math.round(el.querySelector('[data-row-main]')!.getBoundingClientRect().height)))

test('a finding is one line of two at most, its parts as chips, with one "Open"; what can be done with it shows where it is opened', async ({ page }) => {
  const { assemblyId } = await bootWithSample(page)
  await page.evaluate((a) => window.__projectStore.getState().updateBoard(a, 'b-einlegeboden', { position: { x: 10, y: 340, z: 10 } }), assemblyId)
  await page.evaluate(() => window.__uiStore.getState().setShowFindingsPanel(true))
  const panel = page.getByTestId('findings-panel')
  const check = panel.locator('[data-testid="findings-check"][data-group="collision"]')
  await expect(check).toBeVisible({ timeout: 15_000 })
  if ((await check.getAttribute('aria-expanded')) !== 'true') await check.click()
  const row = panel.locator('[data-testid="finding"][data-kind="collision"]')
  await expect(row).toHaveCount(1)
  // at most two lines of 16 px, and no button on the row but its chips and the one "Open"
  expect((await lineHeights(row))[0]).toBeLessThanOrEqual(34)
  await expect(row.locator('button:not([data-testid="part-ref"])')).toHaveCount(1)
  await expect(row.getByTestId('finding-actions')).toHaveCount(0)
  await expect(row.getByTestId('finding-line').getByTestId('part-ref')).toHaveCount(2)

  // a chip shows its part; the row stays as it is
  await row.getByTestId('part-ref').first().click()
  expect((await page.evaluate(() => window.__uiStore.getState().selectedBoardIds)).length).toBe(1)
  await expect(row).not.toHaveAttribute('data-opened', 'true')

  // opened: the severity in words, the whole sentence, and the actions in one place — still one "Open"
  await openFinding(row)
  await expect(row.locator('[data-row-detail]')).toContainText('kritisch')
  await expect(row.locator('[data-row-detail]')).toContainText('Kollisionen')
  await expect(row.getByTestId('finding-text')).toContainText('8 mm')
  await expect(row.getByTestId('finding-open')).toHaveCount(1)
  await expect(row.getByTestId('finding-actions').getByTestId('finding-seen')).toBeVisible()
  await expect(row.getByTestId('finding-actions').getByTestId('finding-accept')).toBeVisible()
  // no sentence is painted in a state's colour: the row's text has the body colour of the list
  const colours = await row.evaluate((el) => {
    const line = getComputedStyle(el.querySelector('[data-testid="finding-line"]')!).color
    const text = getComputedStyle(el.querySelector('[data-testid="finding-text"]')!).color
    const dot = getComputedStyle(el.querySelector('[data-state-dot]')!).backgroundColor
    return { line, text, dot }
  })
  expect(colours.line).toBe(colours.text)
  expect(colours.dot).not.toBe(colours.line)

  // a second click on the opened row goes to the view of its check
  expect(await page.evaluate(() => window.__uiStore.getState().showCollisionOverlay)).toBe(false)
  await row.locator('[data-row-main]').click({ position: { x: 3, y: 8 } })
  expect(await page.evaluate(() => window.__uiStore.getState().showCollisionOverlay)).toBe(true)
})
