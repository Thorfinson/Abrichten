import { test, expect, type Page } from '@playwright/test'
import { designFile, fakeDesignMain, musterregal, PROJECT_PATH } from './design-fixture'
import { largeKitchen } from './large-fixture'
import { applyDesignAction, emptyDesign, type DesignFile } from '../../src/renderer/src/design/designModel'
import { textHash } from '../../src/renderer/src/utils/texts'
import { acceptedHash } from '../../src/renderer/src/utils/byWord'

/**
 * The Texts panel (spec 13 part P4, decision 0442) and what a person's word accepted (decision 0444), in the window. The
 * shelf unit "Musterregal" of the design fixture states that its texts are German; a script translated the left side's
 * name (not read), a person's word accepted the right side's; the shelf has no English name yet. Beside it, entries a
 * script wrote: one with a translation not read, one a word accepted, one more. The panel opens from the Panels menu,
 * lists both files' texts side by side with their states, writes a text in place, confirms one, and confirms all it
 * shows after saying how many of each file — the project's in one undo step; a workspace that may not change a part's
 * text leaves it read only. The entries panel confirms every shown entry a script entered in one go. A large project
 * opens the panel without holding up the window. Invented data only.
 */

const WORD = { by: 'the owner', at: '2026-12-02', wording: 'All of it is accepted.' }

/** The shelf unit with its texts stated German and three states of an English name */
function shelf() {
  const p = musterregal() as ReturnType<typeof musterregal> & Record<string, unknown>
  const [sl, sr] = p.assemblies[0].boards as Record<string, unknown>[]
  sl.translations = { en: { name: { text: 'Left side', of: textHash('Seite links'), unread: 'script' } } }
  const right = { text: 'Right side', of: textHash('Seite rechts') }
  sr.translations = { en: { name: right } }
  return { ...p, textLanguage: 'de', acceptedByWord: [{ ...WORD, via: 'script', texts: { 'board:sr': { en: { name: acceptedHash(right) } } } }] }
}

/** Entries as a script wrote them, one of them accepted on a person's word */
function entries(): DesignFile {
  const project = shelf() as never
  const script = { project, at: '2026-12-01', agent: 'person' as const, via: 'script' as const }
  const run = (d: DesignFile, action: string, args: unknown[]): DesignFile => applyDesignAction(d, action, args, script).design
  let d = emptyDesign('musterregal')
  d = run(d, 'addEntry', [{ kind: 'decision', statement: 'Seiten aus Multiplex', status: 'decided', links: [{ kind: 'part', id: 'sl' }] }])
  d = run(d, 'addEntry', [{ kind: 'decision', statement: 'Fachboden 16 mm', reason: 'Trägt die Bücher', status: 'decided', links: [{ kind: 'part', id: 'fb' }] }])
  d = run(d, 'addEntry', [{ kind: 'requirement', statement: 'Rückwand genutet', status: 'decided', links: [{ kind: 'part', id: 'sr' }] }])
  d = run(d, 'translateEntry', ['E1', 'en', { statement: 'Sides of multiplex' }])
  d = run(d, 'translateEntry', ['E2', 'en', { statement: 'Shelf 16 mm', reason: 'Carries the books' }])
  return run(d, 'acceptByWord', [['E2'], WORD])
}

async function start(page: Page, lang: 'de' | 'en', project: unknown = shelf(), content: string | null = JSON.stringify(entries(), null, 2)): Promise<void> {
  await page.addInitScript((l) => { try { localStorage.setItem('abrichten-language', l) } catch { /* */ } }, lang)
  await fakeDesignMain(page, content)
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  await page.waitForFunction(() => (window as any).__projectStore && (window as any).__designStore)
  await page.evaluate((p) => window.__projectStore.getState().loadProject(p), project as never)
  await page.evaluate((path) => window.__uiStore.setState({ projectFile: { path, target: path, hash: 'h' } }), PROJECT_PATH)
  await page.waitForFunction((none) => (window as any).__designFake.reads > 0 && (none || (window as any).__designStore.getState().status === 'loaded'), content === null)
}
const panel = (page: Page) => page.getByTestId('texts-panel')
const row = (page: Page, file: string, kind: string, id: string, path: string) =>
  panel(page).locator(`[data-testid="texts-row"][data-file="${file}"][data-kind="${kind}"][data-id="${id}"][data-path="${path}"]`)
