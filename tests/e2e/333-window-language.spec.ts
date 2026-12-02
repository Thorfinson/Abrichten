import { test, expect, type Page } from '@playwright/test'
import { undoState } from './helpers'
import { boot, isMarked, markProject, musterregal, projectOf } from './door-fixture'
import { entries, startWithEntries } from './design-fixture'
import { openChat, say, standIn, standInLog } from './assistant-fixture'

/**
 * The window's language is the app's (decision 0421; spec 13, part P1b). Before, switching it in the settings also
 * wrote the project's `language`: the project showed unsaved changes and its time moved, though nothing in it had
 * changed; the assistant answered in the language the project was last saved in, and an appliance's niche sizes were
 * named in it. Now the switch changes no project; the assistant is asked in the window's language, the materials and
 * the entries' words with it; a niche size is named in the window's language. Invented data: the shelf units
 * "Musterregal" of the fixtures, and a tall unit "Musterschrank" with an oven niche.
 */

/** The language switched in the settings, as a person does it, and the settings closed again */
async function switchTo(page: Page, language: 'Deutsch' | 'English'): Promise<void> {
  await page.evaluate(() => window.__uiStore.getState().setSettingsOpen(true))
  const settings = page.getByRole('dialog', { name: /^(Einstellungen|Settings)$/ })
  await settings.getByRole('button', { name: language, exact: true }).click()
  await expect(settings.getByRole('button', { name: language, exact: true })).toHaveAttribute('aria-pressed', 'true')
  await settings.getByRole('button', { name: /^(Schließen|Close)$/ }).last().click()
  await expect(settings).toHaveCount(0)
}

/** Whether the project is the one last saved: the status bar's "unsaved" rests on this */
const saved = (page: Page): Promise<boolean> => page.evaluate(() => { const s = window.__projectStore.getState(); return s.project === s.savedProject })

test('switching the window\'s language leaves the project as it was: saved, its time and its language unchanged', async ({ page }) => {
  await boot(page)
  await page.evaluate((p) => { const s = window.__projectStore.getState(); s.loadProject(p); s.markSaved() }, musterregal())
  await markProject(page)
  const before = await projectOf(page)
  const undo = await undoState(page)
  expect(before.language).toBe('de')
  expect(await saved(page)).toBe(true)

  for (const language of ['English', 'Deutsch'] as const) {
    await switchTo(page, language)
    // the very same project: nothing was written into it, so there is nothing to save and nothing to undo
    expect(await isMarked(page), language).toBe(true)
    expect(await saved(page), language).toBe(true)
    expect(await projectOf(page), language).toEqual(before)
    expect(await undoState(page), language).toEqual(undo)
    await expect(page.getByText(/^(Ungespeicherte Änderungen|Unsaved changes)$/)).toHaveCount(0)
  }
  // the choice is the app's, kept on this computer
  expect(await page.evaluate(() => localStorage.getItem('abrichten-language'))).toBe('de')
})

