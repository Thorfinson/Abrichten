import { test, expect, type Page } from '@playwright/test'
import { designFile, fakeDesignMain, musterregal, PROJECT_PATH } from './design-fixture'
import { hashText } from '../../src/renderer/src/utils/release'

/**
 * Every text of an entry in German and English, in the window (spec 13, decision 0423). The project states that its
 * texts are German; the window is English or German. An entry stands in the window's language: where it has no text in
 * it, the other language's with its tag; what a script translated reads "not read by a person" until a person
 * confirms it; "DE · EN" shows an entry's texts side by side, where a person writes the other language. Writing in the
 * other language than the entry's own writes its translation, never its text, and moves no door. The person's wording
 * stays as said, its translation beside it where it was said in the other language. Invented data: the shelf unit
 * "Musterregal" of the design fixture.
 */
const hash = (s: string): string => hashText(s, true)

const ENTRIES = () => ({
  format: 'abrichten-entwurf', version: 1, project: { id: 'musterregal' }, lastEntryNo: 2,
  entries: [
    { id: 'E1', kind: 'decision', statement: 'Seiten aus 18 mm Multiplex', reason: 'Kanten bleiben sichtbar', wording: 'Beide Seiten aus Multiplex.', status: 'proposed',
      links: [{ kind: 'part', id: 'sl' }],
      // a script translated the reason and the wording into English; nobody has read them
      translations: { en: {
        reason: { text: 'Edges stay visible', of: hash('Kanten bleiben sichtbar'), unread: 'script' },
        wording: { text: 'Both sides of multiplex.', of: hash('Beide Seiten aus Multiplex.'), unread: 'script' }
      } } },
    // written in English, in a project whose texts are German: it says so
    { id: 'E2', kind: 'requirement', statement: 'Shelf at least 19 mm', status: 'proposed', links: [{ kind: 'part', id: 'fb' }], translations: { base: 'en' } }
  ]
})

/** Start in a window language, load the shelf unit with its texts stated German, and hold its project file */
async function start(page: Page, lang: 'de' | 'en', content: string): Promise<void> {
  await page.addInitScript((l) => { try { localStorage.setItem('abrichten-language', l) } catch { /* */ } }, lang)
  await fakeDesignMain(page, content)
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  await page.waitForFunction(() => (window as any).__projectStore && (window as any).__designStore)
  await page.evaluate((p) => window.__projectStore.getState().loadProject(p), { ...musterregal(), textLanguage: 'de' })
  await page.evaluate((path) => window.__uiStore.setState({ projectFile: { path, target: path, hash: 'h' } }), PROJECT_PATH)
  await page.waitForFunction(() => (window as any).__designFake.reads > 0)
  await page.getByTestId('hud-design').click()
}
const entry = (page: Page, id: string) => page.getByTestId('design-entry').and(page.locator(`[data-id="${id}"]`))
async function openEntry(page: Page, id: string): Promise<void> {
  const e = entry(page, id)
  if ((await e.getAttribute('open')) === null) await e.getByTestId('design-entry-row').click()
}

