import { test, expect, type Page } from '@playwright/test'
import { boot, projectOf } from './door-fixture'

/**
 * The assembly workspace, the room and the key dimensions in German and English (spec 13 part P3d; decisions 0420,
 * 0431, 0435). An invented shelf "Musterregal" whose texts are written in German, most of them in English beside them,
 * one step's note not translated, one translated by a script and read by no person; a room with a socket, measured with
 * a folding rule; a key dimension between the sides. The window shows every one of them in its language with its marks,
 * edits the window's language and keeps the other, carries the translations through merging two steps, and prints the
 * instruction in the outputs' language with its tags and "†".
 */

const board = (id: string, name: string, w: number, h: number, d: number, x: number, y: number, z: number, extra: Record<string, unknown> = {}) => ({
  id, name, width: w, height: h, depth: d, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex-birke', color: '#d2b48c', ...extra
})

/** The invented shelf, its English made by the app's own action (setTexts), as a person writes it in the window */
async function start(page: Page): Promise<void> {
  await page.addInitScript(() => { try { localStorage.setItem('abrichten-language', 'de') } catch { /* */ } })
  await boot(page)
  await page.evaluate((p) => {
    const s = window.__projectStore.getState()
    s.loadProject(p)
    const st = window.__projectStore.getState() as unknown as { setTexts: (t: unknown, l: string, x: Record<string, string>) => void; markTextsUnread: (door: string, marks: unknown[]) => void }
    st.setTexts({ step: 's1' }, 'en', { title: 'Stand the sides', note: 'Align first' })
    st.setTexts({ step: 's2' }, 'en', { title: 'Bottom' })
    st.setTexts({ board: 'links' }, 'en', { name: 'Left side' })
    st.setTexts({ board: 'rechts' }, 'en', { name: 'Right side' })
    st.setTexts({ roomElement: 'dose' }, 'en', { name: 'Socket', 'width.source': 'folding rule' })
    st.setTexts({ keyDimension: 'kd' }, 'en', { name: 'Clear width' })
    // what a script wrote and no person read
    st.markTextsUnread('script', [{ target: { step: 's1' }, lang: 'en', path: 'note' }])
    window.__projectStore.getState().markSaved()
  }, {
    id: 'mr', name: 'Musterregal', displayUnit: 'mm', language: 'de', textLanguage: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
    assemblies: [{ id: 'r', name: 'Regal', visible: true, joints: [], boards: [
      board('links', 'Seite links', 18, 720, 300, 0, 0, 0), board('rechts', 'Seite rechts', 18, 720, 300, 582, 0, 0), board('boden', 'Boden', 564, 18, 300, 18, 0, 0)
    ] }],
    assemblySteps: [
      { id: 's1', title: 'Seiten stellen', note: 'Erst ausrichten', boardIds: ['links', 'rechts'] },
      { id: 's2', title: 'Boden', note: 'zu zweit', boardIds: ['boden'] }
    ],
    room: { elements: [{ id: 'dose', kind: 'socket', name: 'Steckdose',
      position: { x: { value: 100, status: 'measured' }, y: { value: 300, status: 'measured' }, z: { value: 0, status: 'measured' } },
      width: { value: 80, status: 'measured', source: 'Zollstock' }, height: { value: 80, status: 'measured' }, depth: { value: 40, status: 'measured' } }] },
    keyDimensions: [{ id: 'kd', name: 'Lichte Breite', a: { boardId: 'links', face: '+x' }, b: { boardId: 'rechts', face: '-x' }, target: 564, minus: 1, plus: 1, source: 'Datenblatt' }]
  })
}

/** The window's language switched in the settings, as a person does it */
async function switchTo(page: Page, language: 'Deutsch' | 'English'): Promise<void> {
  await page.evaluate(() => window.__uiStore.getState().setSettingsOpen(true))
  const settings = page.getByRole('dialog', { name: /^(Einstellungen|Settings)$/ })
  await settings.getByRole('button', { name: language, exact: true }).click()
  await settings.getByRole('button', { name: /^(Schließen|Close)$/ }).last().click()
  await expect(settings).toHaveCount(0)
}

