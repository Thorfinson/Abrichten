import { test, expect, type Page } from '@playwright/test'
import './helpers'
import { ENTRIES_NAME, PROJECT_PATH, fakeDesignMain, musterregal } from './design-fixture'
import { tool } from './door-fixture'

/**
 * The first entry of a project (spec 11, a gap parts 3 and 9 left; decision 0362). The entries panel showed itself
 * only once a project had entries, so a project without any could get its first one only by accepting a finding. Now
 * the command "Design entries" opens the panel whenever a project file is held: without entries it says so and offers
 * the form, and the entry a person writes there makes the entries file beside the project file. An entry the
 * assistant proposes does the same once the person accepts it. Without a project file the panel says that entries
 * lie beside one. The main process is stood in for by the design fixture's fake. Invented data: "Musterregal".
 */
const panel = (page: Page) => page.getByRole('dialog', { name: 'Entwurfseinträge' })
const written = (page: Page) => page.evaluate(() => (window as any).__designFake.writes as { expected: string | null; content: string }[])

async function startWithoutEntries(page: Page, held = true): Promise<void> {
  await fakeDesignMain(page, null)
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  await page.waitForFunction(() => (window as any).__projectStore && (window as any).__designStore && (window as any).__assistant)
  await page.evaluate((p) => window.__projectStore.getState().loadProject(p), musterregal())
  if (held) {
    await page.evaluate((path) => window.__uiStore.setState({ projectFile: { path, target: path, hash: 'h' } }), PROJECT_PATH)
    await page.waitForFunction(() => (window as any).__designStore.getState().status === 'none')
  }
}

/** The command palette's command "Design entries" */
async function openEntriesCommand(page: Page): Promise<void> {
  await page.evaluate(() => window.__uiStore.getState().setShowCommandPalette(true))
  const palette = page.getByRole('dialog', { name: /Befehlspalette|Command palette/i })
  await palette.getByRole('combobox').or(palette.getByRole('textbox')).first().fill('Entwurfseinträge')
  await palette.getByText('Entwurfseinträge', { exact: true }).first().click()
}

test('a person writes the first entry of a project in the entries panel; it makes the entries file', async ({ page }) => {
  await startWithoutEntries(page)
  // without entries the module shows nothing of itself: no light
  await expect(page.getByTestId('hud-design')).toHaveCount(0)
  await openEntriesCommand(page)
  const first = panel(page).getByTestId('design-first')
  await expect(first).toHaveAttribute('data-status', 'none')
  await expect(first).toContainText(`Dieses Projekt hat noch keine Einträge. Der erste Eintrag legt die Eintragsdatei neben der Projektdatei an (${ENTRIES_NAME}).`)
  expect(await written(page)).toEqual([])
  await first.getByTestId('design-new').click()
  await panel(page).getByTestId('design-form-statement').fill('Alles sichtbare Holz ist Multiplex')
  await panel(page).getByTestId('design-form-save').click()

  // one write of a new file (nothing expected beside the project file), with the entry as a person's, through the window
  await expect.poll(() => written(page)).toHaveLength(1)
  const [write] = await written(page)
  expect(write.expected).toBeNull()
  const file = JSON.parse(write.content)
  expect(file.project).toEqual({ id: 'musterregal' })
  expect(file.entries).toHaveLength(1)
  expect(file.entries[0]).toMatchObject({ id: 'E1', statement: 'Alles sichtbare Holz ist Multiplex', status: 'proposed' })
  expect(file.entries[0].history[0].via).toBe('window')
  expect(file.entries[0].history[0].agent).not.toBe('ai')
  // the panel is the entries panel now, and the module's light is there
  await expect(panel(page).getByTestId('design-first')).toHaveCount(0)
  await expect(panel(page).locator('[data-testid="design-entry"][data-id="E1"]')).toBeVisible()
  await expect(page.getByTestId('hud-design')).toBeVisible()
})

test('an entry the assistant proposes is the first entry once the person accepts it', async ({ page }) => {
  await startWithoutEntries(page)
  const told = await tool(page, 'propose_entries', { title: 'Eine Frage zum Regal', actions: [{ action: 'addEntry', args: [{ kind: 'question', statement: 'Trägt der Fachboden die Ordner?', links: [{ kind: 'part', id: 'fb' }] }] }] })
  expect(told.ok, told.text).toBe(true)
  expect(await written(page)).toEqual([])
  const card = page.getByTestId('proposal-card')
  await expect(card.getByTestId('proposal-entry')).toContainText('Frage · vorgeschlagen · neu')
  await card.getByTestId('proposal-accept').click()
  await expect(card).toHaveCount(0)
  const [write] = await written(page)
  expect(write.expected).toBeNull()
  const [entry] = JSON.parse(write.content).entries
  expect([entry.id, entry.kind, entry.status, entry.provenance.agent, entry.checked]).toEqual(['E1', 'question', 'proposed', 'ai', undefined])
  await expect(page.getByTestId('hud-design')).toBeVisible()
  await page.getByTestId('hud-design').click()
  await expect(panel(page).locator('[data-testid="design-entry"][data-id="E1"]')).toBeVisible()
})

test('without a project file the panel says where entries live, and offers nothing to write', async ({ page }) => {
  await startWithoutEntries(page, false)
  await openEntriesCommand(page)
  const first = panel(page).getByTestId('design-first')
  await expect(first).toHaveAttribute('data-status', 'off')
  await expect(first).toHaveText('Einträge liegen neben der Projektdatei. Speichere das Projekt zuerst in eine Datei; dann schreibst du hier den ersten Eintrag.')
  await expect(panel(page).getByTestId('design-new')).toHaveCount(0)
  // the assistant's proposal is refused in the module's own sentence
  const told = await tool(page, 'propose_entries', { title: 'x', actions: [{ action: 'addEntry', args: [{ kind: 'question', statement: 'x' }] }] })
  expect(told.ok).toBe(false)
  expect(told.text).toContain('Keine Projektdatei')
  expect(await written(page)).toEqual([])
})

test('in a workspace that reads the design the first entry is not written, and that is said', async ({ page }) => {
  await startWithoutEntries(page)
  await page.evaluate(() => window.__uiStore.getState().setWorkspace('assembly'))
  await page.evaluate(() => (window as any).__designStore.getState().setShowPanel(true))
  const first = panel(page).getByTestId('design-first')
  await expect(first.getByTestId('design-read-only')).toBeVisible()
  await expect(first.getByTestId('design-new')).toHaveCount(0)
})
