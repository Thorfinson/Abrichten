import { test, expect, type Page } from '@playwright/test'
import { boot, projectOf } from './door-fixture'
import { hashText } from '../../src/renderer/src/utils/release'

/**
 * A release and the translations (spec 13, part P7; decision 0428). The invented shelf "Musterregal" states that its
 * texts are German; the assembly's and two parts' names have their English beside them, one written by a script and read
 * by no person. The release dialog counts that one before releasing and releases all the same. A translation added after
 * the release leaves it in force: the dialog and the band of an output say that the translations changed since, with the
 * counts, and the dialog releases again with the translations of now. In the English window a release that no longer
 * holds names its parts by their English labels and names.
 */
const hash = (s: string): string => hashText(s, true)

const board = (id: string, name: string, x: number, w: number, h: number, extra: Record<string, unknown> = {}) => ({
  id, name, width: w, height: h, depth: 300, position: { x, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex-birke', color: '#d2b48c', ...extra
})
const english = (original: string, text: string, unread = false) => ({ en: { name: { text, of: hash(original), ...(unread ? { unread: 'script' } : {}) } } })

const musterregal = () => ({
  id: 'mr340', name: 'Musterregal', displayUnit: 'mm', language: 'de', textLanguage: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  assemblies: [{
    id: 'r', name: 'Regal', visible: true, translations: english('Regal', 'Shelf'),
    boards: [
      board('links', 'Seite links', 0, 18, 720, { translations: english('Seite links', 'Left side') }),
      board('rechts', 'Seite rechts', 582, 18, 720),
      board('boden', 'Boden', 18, 564, 18, { translations: english('Boden', 'Bottom', true) })
    ],
    joints: []
  }]
})

/** The app in a window language with the shelf loaded */
async function start(page: Page, lang: 'de' | 'en'): Promise<void> {
  await page.addInitScript((l) => { try { localStorage.setItem('abrichten-language', l) } catch { /* */ } }, lang)
  await boot(page)
  await page.evaluate((p) => window.__projectStore.getState().loadProject(p), musterregal())
}
const openGate = (page: Page) => page.evaluate(() => window.__uiStore.getState().setShowReleasePanel(true))
/** Releases through the dialog: the question first, then the answer */
async function release(page: Page, button: 'release-start' | 'release-renew'): Promise<void> {
  const gate = page.getByRole('dialog', { name: 'Freigabe zum Zuschnitt' })
  await gate.getByTestId(button).click()
  await gate.getByTestId('release-confirm').click()
  await expect(gate.getByTestId('release-state')).toHaveAttribute('data-state', 'released')
}

test('the dialog counts what no person read, releases all the same, and says what changed in the translations since', async ({ page }) => {
  await start(page, 'de')
  await openGate(page)
  const gate = page.getByRole('dialog', { name: 'Freigabe zum Zuschnitt' })
  // before releasing: the one translation a script wrote and no person read, and nothing blocks
  await expect(gate.getByTestId('release-texts-unread')).toHaveAttribute('data-count', '1')
  await expect(gate.getByTestId('release-texts-unread')).toContainText('1 Übersetzung hat ein Skript oder der Assistent eingetragen')
  await expect(gate.getByTestId('release-start')).toBeEnabled()
  await release(page, 'release-start')
  expect((await projectOf(page)).release.texts.project.count).toBe(3)
  await expect(gate.getByTestId('release-texts-notes')).toHaveText('1 Übersetzung von keiner Person gelesen (†)')
  await expect(gate.getByTestId('release-renew')).toHaveCount(0)

  // a translation added: still released, said beside it, with the way to release again
  await page.evaluate(() => window.__projectStore.getState().setTexts({ board: 'rechts' }, 'en', { name: 'Right side' }))
  await expect(gate.getByTestId('release-state')).toHaveAttribute('data-state', 'released')
  await expect(gate.getByTestId('release-texts-notes')).toContainText('Übersetzungen seit der Freigabe geändert (bei der Freigabe 3, jetzt 4)')
  await expect(gate.getByTestId('release-texts-holds')).toBeVisible()
  await page.keyboard.press('Escape')
  // the band of an output says it too, in the window's words
  await page.evaluate(() => window.__uiStore.getState().setShowCuttingList(true))
  const band = page.getByTestId('release-mark')
  await expect(band).toHaveAttribute('data-state', 'released')
  await expect(band.getByTestId('release-texts')).toHaveText('Die Freigabe gilt weiter – Übersetzungen seit der Freigabe geändert (bei der Freigabe 3, jetzt 4); 1 Übersetzung von keiner Person gelesen (†)')
  await page.evaluate(() => window.__uiStore.getState().setShowCuttingList(false))

  // released again with the translations of now: the parts are the same, the change is no longer said
  await openGate(page)
  await release(page, 'release-renew')
  const p = await projectOf(page)
  expect(p.release.texts.project.count).toBe(4)
  await expect(gate.getByTestId('release-texts-notes')).toHaveText('1 Übersetzung von keiner Person gelesen (†)')
})

test('in the English window a release that no longer holds names its parts in English', async ({ page }) => {
  await start(page, 'en')
  await openGate(page)
  const gate = page.getByRole('dialog', { name: 'Release for cutting' })
  await gate.getByTestId('release-start').click()
  await gate.getByTestId('release-confirm').click()
  await expect(gate.getByTestId('release-state')).toHaveAttribute('data-state', 'released')
  await page.evaluate(() => {
    const s = window.__projectStore.getState()
    s.updateBoard('r', 'boden', { width: 560 })
    s.removeBoard('r', 'rechts')
  })
  await expect(gate.getByTestId('release-state')).toHaveAttribute('data-state', 'void')
  // the bottom by its English label and name (its English a script wrote: "†"); the right side, gone, as released
  await expect(gate.getByTestId('release-panel-changes')).toContainText('Shelf 3 Bottom† (sizes)')
  await expect(gate.getByTestId('release-panel-changes')).toContainText('Regal 2 Seite rechts [DE] removed')
})