const cell = (page: Page, r: ReturnType<typeof row>, lang: 'de' | 'en') => r.locator(`[data-testid="texts-cell"][data-lang="${lang}"]`)
const filter = (page: Page, f: string) => panel(page).locator(`[data-testid="texts-filter"][data-filter="${f}"]`)
const part = (page: Page, id: string) => page.evaluate((i) => window.__projectStore.getState().project.assemblies[0].boards.find((b: { id: string }) => b.id === i), id)

test('the panel lists both files\' texts side by side, writes one in place, confirms one, and confirms all it shows', async ({ page }) => {
  await start(page, 'en')
  // from the Panels menu, as every panel
  await page.evaluate(() => window.__uiStore.getState().setShowPanelHub(true))
  await page.getByTestId('hub-texts').click()
  await expect(panel(page)).toBeVisible()
  await expect(page.getByRole('dialog', { name: 'Texts' })).toBeVisible()

  // it opens on what no person has read: the script's name of the left side, the script's translation of E1
  await expect(filter(page, 'unread')).toHaveAttribute('aria-pressed', 'true')
  const sl = row(page, 'project', 'board', 'sl', 'name')
  await expect(sl).toHaveAttribute('data-unread', 'script')
  await expect(cell(page, sl, 'de')).toHaveText('Seite links')
  await expect(cell(page, sl, 'en')).toContainText('Left side')
  await expect(sl.getByTestId('texts-state')).toContainText('Entered by a script, not read by a person.')
  await expect(row(page, 'entries', 'entry', 'E1', 'statement')).toHaveAttribute('data-unread', 'script')
  await expect(panel(page).getByTestId('texts-row')).toHaveCount(2)

  // what a person's word accepted: neither "not read" nor confirmed — said with the word
  await filter(page, 'byWord').click()
  const sr = row(page, 'project', 'board', 'sr', 'name')
  await expect(sr).toHaveAttribute('data-by-word', 'true')
  await expect(sr.getByTestId('texts-state')).toContainText('accepted on the word of the owner on 2026-12-02, not read in the window (“All of it is accepted.”)')
  await expect(row(page, 'entries', 'entry', 'E2', 'reason')).toHaveAttribute('data-by-word', 'true')

  // a text written in place: the shelf's English name, by a person, so read
  await filter(page, 'missing').click()
  const fb = row(page, 'project', 'board', 'fb', 'name')
  await cell(page, fb, 'en').getByTestId('texts-text').click()
  await cell(page, fb, 'en').getByTestId('texts-edit').fill('Shelf')
  await cell(page, fb, 'en').getByTestId('texts-edit').press('Control+Enter')
  await expect.poll(async () => (await part(page, 'fb')).translations?.en?.name).toEqual({ text: 'Shelf', of: textHash('Fachboden') })

  // one text confirmed: "Read, says the same"
  await filter(page, 'unread').click()
  await sl.getByTestId('texts-confirm').click()
  await expect.poll(async () => (await part(page, 'sl')).translations.en.name.unread).toBeUndefined()
  await expect(sl).toHaveCount(0)

  // confirm all shown: it says how many of each file, asks once, then confirms both; the project's in one undo step
  await filter(page, 'all').click()
  const all = panel(page).getByTestId('texts-confirm-all')
  await expect(all).toHaveAttribute('data-count', '4')
  await all.click()
  const ask = panel(page).getByTestId('texts-confirm-all-ask')
  await expect(ask).toHaveAttribute('data-project', '1')
  await expect(ask).toHaveAttribute('data-entries', '3')
  await expect(ask).toContainText('You confirm 4 texts this selection shows – on all pages: 1 of the project, 3 of the entries.')
  const steps = await page.evaluate(() => window.__projectStore.temporal.getState().pastStates.length)
  await ask.getByTestId('texts-confirm-all-yes').click()
  await expect(all).toHaveAttribute('data-count', '0')
  expect(await page.evaluate(() => window.__projectStore.temporal.getState().pastStates.length)).toBe(steps + 1)
  // read in the window: the word no longer holds the right side's name, and no entry's translation is unread
  expect(await page.evaluate(() => window.__projectStore.getState().project.acceptedByWord)).toBeUndefined()
  const file = await designFile(page)
  expect(file.entries[0].translations.en.statement).toEqual({ text: 'Sides of multiplex', of: textHash('Seiten aus Multiplex') })
  expect(file.entries[1].acceptedByWord.texts).toBeUndefined()
})