test('the assistant is asked in the window\'s language: its answer, the materials and the entries\' words', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.removeItem('abrichten-settings')
    localStorage.removeItem('abrichten-chat-history')
  })
  // a project saved with the language "de", its entries beside it; the left side of a material the app knows, selected
  await startWithEntries(page, JSON.stringify(entries(), null, 2))
  await page.evaluate(() => {
    const s = window.__projectStore.getState()
    s.updateBoard('regal', 'sl', { materialId: 'multiplex-birke' })
    s.markSaved()
    window.__uiStore.getState().selectBoard('regal', 'sl')
  })
  await markProject(page)
  expect((await projectOf(page)).language).toBe('de')
  await standIn(page, [{ text: 'Understood.' }, { text: 'Verstanden.' }])

  await switchTo(page, 'English')
  const chat = await openChat(page)
  await say(page, 'What are the sides made of?')
  await expect(chat.getByTestId('chat-answer').last().getByTestId('chat-text')).toHaveText('Understood.', { timeout: 30_000 })
  await switchTo(page, 'Deutsch')
  await say(page, 'Und die Böden?')
  await expect(chat.getByTestId('chat-answer').last().getByTestId('chat-text')).toHaveText('Verstanden.', { timeout: 30_000 })

  const asked = await standInLog(page)
  expect(asked).toHaveLength(2)
  // asked in English: the answer, the selected part's material and the entries' words
  expect(asked[0].system.stable).toMatch(/Answer in English, unless the person writes in another language\.$/)
  expect(asked[0].system.changing).toMatch(/\[id sl\] · assembly Regal · 18 × 700 × 300 mm · Birch Plywood/)
  expect(asked[0].system.changing).toContain('Decisions in force (')
  expect(asked[0].system.changing).not.toContain('Geltende Entscheidungen (')
  // asked in German, in the same conversation
  expect(asked[1].system.stable).toMatch(/Answer in German, unless the person writes in another language\.$/)
  expect(asked[1].system.changing).toMatch(/\[id sl\] · assembly Regal · 18 × 700 × 300 mm · Multiplex Birke/)
  expect(asked[1].system.changing).toContain('Geltende Entscheidungen (')
  // the project is as it was: still "de", still saved
  expect(await isMarked(page)).toBe(true)
  expect(await saved(page)).toBe(true)
})

/** An invented tall unit, its oven in a niche 560 wide, 600 high and 572 deep; the file says its language is `language` */
const musterschrank = (language: 'de' | 'en') => {
  const board = (id: string, name: string, x: number, y: number, z: number, width: number, height: number, depth: number, extra = {}) => ({
    id, name, width, height, depth, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', color: '#d2b48c', ...extra
  })
  return {
    id: 'ms', name: 'Musterschrank', displayUnit: 'mm', language, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
    assemblies: [{ id: 'h', name: 'Musterschrank', visible: true, joints: [], boards: [
      board('links', 'Seite links', 0, 0, 0, 18, 2000, 580), board('rechts', 'Seite rechts', 578, 0, 0, 18, 2000, 580),
      board('unten', 'Boden unten', 18, 400, 8, 560, 18, 572), board('oben', 'Boden oben', 18, 1018, 8, 560, 18, 572),
      board('rueck', 'Rückwand', 18, 0, 0, 560, 2000, 8),
      board('ofen', 'Backofen', 19, 418, 10, 558, 595, 550, { role: 'appliance', materialId: 'stahl',
        installation: { source: 'Einbauanleitung S. 3', niche: { width: { min: 560, max: 568 }, height: { min: 590 }, depth: { min: 550 } } } })
    ] }]
  }
}

test('an appliance\'s niche sizes are named in the window\'s language, whatever the project\'s language says', async ({ page }) => {
  await boot(page)
  // the file says "en": before, the German window named the niche sizes in English
  await page.evaluate((p) => { const s = window.__projectStore.getState(); s.loadProject(p); s.markSaved() }, musterschrank('en'))
  await markProject(page)
  const before = await projectOf(page)
  // the key dimension list is a dialog over the window: it is closed to reach the settings, and opened again
  const list = (show: boolean) => page.evaluate((s) => window.__uiStore.getState().setShowKeyDimensionsPanel(s), show)
  const table = page.getByTestId('key-dimension-table')
  const rows = table.locator('tbody tr')
  await list(true)
  await expect(rows).toHaveCount(3)
  await expect(rows).toContainText(['Nische Breite', 'Nische Höhe', 'Nische Tiefe'])
  await expect(table).not.toContainText('Niche')

  await list(false)
  await switchTo(page, 'English')
  await list(true)
  await expect(rows).toContainText(['Niche width', 'Niche height', 'Niche depth'])
  await expect(table).not.toContainText('Nische')
  await list(false)
  await switchTo(page, 'Deutsch')
  await list(true)
  await expect(rows).toContainText(['Nische Breite', 'Nische Höhe', 'Nische Tiefe'])

  // the names are no text of the project: it is as it was, its language still "en"
  expect(await isMarked(page)).toBe(true)
  expect(await projectOf(page)).toEqual(before)
  expect(before.language).toBe('en')
})
