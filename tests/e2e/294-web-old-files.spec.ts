import { test, expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { unzipSync, zipSync } from 'fflate'
import './helpers'
import { openFinding } from './findings-helpers'
import { heldAttachments, heldEntries, heldFile, openEntries, openFile, openFindings, openPage, originStorage, save, sha256, startSite, type Site } from './web-page-site'

/**
 * Old files on the web page, and a project that is held once it is saved (spec 11 criterion 15; decisions 0354, 0356).
 *  - A project file without entries or attachments opens and saves as before: "Save" is the project file, the same
 *    bytes, and nothing of the bundle shows.
 *  - An entries file written before attachments existed, in a bundle: its entries read as before — the door each came
 *    through, what each accepts — and it is saved again byte for byte as it was.
 *  - A project no file is held for is held once it is saved: then a finding can be accepted. What is written in the
 *    tab since counts as unsaved, and the browser asks before the tab is left.
 * The bundle itself: 293-web-bundle.spec.ts. Without a browser: tests/unit/web-bundle.test.mjs.
 */
let site: Site
test.beforeAll(async () => { site = await startSite() })
test.afterAll(async () => { await site?.stop() })

const welcome = (page: Page) => page.getByRole('dialog', { name: 'Welcome to Abrichten' })
async function closeLoadReport(page: Page) {
  const report = page.getByTestId('load-changes')
  // in the page or not: the element that carries the id wraps the dialog and has no size of its own
  await report.waitFor({ state: 'attached', timeout: 3000 }).catch(() => {})
  if (await report.count()) await report.getByRole('button', { name: 'Close' }).first().click()
  await expect(report).toHaveCount(0)
}
const NO_FILE = 'Save or open the project as a file first: an acceptance is an entry in the entries file, and that lies beside the project file'

test('a project file without entries or attachments opens and saves as before: the project file, the same bytes', async ({ page }) => {
  const { errors } = await openPage(page, site)
  await welcome(page).getByRole('button', { name: 'Empty project' }).click()
  await openFile(page, 'Musterregal.abrichten.json', site.projectFile)
  await expect.poll(async () => (await heldFile(page))?.hash).toBe(sha256(site.projectFile))
  await closeLoadReport(page)
  // nothing of the bundle shows: no entries, no attachments, and the band says what it said
  await expect(page.getByTestId('hud-design')).toHaveCount(0)
  await expect(page.getByTestId('web-page-save')).toHaveCount(0)
  await expect(page.getByTestId('web-page-line')).toHaveText('Web page – nothing is kept. “Save” downloads the project.')
  expect(await heldAttachments(page)).toEqual([])
  // "Save": the project file, under the project's name, with the bytes it had
  const saved = await save(page)
  expect(saved.name).toBe('Musterregal.abrichten.json')
  expect(sha256(saved.bytes)).toBe(sha256(site.projectFile))
  expect(await heldFile(page)).toEqual({ path: 'Musterregal.abrichten.json', target: 'web:file:Musterregal.abrichten.json', hash: sha256(site.projectFile) })
  // changed and saved: still a project file, never a zip
  await page.evaluate(() => window.__projectStore.getState().setProjectName('Mein Regal'))
  await expect(page.getByText('Unsaved changes')).toBeVisible()
  const renamed = await save(page)
  expect(renamed.name).toBe('Mein Regal.abrichten.json')
  expect(JSON.parse(renamed.bytes.toString('utf8')).name).toBe('Mein Regal')
  await expect(page.getByText('Unsaved changes')).toHaveCount(0)
  await expect(page.getByTestId('web-page-save')).toHaveCount(0)
  expect(await originStorage(page, site)).toEqual({ local: [], session: [], databases: [], caches: [], cookies: [] })
  expect(errors).toEqual([])
})

test('an entries file written before attachments existed reads as before in a bundle, and is saved byte for byte as it was', async ({ page }) => {
  test.setTimeout(60_000)
  // the invented project's own entries file, with provenance and the doors its entries came through
  const entries = await readFile(join(site.dir, 'privat', 'Musterregal', 'Musterregal.abrichten.entwurf.json'))
  expect(entries.toString('utf8')).not.toContain('attachments')
  const zip = zipSync({ 'Musterregal.abrichten.json': site.projectFile, 'Musterregal.abrichten.entwurf.json': entries })
  const { errors } = await openPage(page, site)
  await welcome(page).getByRole('button', { name: 'Empty project' }).click()
  await openFile(page, 'Musterregal.abrichten.zip', zip, 'application/zip')
  await expect.poll(() => heldEntries(page)).toBe(sha256(entries))
  await closeLoadReport(page)
  const panel = await openEntries(page)
  await expect(panel.getByTestId('design-entry')).toHaveCount(5)
  // as the desktop app reads the same file: who decided, and the door each entry came through
  await expect(panel).toContainText('K. Meier')
  await expect(panel.locator('[data-testid="design-entry"][data-id="E2"]').getByTestId('design-door')).toHaveAttribute('data-door', 'script')
  // nothing about attachments where there are none, and nothing to say on loading
  await expect(panel.getByTestId('design-attachment-notices')).toHaveCount(0)
  await expect(panel.getByTestId('design-attachment')).toHaveCount(0)
  await expect(page.getByTestId('app-toast')).toHaveCount(0)
  // in a project of one's own they can be written; here nothing is
  await expect(panel.getByTestId('design-read-only')).toHaveCount(0)
  await panel.getByRole('button', { name: 'Close' }).first().click()
  // the entry that accepts a finding accepts it here too
  const list = await openFindings(page)
  await expect(list.locator('[data-testid="finding"][data-finding-key="sameMaterial:size:carcass:bo,fb"]')).toHaveAttribute('data-state', 'accepted')
  // saved without a change: both files byte for byte as they were
  const saved = await save(page)
  expect(saved.name).toBe('Musterregal.abrichten.zip')
  const members = unzipSync(saved.bytes)
  expect(Object.keys(members).sort()).toEqual(['Musterregal.abrichten.entwurf.json', 'Musterregal.abrichten.json'])
  expect(sha256(members['Musterregal.abrichten.entwurf.json'])).toBe(sha256(entries))
  expect(sha256(members['Musterregal.abrichten.json'])).toBe(sha256(site.projectFile))
  expect(errors).toEqual([])
})

test('a project is held once it is saved; what is written in the tab since is unsaved, and the browser asks before the tab is left', async ({ page }) => {
  test.setTimeout(60_000)
  await openPage(page, site)
  await welcome(page).getByRole('button', { name: 'Empty project' }).click()
  // a project no file is held for (a new one, the sample): the invented shelf, come in without a file
  await page.evaluate((project) => { window.__projectStore.getState().loadProject(project) }, JSON.parse(site.projectFile.toString('utf8')))
  await closeLoadReport(page)
  expect(await heldFile(page)).toBeNull()
  let list = await openFindings(page)
  let row = list.locator('[data-testid="finding"][data-finding-key="statics:fb"]')
  await openFinding(row)
  // as in the desktop app: an acceptance needs a project file. On the page that is the next "Save"
  await expect(row.getByTestId('finding-accept')).toBeDisabled()
  await expect(row.getByTestId('finding-accept')).toHaveAttribute('title', NO_FILE)
  const saved = await save(page)
  expect(saved.name).toBe('Musterregal.abrichten.json')
  expect((await heldFile(page))?.target).toBe('web:file:Musterregal.abrichten.json')
  await expect(page.getByText('Unsaved changes')).toHaveCount(0)
  // held: the finding can be accepted, and the entry lives in the tab
  list = await openFindings(page)
  row = list.locator('[data-testid="finding"][data-finding-key="statics:fb"]')
  await openFinding(row)
  await expect(row.getByTestId('finding-accept')).toBeEnabled()
  await row.getByTestId('finding-accept').click()
  await row.getByTestId('finding-reason-input').fill('Trägt nur leichte Dinge.')
  await row.getByTestId('finding-reason-input').press('Enter')
  await expect(row).toHaveAttribute('data-state', 'accepted')
  await expect(page.getByTestId('hud-design')).toBeVisible()
  // the project itself is saved; the entry is not, and nothing else holds it
  await expect(page.getByText('Unsaved changes')).toBeVisible()
  await expect(page.getByTestId('web-page-save')).toBeVisible()
  const asked: string[] = []
  page.on('dialog', (d) => { asked.push(d.type()); void d.dismiss() })
  // "Open" over it asks first, as for unsaved changes of the project
  await page.getByTitle(/^Open \(/).click()
  await expect.poll(() => asked).toEqual(['confirm'])
  // so does leaving the tab; staying keeps the entry
  await page.evaluate(() => { window.location.reload() })
  await expect.poll(() => asked).toEqual(['confirm', 'beforeunload'])
  expect(await heldEntries(page)).not.toBeNull()
  // saved: the bundle, and nothing is unsaved any more
  const bundle = await save(page)
  expect(bundle.name).toBe('Musterregal.abrichten.zip')
  await expect(page.getByText('Unsaved changes')).toHaveCount(0)
  expect(Object.keys(unzipSync(bundle.bytes)).sort()).toEqual(['Musterregal.abrichten.entwurf.json', 'Musterregal.abrichten.json'])
})