test('in the English window a German entry stands in German with its tag; a person writes the English beside it, and no door moves', async ({ page }) => {
  await start(page, 'en', JSON.stringify(ENTRIES(), null, 2))
  const statement = entry(page, 'E1').getByTestId('design-statement')
  await expect(statement).toHaveAttribute('data-own', 'false')
  await expect(statement).toContainText('Seiten aus 18 mm Multiplex')
  // the tag is the mark every text carries (components/ui/ShownText)
  await expect(statement.locator('[data-text-mark="other"]')).toHaveText('DE')
  // the English entry stands as it is
  await expect(entry(page, 'E2').getByTestId('design-statement')).toHaveAttribute('data-own', 'true')

  // what a script translated reads as such; the person's wording stands as said, its translation beside it
  await openEntry(page, 'E1')
  const reason = entry(page, 'E1').getByTestId('design-reason-why').getByTestId('entry-text')
  await expect(reason).toHaveText(/Edges stay visible/)
  await expect(reason).toHaveAttribute('data-unread', 'script')
  const wording = entry(page, 'E1').getByTestId('design-wording')
  await expect(wording.getByTestId('entry-quote')).toContainText('Beide Seiten aus Multiplex.')
  await expect(wording.getByTestId('entry-quote-translation')).toContainText('Both sides of multiplex.')

  // both languages side by side: the person writes the English statement and confirms what the script translated
  const before = (await designFile(page)).entries[0]
  await entry(page, 'E1').getByTestId('design-both-languages').click()
  const both = entry(page, 'E1').getByTestId('design-translations')
  await expect(both.getByTestId('design-translation-row')).toHaveCount(3)
  await both.locator('[data-testid="design-translation-input"][data-path="statement"]').fill('Sides of 18 mm multiplex')
  await both.getByTestId('design-translations-save').click()
  await expect(statement).toHaveAttribute('data-own', 'true')
  await expect(statement).toHaveText('Sides of 18 mm multiplex')
  let e1 = (await designFile(page)).entries[0]
  expect(e1.statement).toBe('Seiten aus 18 mm Multiplex')
  expect(e1.translations.en.statement).toEqual({ text: 'Sides of 18 mm multiplex', of: hash('Seiten aus 18 mm Multiplex') })
  // a translation is not what the entry says: its door stamp is as it was
  expect(e1.entered).toEqual(before.entered)
  await both.getByTestId('design-translations-confirm').click()
  await expect(reason).toHaveAttribute('data-unread', '')
  e1 = (await designFile(page)).entries[0]
  expect(e1.translations.en.reason).toEqual({ text: 'Edges stay visible', of: hash('Kanten bleiben sichtbar') })
  expect(e1.translations.en.wording).toEqual({ text: 'Both sides of multiplex.', of: hash('Beide Seiten aus Multiplex.') })
  await expect(both.getByTestId('design-translations-confirm')).toHaveCount(0)
})

test('in the German window an English entry is written in German as its translation; a new entry written in English says so', async ({ page }) => {
  await start(page, 'de', JSON.stringify(ENTRIES(), null, 2))
  const e2 = entry(page, 'E2').getByTestId('design-statement')
  await expect(e2).toHaveAttribute('data-own', 'false')
  await expect(e2.locator('[data-text-mark="other"]')).toHaveText('EN')
  // the German entry's wording was said in German: no translation beside it here
  await openEntry(page, 'E1')
  await expect(entry(page, 'E1').getByTestId('design-wording').getByTestId('entry-quote-translation')).toHaveCount(0)

  // the form writes the window's language: the English text beside each field, the German written as its translation
  await openEntry(page, 'E2')
  await entry(page, 'E2').getByTestId('design-edit').click()
  const form = page.getByTestId('design-form')
  await expect(form).toHaveAttribute('data-writes', 'de')
  await expect(form.getByTestId('design-form-foreign')).toBeVisible()
  await expect(form.getByTestId('design-form-statement')).toHaveValue('')
  await expect(form.getByTestId('design-form-statement')).toHaveAttribute('placeholder', 'EN: Shelf at least 19 mm')
  await form.getByTestId('design-form-statement').fill('Fachboden mindestens 19 mm')
  await form.getByTestId('design-form-save').click()
  await expect(page.getByTestId('design-form')).toHaveCount(0)
  await expect(e2).toHaveAttribute('data-own', 'true')
  await expect(e2).toHaveText('Fachboden mindestens 19 mm')
  const written = (await designFile(page)).entries[1]
  expect(written.statement).toBe('Shelf at least 19 mm')
  expect(written.translations).toEqual({ base: 'en', de: { statement: { text: 'Fachboden mindestens 19 mm', of: hash('Shelf at least 19 mm') } } })
})

test('a new entry written in the English window, in a project whose texts are German, says it is English', async ({ page }) => {
  await start(page, 'en', JSON.stringify(ENTRIES(), null, 2))
  await page.getByTestId('design-new').click()
  const form = page.getByTestId('design-form')
  await expect(form).toHaveAttribute('data-writes', '')
  await form.getByTestId('design-form-statement').fill('Shelf pins or dowels?')
  await form.getByTestId('design-form-save').click()
  await expect(page.getByTestId('design-form')).toHaveCount(0)
  const e3 = (await designFile(page)).entries.find((e: { id: string }) => e.id === 'E3')
  expect(e3.statement).toBe('Shelf pins or dowels?')
  expect(e3.translations).toEqual({ base: 'en' })
  expect(Object.keys(e3).at(-1)).toBe('translations')
  // in the English window it stands as written, with no tag
  await expect(entry(page, 'E3').getByTestId('design-statement')).toHaveAttribute('data-own', 'true')
})
