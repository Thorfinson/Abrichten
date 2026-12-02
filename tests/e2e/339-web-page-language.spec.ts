import { test, expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import './helpers'
import { SITE, heldFile, openPage, startSite, type Site } from './web-page-site'

/**
 * The web page's language (spec 13, decision 0426): the page opens in the language its address names (?lang=de or
 * ?lang=en, beside the example's own ?example=), else in the browser's; the settings switch changes it for the tab, and
 * a reload opens in the address's again. The example's decisions log, handed over from the entries panel without
 * provenance, is in the page's language and is the page the repository publishes for it: decisions-log.md in the
 * language the project's texts are written in, decisions-log.<other>.md beside it.
 * The folder is the one the scripts make, for real: an invented private project whose texts are German with English
 * beside some (tests/example-shelf.mjs --two-languages) goes through scripts/publish-example.mjs --lang en,de, and
 * scripts/build-pages.mjs assembles the folder from this worktree's build (tests/e2e/web-page-site.ts). The browser is
 * headless; the scripts run without a window.
 */
let site: Site
test.beforeAll(async () => { site = await startSite({ twoLanguages: true, lang: 'en,de' }) })
test.afterAll(async () => { await site?.stop() })

const BAND = { de: 'Webseite – nichts wird aufbewahrt. „Speichern“ lädt das Projekt herunter.', en: 'Web page – nothing is kept. “Save” downloads the project.' }
const PANEL = { de: 'Entwurfseinträge', en: 'Design entries' }
const CLOSE = { de: 'Schließen', en: 'Close' }
/** The published pages of the decisions log: German, the language of the texts, and English beside it */
const LOG = { de: 'decisions-log.md', en: 'decisions-log.en.md' }
const publishedLog = (lang: 'de' | 'en') => readFile(join(site.dir, 'site', 'examples', 'example-kitchen', LOG[lang]), 'utf8')
const projectName = (page: Page) => page.evaluate(() => window.__projectStore.getState().project.name as string)

/** The example opened from the address, its load report closed in the page's language */
async function openExample(page: Page, query: string, lang: 'de' | 'en') {
  const seen = await openPage(page, site, `${SITE}/${query}`)
  await expect.poll(() => projectName(page)).toBe('Musterregal')
  expect((await heldFile(page))?.target).toBe('web:example:example-kitchen')
  const report = page.getByTestId('load-changes')
  await expect(report).toContainText(lang === 'de' ? 'werkstattNotiz – unbekanntes Feld' : 'werkstattNotiz – unknown field')
  await report.getByRole('button', { name: CLOSE[lang] }).first().click()
  await expect(report).toHaveCount(0)
  return seen
}

/** The entries panel, by its title in the page's language */
async function entries(page: Page, lang: 'de' | 'en') {
  const panel = page.getByRole('dialog', { name: PANEL[lang] })
  if (!(await panel.isVisible())) await page.getByTestId('hud-design').click()
  await expect(panel).toBeVisible()
  return panel
}
const statement = (page: Page, id: string) => page.getByTestId('design-entry').and(page.locator(`[data-id="${id}"]`)).getByTestId('design-statement')

/** The decisions log the entries panel hands over, without provenance: its name and its text */
async function exportedLog(page: Page, lang: 'de' | 'en'): Promise<{ name: string; text: string }> {
  const panel = await entries(page, lang)
  await panel.getByTestId('design-log-no-provenance').check()
  const download = page.waitForEvent('download')
  await panel.getByTestId('design-log-export').click()
  const file = await download
  return { name: file.suggestedFilename(), text: await readFile((await file.path())!, 'utf8') }
}

test('?lang=de opens the page in German over an English browser, beside ?example=; the decisions log it offers is the German one published', async ({ page }) => {
  const { requests, errors } = await openExample(page, '?example=example-kitchen&lang=de', 'de')
  // the address stays as it was given: both parameters
  expect(page.url()).toBe(`${site.origin}${SITE}/?example=example-kitchen&lang=de`)
  await expect(page.getByTestId('web-page-line')).toHaveText(BAND.de)
  // the example's texts in German: its own
  await entries(page, 'de')
  await expect(statement(page, 'E1')).toHaveText('Seiten aus 18 mm Multiplex')
  await expect(statement(page, 'E1')).toHaveAttribute('data-own', 'true')
  // the decisions log in the page's language: byte for byte the page published for it
  const log = await exportedLog(page, 'de')
  expect(log.name).toBe('decisions-log.md')
  expect(log.text.startsWith('# Entscheidungsprotokoll: Musterregal\n'), log.text.slice(0, 80)).toBe(true)
  expect(log.text === await publishedLog('de'), 'the German log: the same bytes as published').toBe(true)
  // the page fetched nothing outside its folder, and the example's two files only
  expect(requests.filter((u) => !u.startsWith(`${site.origin}${SITE}/`))).toEqual([])
  expect(requests.filter((u) => u.includes('/examples/'))).toEqual([
    `${site.origin}${SITE}/examples/example-kitchen/example-kitchen.abrichten.json`,
    `${site.origin}${SITE}/examples/example-kitchen/example-kitchen.abrichten.entwurf.json`
  ])
  expect(errors).toEqual([])
})

test.describe('in a German browser', () => {
  test.use({ locale: 'de-DE' })

  test('?lang=en opens the page in English, before ?example= too; the example\'s English stands, and the decisions log is the English one published', async ({ page }) => {
    const { errors } = await openExample(page, '?lang=en&example=example-kitchen', 'en')
    await expect(page.getByTestId('web-page-line')).toHaveText(BAND.en)
    await entries(page, 'en')
    // the English a person read in the window; a script's, read by no one, marked; a text without English, with its tag
    await expect(statement(page, 'E1')).toHaveText('Sides of 18 mm multiplex')
    await expect(statement(page, 'E1')).toHaveAttribute('data-own', 'true')
    await expect(statement(page, 'E3')).toContainText('Back panel nailed or grooved?')
    await expect(statement(page, 'E3')).toHaveAttribute('data-unread', 'script')
    await expect(statement(page, 'E2')).toContainText('Fachboden mindestens 18 mm')
    await expect(statement(page, 'E2').locator('[data-text-mark="other"]')).toHaveText('DE')
    const log = await exportedLog(page, 'en')
    expect(log.text.startsWith('# Decisions log: Sample shelf\n'), log.text.slice(0, 80)).toBe(true)
    expect(log.text === await publishedLog('en'), 'the English log: the same bytes as published').toBe(true)
    expect(errors).toEqual([])
  })

  test('without ?lang=, or with a language the window does not speak, the page opens in the browser\'s', async ({ page }) => {
    await openPage(page, site, `${SITE}/?lang=fr`)
    await expect(page.getByRole('dialog', { name: 'Willkommen bei Abrichten' })).toBeVisible()
  })
})

test.describe('in a browser that speaks neither', () => {
  test.use({ locale: 'fr-FR' })

  test('the page opens in English, and ?lang=de in German', async ({ page }) => {
    await openPage(page, site, `${SITE}/`)
    await expect(page.getByRole('dialog', { name: 'Welcome to Abrichten' })).toBeVisible()
    await page.goto(`${site.origin}${SITE}/?lang=de`)
    await page.waitForFunction(() => !!window.__projectStore && !!window.__uiStore)
    await expect(page.getByRole('dialog', { name: 'Willkommen bei Abrichten' })).toBeVisible()
  })
})

test('the settings switch changes the language for the tab; the address is not changed, and a reload opens in its language again', async ({ page }) => {
  await openExample(page, '?example=example-kitchen&lang=de', 'de')
  await page.getByRole('button', { name: 'Einstellungen', exact: true }).click()
  await page.getByRole('button', { name: 'English', exact: true }).click()
  await page.getByRole('button', { name: CLOSE.en }).last().click()
  await expect(page.getByTestId('web-page-line')).toHaveText(BAND.en)
  expect(page.url()).toBe(`${site.origin}${SITE}/?example=example-kitchen&lang=de`)
  // the example's texts and its decisions log follow: the page offers the log in the language it is in now
  await entries(page, 'en')
  await expect(statement(page, 'E1')).toHaveText('Sides of 18 mm multiplex')
  const log = await exportedLog(page, 'en')
  expect(log.text === await publishedLog('en'), 'after the switch: the English log as published').toBe(true)
  await page.getByRole('dialog', { name: PANEL.en }).getByRole('button', { name: CLOSE.en }).first().click()

  // the page keeps nothing: a reload opens in the language the address names, with the example
  page.on('dialog', (d) => { void d.accept() })
  await page.reload()
  await page.waitForFunction(() => !!window.__projectStore && !!window.__uiStore)
  await expect.poll(() => projectName(page)).toBe('Musterregal')
  await expect(page.getByTestId('load-changes')).toContainText('werkstattNotiz – unbekanntes Feld')
  await page.getByTestId('load-changes').getByRole('button', { name: CLOSE.de }).first().click()
  await expect(page.getByTestId('web-page-line')).toHaveText(BAND.de)
})
