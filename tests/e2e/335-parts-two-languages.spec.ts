import { test, expect, type Page } from '@playwright/test'
import { boot, projectOf } from './door-fixture'
import { hashText, releaseSnapshot } from '../../src/renderer/src/utils/release'

/**
 * The model view in German and English (spec 13, part P3b; decision 0424). The invented shelf "Musterregal" states
 * that its texts are German; some have their English beside them, one a script wrote and no person read. In the
 * English window the parts column, the card and the label over the model show each text in English where it has one,
 * else the German with its tag; a part's label takes the English word, its number stays. Writing a name in English
 * writes its translation and leaves the German, and a released plan stays released. A joint's note written in English
 * in its dialog is saved with the dialog, one change. A short word written in English is the English labels' word only.
 */
const hash = (s: string): string => hashText(s, true)

const board = (id: string, name: string, x: number, y: number, w: number, h: number, extra: Record<string, unknown> = {}) => ({
  id, name, width: w, height: h, depth: 300, position: { x, y, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex-birke', color: '#d2b48c', ...extra
})

const musterregal = () => ({
  id: 'mr335', name: 'Musterregal', displayUnit: 'mm', language: 'de', textLanguage: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  assemblies: [{
    id: 'r', name: 'Regal links', visible: true,
    boards: [
      // its English a script wrote, and no person read
      board('links', 'Seite links', 0, 0, 18, 720, { translations: { en: { name: { text: 'Left side', of: hash('Seite links'), unread: 'script' } } } }),
      // only in German
      board('boden', 'Boden', 18, 340, 564, 18)
    ],
    joints: [{ id: 'j1', type: 'screw', boardA: 'links', boardB: 'boden', position: { x: 18, y: 340, z: 0 }, fasteners: [], note: 'vorbohren' }],
    translations: { en: { name: { text: 'Shelf left', of: hash('Regal links') } } }
  }],
  translations: { en: { name: { text: 'Sample shelf', of: hash('Musterregal') } } }
})

/** The app in a window language, with the shelf loaded and the parts column open */
async function start(page: Page, lang: 'de' | 'en'): Promise<void> {
  await page.addInitScript((l) => { try { localStorage.setItem('abrichten-language', l) } catch { /* */ } }, lang)
  await boot(page)
  await page.evaluate((p) => {
    window.__projectStore.getState().loadProject(p)
    window.__uiStore.getState().setShowAssemblyDrawer(true)
  }, musterregal())
}
const select = (page: Page, id: string) => page.evaluate((b) => window.__uiStore.getState().selectBoard('r', b), id)
const nameRow = (page: Page, i: number) => page.getByTestId('part-row-name').nth(i)
/** The release still holds: its fingerprint is that of the parts as they are now */
const released = async (page: Page): Promise<boolean> => { const p = await projectOf(page); return !!p.release && releaseSnapshot(p).fingerprint === p.release.fingerprint }

test('in the English window the parts column, the card and the label over the model are English, the German stands tagged', async ({ page }) => {
  await start(page, 'en')
  await select(page, 'boden')
  // the parts column: the assembly's English name, the label's English word, each part's name with its marks
  await expect(page.locator('[data-assembly-id="r"]').getByTestId('assembly-name')).toHaveText('Shelf left')
  await expect(page.getByTestId('short-name-r')).toHaveText('Shelf')
  await expect(page.getByTestId('part-label')).toHaveText(['Shelf 1', 'Shelf 2'])
  await expect(nameRow(page, 0)).toHaveAttribute('data-text-lang', 'en')
  await expect(nameRow(page, 0)).toHaveAttribute('data-known', 'estimated')
  await expect(nameRow(page, 0).locator('[data-text-mark="unread"]')).toHaveCount(1)
  await expect(nameRow(page, 0)).toContainText('Left side')
  await expect(nameRow(page, 1)).toHaveAttribute('data-text-lang', 'de')
  await expect(nameRow(page, 1).locator('[data-text-mark="other"]')).toHaveText('DE')
  // the window's title and the toolbar name the project in English
  await expect(page.getByTestId('toolbar-project-name')).toHaveText('Sample shelf')
  await expect(page).toHaveTitle(/Sample shelf/)

  // the card: the label in English, the name field empty in English with the German greyed in its place
  await expect(page.getByTestId('card-part-label')).toHaveText('Shelf 2')
  const field = page.getByTestId('card-part-name')
  const english = field.getByRole('textbox', { name: 'Name', exact: true })
  await expect(english).toHaveValue('')
  await expect(english).toHaveAttribute('placeholder', 'Boden')
  await expect(field).toContainText('DE · not translated')
  // the joint's note in the card's list: the German with its tag
  await expect(page.getByTestId('properties-card')).toContainText('vorbohren [DE]')

  // the label over the model, where the design is read only: label and name, the name a script wrote with its "†"
  await page.evaluate(() => {
    window.__projectStore.getState().setAssemblySteps([{ id: 's1', title: 'Korpus', boardIds: ['links', 'boden'] }])
    window.__uiStore.getState().setActiveView('3d')
    window.__uiStore.getState().setWorkspace('assembly')
  })
  await select(page, 'links')
  await expect(page.getByTestId('selection-pill-name')).toHaveText('Shelf 1 Left side†')
})

test('writing the name in English writes its translation and leaves the German; the release still holds', async ({ page }) => {
  await start(page, 'en')
  await page.evaluate(() => window.__projectStore.getState().setReleased(true))
  expect(await released(page)).toBe(true)
  await select(page, 'boden')
  const english = page.getByTestId('card-part-name').getByRole('textbox', { name: 'Name', exact: true })
  await english.fill('Bottom')
  await english.press('Enter')
  await expect(nameRow(page, 1)).toHaveText('Bottom')
  await expect(nameRow(page, 1)).toHaveAttribute('data-text-lang', 'en')
  const p = await projectOf(page)
  const boden = p.assemblies[0].boards.find((b: { id: string }) => b.id === 'boden')
  expect(boden.name).toBe('Boden')
  expect(boden.translations).toEqual({ en: { name: { text: 'Bottom', of: hash('Boden') } } })
  // a translation is in no fingerprint: the plan released for cutting is still released
  expect(await released(page)).toBe(true)

  // the chip opens the German: written by a person, it is in step with the English
  await page.getByTestId('card-part-name-other-toggle').click()
  await expect(page.getByTestId('card-part-name-other').getByRole('textbox')).toHaveValue('Boden')
})

test('a joint\'s note written in English in its dialog is saved with the dialog, in one change; the German stays', async ({ page }) => {
  await start(page, 'en')
  await select(page, 'boden')
  await page.getByTestId('properties-card').getByTitle('Edit joint').first().click()
  const dialog = page.getByRole('dialog', { name: 'Edit Joint' })
  const note = dialog.getByTestId('joint-note').getByRole('textbox', { name: 'Note', exact: true })
  await expect(note).toHaveAttribute('placeholder', 'vorbohren')
  const past = await page.evaluate(() => window.__projectStore.temporal.getState().pastStates.length)
  await note.fill('pre-drill')
  // nothing is written before "Save"
  await note.blur()
  expect((await projectOf(page)).assemblies[0].joints[0].translations).toBeUndefined()
  await dialog.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(dialog).toHaveCount(0)
  const joint = (await projectOf(page)).assemblies[0].joints[0]
  expect(joint.note).toBe('vorbohren')
  expect(joint.translations).toEqual({ en: { note: { text: 'pre-drill', of: hash('vorbohren') } } })
  expect(await page.evaluate(() => window.__projectStore.temporal.getState().pastStates.length)).toBe(past + 1)
  await expect(page.getByTestId('properties-card')).toContainText('pre-drill')
})

test('a short word written in English is the English labels\' word; the German labels keep theirs', async ({ page }) => {
  await start(page, 'en')
  await select(page, 'boden')
  await page.getByTestId('short-name-r').click()
  const word = page.getByRole('textbox', { name: 'Short word', exact: true })
  await word.fill('Rack')
  await word.press('Enter')
  await expect(page.getByTestId('part-label')).toHaveText(['Rack 1', 'Rack 2'])
  const r = (await projectOf(page)).assemblies[0]
  expect(r.shortName).toBeUndefined()
  expect(r.translations.en.shortName).toEqual({ text: 'Rack', of: '' })

  // the German window: the German labels, the names as written, the English behind the chip
  await page.evaluate(() => window.__uiStore.getState().setSettingsOpen(true))
  const settings = page.getByRole('dialog', { name: /^(Einstellungen|Settings)$/ })
  await settings.getByRole('button', { name: 'Deutsch', exact: true }).click()
  await settings.getByRole('button', { name: /^(Schließen|Close)$/ }).last().click()
  await expect(page.getByTestId('part-label')).toHaveText(['Regal 1', 'Regal 2'])
  await expect(page.getByTestId('short-name-r')).toHaveText('Regal')
  await expect(nameRow(page, 0)).toHaveText('Seite links')
  await expect(nameRow(page, 0)).toHaveAttribute('data-text-lang', 'de')
})