test('a workspace that may not change a part\'s text leaves it read only and does not confirm it', async ({ page }) => {
  await start(page, 'de')
  await page.evaluate(() => { window.__uiStore.getState().setWorkspace('assembly'); window.__uiStore.getState().setShowTextsPanel(true) })
  const sl = row(page, 'project', 'board', 'sl', 'name')
  await expect(sl).toHaveAttribute('data-writable', 'false')
  await expect(sl.getByTestId('texts-confirm')).toHaveCount(0)
  await expect(cell(page, sl, 'en').locator('[data-editable="true"]')).toHaveCount(0)
  // the entries are read only in the assembly workspace too; nothing is left to confirm here, and it says so
  await expect(panel(page).getByTestId('texts-confirm-all')).toBeDisabled()
  await expect(panel(page).getByTestId('texts-entries-read-only')).toBeVisible()
})

test('the entries panel confirms every shown entry a script entered, after saying how many', async ({ page }) => {
  await start(page, 'de')
  await page.getByTestId('hud-design').click()
  await page.locator('[data-testid="design-filter"][data-filter="all"]').click()
  const all = page.getByTestId('design-confirm-script')
  // E1 and E3 came through the script door; E2 stands on a person's word and is not among them
  await expect(all).toHaveAttribute('data-count', '2')
  const e2 = page.getByTestId('design-entry').and(page.locator('[data-id="E2"]'))
  await expect(e2.getByTestId('design-door')).toHaveAttribute('data-door', 'byWord')
  await page.getByTestId('design-confirm-script-all').click()
  await expect(page.getByTestId('design-confirm-script-ask')).toContainText('Du bestätigst 2 Einträge, die ein Skript eingetragen hat')
  await page.getByTestId('design-confirm-script-yes').click()
  await expect(all).toHaveCount(0)
  const file = await designFile(page)
  expect(file.entries.map((e: { confirmedInWindow?: unknown }) => !!e.confirmedInWindow)).toEqual([true, false, true])
})

test('a large project opens the panel and turns its pages without holding up the window', async ({ page }) => {
  await page.addInitScript(() => {
    ;(window as any).__longTasks = []
    new PerformanceObserver((list) => { for (const e of list.getEntries()) (window as any).__longTasks.push(e.duration) }).observe({ type: 'longtask', buffered: true })
  })
  // every part's name translated by a script: a list of several hundred texts
  const big = largeKitchen() as Record<string, any>
  for (const a of big.assemblies) for (const b of a.boards) b.translations = { en: { name: { text: `${b.name} (en)`, of: textHash(b.name), unread: 'script' } } }
  await start(page, 'en', { ...big, textLanguage: 'de' }, null)
  const t0 = await page.evaluate(() => { (window as any).__longTasks.length = 0; return performance.now() })
  await page.evaluate(() => window.__uiStore.getState().setShowTextsPanel(true))
  await expect(panel(page).getByTestId('texts-row')).toHaveCount(100)
  await panel(page).getByTestId('texts-page-next').click()
  await expect(panel(page).getByTestId('texts-pages')).toContainText('101–')
  const longest = await page.evaluate(() => Math.max(0, ...(window as any).__longTasks))
  test.info().annotations.push({ type: 'longest task', description: `${Math.round(longest)} ms since ${Math.round(t0)}` })
  expect(longest).toBeLessThan(400)
})