/** The print of the assembly instruction caught as the app hands it to the printer (as tests/e2e/33 does) */
async function catchPrints(page: Page): Promise<void> {
  await page.evaluate(() => {
    const w = window as unknown as { __printed: string[] }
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
}

test('a step shows in the window\'s language with its marks, edits that language, and keeps the other', async ({ page }) => {
  await start(page)
  await page.evaluate(() => window.__uiStore.getState().setAssemblyMode(true))
  const panel = page.getByTestId('assembly-panel')
  await page.getByTestId('assembly-level-2').click()
  const title = panel.getByTestId('assembly-step-title-text')
  await expect(title).toHaveText('Seiten stellen')
  await switchTo(page, 'English')
  await expect(title).toHaveText('Stand the sides')
  // the script's note no person read: the look of an estimated value and "†"
  await expect(panel.getByTestId('assembly-step-note').locator('[data-text-mark="unread"]')).toHaveCount(1)
  // the next step's note has no English: the German stands, muted, with its tag
  await page.evaluate(() => window.__uiStore.getState().setAssemblyStep(1))
  await expect(title).toHaveText('Bottom')
  const note = panel.getByTestId('assembly-step-note')
  await expect(note).toContainText('zu zweit')
  await expect(note.locator('[data-text-mark="other"]')).toHaveText('DE')
  // the step list beside it names the steps in English, the untranslated one never
  await expect(page.getByTestId('assembly-step-row').first()).toHaveAttribute('title', 'Stand the sides')

  // editing in English writes the English and leaves the German as it is
  await page.evaluate(() => window.__uiStore.getState().setAssemblyStep(0))
  await panel.getByTestId('assembly-edit').click()
  const field = panel.getByTestId('assembly-step-title-field').getByRole('textbox', { name: 'Step title' })
  await expect(field).toHaveValue('Stand the sides')
  await field.fill('Stand both sides')
  await field.press('Enter')
  await expect.poll(async () => (await projectOf(page)).assemblySteps[0].title).toBe('Seiten stellen')
  await expect.poll(async () => (await projectOf(page)).assemblySteps[0].translations.en.title.text).toBe('Stand both sides')
  // in German the step's own title is now the older side: it says so (the planning tools stay open)
  await switchTo(page, 'Deutsch')
  await expect(panel.getByTestId('assembly-step-title-field')).toHaveAttribute('data-text-state', 'originalOlder')
  await expect(panel.getByTestId('assembly-step-title-field-marks').locator('[data-text-mark="older"]')).toHaveCount(1)
})

test('two steps merged keep their English, and the note says where the English is the older side', async ({ page }) => {
  await start(page)
  await page.evaluate(() => window.__uiStore.getState().setAssemblyMode(true))
  const panel = page.getByTestId('assembly-panel')
  await page.getByTestId('assembly-level-2').click()
  await panel.getByTestId('assembly-edit').click()
  await panel.getByTestId('assembly-merge').click()
  const merged = (await projectOf(page)).assemblySteps
  expect(merged).toHaveLength(1)
  expect([merged[0].title, merged[0].note]).toEqual(['Seiten stellen', 'Erst ausrichten\nzu zweit'])
  expect(merged[0].translations.en.title.text).toBe('Stand the sides')
  // the second note had no English: the English note is the older side, and the script's mark stays
  expect(merged[0].translations.en.note).toMatchObject({ text: 'Align first', unread: 'script' })
  await switchTo(page, 'English')
  // the planning tools are still open: closed, the step reads
  await expect(panel.getByTestId('assembly-edit')).toHaveAttribute('aria-expanded', 'true')
  await panel.getByTestId('assembly-edit').click()
  await expect(panel.getByTestId('assembly-step-title-text')).toHaveText('Stand the sides')
  await expect(panel.getByTestId('assembly-step-note').locator('[data-text-state]').first()).toHaveAttribute('data-text-state', 'translationOlder')
})

test('the instruction prints in the outputs\' language: the texts, their tags, "†", the head line and the foot note', async ({ page }) => {
  await start(page)
  await catchPrints(page)
  await page.evaluate(() => window.__uiStore.getState().setAssemblyMode(true))
  const panel = page.getByTestId('assembly-panel')
  // the window is German; the print is chosen in English beside the button, as in every output's frame
  await panel.getByTestId('output-language-en').click()
  await panel.getByTestId('assembly-print').click()
  await expect.poll(() => page.evaluate(() => (window as unknown as { __printed: string[] }).__printed.length)).toBe(1)
  const html = await page.evaluate(() => (window as unknown as { __printed: string[] }).__printed[0])
  for (const said of ['Stand the sides', 'Bottom', 'Left side', 'Right side', 'Align first†', 'zu zweit [DE]', 'Boden [DE]']) expect(html, said).toContain(said)
  expect(html).toMatch(/data-texts-line[^>]*>Texts in English · \d+ in the other language \[DE\] · 1 not read by a person \(†\)</)
  expect(html).toContain('† Entered by a script or the assistant and not read by a person.')
  // the window stays German: the panel's own words did not change
  await expect(panel.getByTestId('assembly-print')).toHaveText(/drucken/i)
})

test('the room shows its element in the window\'s language and edits it there; the key dimensions list follows the outputs\' language', async ({ page }) => {
  await start(page)
  await switchTo(page, 'English')
  await page.evaluate(() => window.__uiStore.getState().setShowRoomPanel(true))
  const room = page.getByRole('dialog', { name: 'Room' })
  const element = room.getByTestId('room-element')
  await expect(element.getByTestId('room-element-name')).toHaveText('Socket')
  await element.getByTestId('room-element-toggle').click()
  await expect(element.getByTestId('room-value').and(page.locator('[data-field="width"]')).getByTestId('room-value-source')).toContainText('source: folding rule')
  // edited in English: the English name changes, the German field stays
  await element.getByTestId('room-element-edit').click()
  const name = room.getByTestId('room-edit-name').getByRole('textbox', { name: 'Name' })
  await expect(name).toHaveValue('Socket')
  await name.fill('Wall socket')
  await room.getByTestId('room-edit-save').click()
  await expect.poll(async () => (await projectOf(page)).room.elements[0].name).toBe('Steckdose')
  await expect.poll(async () => (await projectOf(page)).room.elements[0].translations.en.name.text).toBe('Wall socket')
  await expect(element.getByTestId('room-element-name')).toHaveText('Wall socket')
  await room.getByRole('button', { name: 'Close' }).last().click()

  // the key dimensions: an output, in the language chosen in its frame
  await page.evaluate(() => window.__uiStore.getState().setShowKeyDimensionsPanel(true))
  const table = page.getByTestId('key-dimension-table')
  await expect(table.getByTestId('key-dimension-name')).toHaveText('Clear width')
  await expect(table.getByTestId('key-dimension-source')).toContainText('Datenblatt')
  await expect(table.getByTestId('key-dimension-source').locator('[data-text-mark="other"]')).toHaveText('DE')
  await page.getByTestId('output-language-de').click()
  await expect(table.getByTestId('key-dimension-name')).toHaveText('Lichte Breite')
  await expect(table).toHaveAttribute('data-lang', 'de')
})
