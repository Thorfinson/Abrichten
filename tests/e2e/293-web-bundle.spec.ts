import { test, expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { unzipSync, zipSync } from 'fflate'
import './helpers'
import { SITE, heldAttachments, heldEntries, heldFile, openEntries, openFile, openFindings, openPage, originStorage, save, sha256, startSite, type Site } from './web-page-site'

/**
 * The project as one bundle, on the web page (spec 11 part 9, criteria 12 and 13; decisions 0354, 0355, 0356). The
 * page is the folder the real scripts make from this worktree's build (./web-page-site), with an invented project.
 *  - In a project of one's own an entry is written and a file attached, in the tab; the band then says that "Save" is
 *    the bundle, and the download holds the project file, the entries and the attachment — and nothing else.
 *  - The bundle opened again gives the same project file byte for byte, the same entries and every attachment with
 *    its hash; saved once more it is the same file, byte for byte.
 *  - A bundle with an attachment no entry names, one an entry names that is missing, a file that is no part of a
 *    project and generated documents says each on loading, and the entries panel keeps saying it.
 *  - The published example still refuses: read only, in its sentence, no file to attach. Saved, it is a bundle with
 *    its entries, and the copy the tab then holds is one's own.
 *  - The page keeps nothing all the while: no request leaves its folder, and the browser's storage stays empty.
 * The pieces without a browser: tests/unit/web-bundle.test.mjs, web-page-entries.test.mjs, bundle.test.mjs.
 */
let site: Site
test.beforeAll(async () => { site = await startSite() })
test.afterAll(async () => { await site?.stop() })

const SHEET = Buffer.from([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37, 0, 1, 2, 3, 255, 254])
const PHOTO = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 9, 8, 7, 6, 5])
const EXAMPLE_SENTENCE = 'the published example is shown and not changed; in a project of your own you write entries here, and they stay in this tab until you save'
const welcome = (page: Page) => page.getByRole('dialog', { name: 'Welcome to Abrichten' })
const toast = (page: Page) => page.getByTestId('app-toast')
/** The load report, closed when it shows (a field the app does not know is named once per project and visit) */
async function closeLoadReport(page: Page) {
  const report = page.getByTestId('load-changes')
  // in the page or not: the element that carries the id wraps the dialog and has no size of its own
  await report.waitFor({ state: 'attached', timeout: 3000 }).catch(() => {})
  if (await report.count()) await report.getByRole('button', { name: 'Close' }).first().click()
  await expect(report).toHaveCount(0)
}
/** The page with a project file of one's own opened */
async function withOwnProject(page: Page) {
  const seen = await openPage(page, site)
  await welcome(page).getByRole('button', { name: 'Empty project' }).click()
  await openFile(page, 'Mein Regal.abrichten.json', site.projectFile)
  await expect.poll(async () => (await heldFile(page))?.target).toBe('web:file:Mein Regal.abrichten.json')
  await closeLoadReport(page)
  return seen
}
const entryRow = (panel: ReturnType<Page['getByRole']>, id: string) => panel.locator(`[data-testid="design-entry"][data-id="${id}"]`)

test('an entry and an attachment added to a project of one\'s own are in the downloaded bundle, which opens again byte for byte', async ({ page, context }) => {
  test.setTimeout(120_000)
  const { requests, errors } = await withOwnProject(page)
  // a project file alone: no entries, "Save" is the project file, and the band has nothing more to say
  await expect(page.getByTestId('hud-design')).toHaveCount(0)
  await expect(page.getByTestId('web-page-save')).toHaveCount(0)

  // the first entry: a finding accepted, which makes the entries, in the tab
  const list = await openFindings(page)
  const row = list.locator('[data-testid="finding"][data-finding-key="statics:fb"]')
  await row.locator('button').first().click()
  await row.getByTestId('finding-accept').click()
  await row.getByTestId('finding-reason-input').fill('Der Fachboden trägt nur leichte Dinge.')
  await row.getByTestId('finding-reason-input').press('Enter')
  await expect(row).toHaveAttribute('data-state', 'accepted')
  // another finding marked as seen: the window's own mark, which is no entry and never part of a bundle
  const seen = list.locator('[data-testid="finding"][data-finding-key="sameMaterial:size:carcass:bo,fb"]')
  await seen.locator('button').first().click()
  await seen.getByTestId('finding-seen').click()
  await expect(seen).toHaveAttribute('data-state', 'seen')
  expect(await page.evaluate(() => localStorage.getItem('abrichten-findings-seen'))).toContain('sameMaterial:size:carcass:bo,fb')

  // then an entry written in the entries panel, and a file attached to it
  const panel = await openEntries(page)
  await expect(panel.getByTestId('design-read-only')).toHaveCount(0)
  await expect(panel.getByTestId('design-entry')).toHaveCount(1)
  await panel.getByTestId('design-new').click()
  await panel.getByTestId('design-form-kind').selectOption('source')
  await panel.getByTestId('design-form-statement').fill('Datenblatt des Backofens')
  await panel.getByTestId('design-form-save').click()
  await expect(panel.getByTestId('design-entry')).toHaveCount(2)
  const e2 = entryRow(panel, 'E2')
  await e2.getByTestId('design-entry-row').click()
  // a kind of file an entry does not take is refused in words, and nothing is stored
  let chooser = page.waitForEvent('filechooser')
  await e2.getByTestId('design-attach').click()
  await (await chooser).setFiles({ name: 'setup.exe', mimeType: 'application/octet-stream', buffer: Buffer.from('MZ') })
  await expect(toast(page)).toHaveText('setup.exe: an entry does not take this kind of file. Taken are pdf, jpg, jpeg, png, webp, gif, heic, heif, txt.')
  expect(await heldAttachments(page)).toEqual([])
  // a data sheet: listed with the entry, by the name it was added under, with its kind and size
  chooser = page.waitForEvent('filechooser')
  await e2.getByTestId('design-attach').click()
  await (await chooser).setFiles({ name: 'Datenblatt Backofen.pdf', mimeType: 'application/pdf', buffer: SHEET })
  const attached = e2.getByTestId('design-attachment')
  await expect(attached).toHaveAttribute('data-state', 'present')
  await expect(attached).toContainText('Datenblatt Backofen.pdf (PDF, 14 B)')
  await expect(attached).toHaveAttribute('data-hash', sha256(SHEET))
  // on the page a file is handed back as a download; opening it with a program is the desktop app's
  await expect(attached.getByTestId('design-attachment-open')).toHaveCount(0)
  const back = page.waitForEvent('download')
  await attached.getByTestId('design-attachment-save').click()
  const file = await back
  expect(file.suggestedFilename()).toBe('Datenblatt Backofen.pdf')
  expect(sha256(await readFile((await file.path())!))).toBe(sha256(SHEET))
  await panel.getByRole('button', { name: 'Close' }).first().click()

  // the band says which "Save" it is now, and the work in the tab counts as unsaved
  await expect(page.getByTestId('web-page-save')).toHaveText('With its entries and attachments, as one bundle (.abrichten.zip).')
  await expect(page.getByText('Unsaved changes')).toBeVisible()
  const entriesHash = await heldEntries(page)

  // "Save": one bundle, named after the project, with the layout's files and nothing else
  const first = await save(page)
  expect(first.name).toBe('Musterregal.abrichten.zip')
  await expect(toast(page)).toContainText('Downloaded as a bundle: Musterregal.abrichten.zip')
  await expect(page.getByText('Unsaved changes')).toHaveCount(0)
  const members = unzipSync(first.bytes)
  const sheetPath = `attachments/${sha256(SHEET)}.pdf`
  expect(Object.keys(members).sort()).toEqual(['Musterregal.abrichten.entwurf.json', 'Musterregal.abrichten.json', sheetPath].sort())
  expect(sha256(members[sheetPath])).toBe(sha256(SHEET))
  expect(sha256(members['Musterregal.abrichten.entwurf.json'])).toBe(entriesHash)
  const entries = JSON.parse(Buffer.from(members['Musterregal.abrichten.entwurf.json']).toString('utf8'))
  expect(entries.entries.map((e: any) => [e.id, e.kind, e.status])).toEqual([['E1', 'decision', 'inModel'], ['E2', 'source', 'proposed']])
  expect(entries.entries[0].links).toMatchObject([{ kind: 'finding', id: 'statics:fb' }])
  expect(entries.entries[1].attachments).toEqual([{ hash: sha256(SHEET), type: 'application/pdf', name: 'Datenblatt Backofen.pdf' }])
  // written through the door "window" by a person, as in the desktop app
  expect(entries.entries.map((e: any) => [e.entered.via, e.provenance.agent])).toEqual([['window', 'person'], ['window', 'person']])
  // the project file in it is the project as the page saves it: the file that was opened, unchanged byte for byte
  expect(sha256(members['Musterregal.abrichten.json'])).toBe(sha256(site.projectFile))
  // never in a bundle: the window's own marks (the finding marked as seen lives in the page's memory), the settings
  for (const [name, bytes] of Object.entries(members)) {
    const text = Buffer.from(bytes).toString('latin1')
    for (const mark of ['abrichten-findings-seen', 'abrichten-settings', 'abrichten-language', 'abrichten-welcomed', '"seen":true']) expect(text.includes(mark), `${name}: ${mark}`).toBe(false)
  }
  expect(Object.keys(JSON.parse(Buffer.from(members['Musterregal.abrichten.entwurf.json']).toString('utf8'))).sort()).toEqual(['entries', 'format', 'lastEntryNo', 'project', 'version'])
  // the tab holds what was saved, under the project's name
  expect(await heldFile(page)).toEqual({ path: 'Musterregal.abrichten.json', target: 'web:file:Musterregal.abrichten.json', hash: sha256(members['Musterregal.abrichten.json']) })

  // opened again, in another tab: the same project file byte for byte, the same entries, every attachment with its hash
  const again = await context.newPage()
  await openPage(again, site)
  await welcome(again).getByRole('button', { name: 'Empty project' }).click()
  await openFile(again, first.name, first.bytes, 'application/zip')
  await expect.poll(async () => (await heldFile(again))?.hash).toBe(sha256(members['Musterregal.abrichten.json']))
  await closeLoadReport(again)
  await expect.poll(() => heldEntries(again)).toBe(entriesHash)
  expect(await heldAttachments(again)).toEqual([{ name: `${sha256(SHEET)}.pdf`, size: SHEET.length, hash: sha256(SHEET) }])
  const reopened = await openEntries(again)
  await expect(reopened.getByTestId('design-entry')).toHaveCount(2)
  await expect(reopened.getByTestId('design-attachment-notices')).toHaveCount(0)
  await entryRow(reopened, 'E2').getByTestId('design-entry-row').click()
  await expect(entryRow(reopened, 'E2').getByTestId('design-attachment')).toHaveAttribute('data-state', 'present')
  // the acceptance is read against this tab's own checks
  await reopened.getByRole('button', { name: 'Close' }).first().click()
  const listAgain = await openFindings(again)
  await expect(listAgain.locator('[data-testid="finding"][data-finding-key="statics:fb"]')).toHaveAttribute('data-state', 'accepted')
  await expect(again.getByTestId('web-page-save')).toBeVisible()
  // saved once more without a change: the same bundle, every file of it byte for byte
  const second = await save(again)
  expect(second.name).toBe(first.name)
  const membersAgain = unzipSync(second.bytes)
  expect(Object.keys(membersAgain).sort()).toEqual(Object.keys(members).sort())
  for (const name of Object.keys(members)) expect(sha256(membersAgain[name]), name).toBe(sha256(members[name]))
  expect(sha256(second.bytes)).toBe(sha256(first.bytes))

  // the page kept nothing and sent nothing: every request went to its own folder, the origin's storage is empty
  expect(requests.filter((u) => !u.startsWith(`${site.origin}${SITE}/`))).toEqual([])
  expect(await originStorage(page, site)).toEqual({ local: [], session: [], databases: [], caches: [], cookies: [] })
  expect(errors).toEqual([])
})

test('a bundle says on loading which attachment no entry names and which is missing, and what in the zip is no part of a project', async ({ page }) => {
  test.setTimeout(90_000)
  const entries = { format: 'abrichten-entwurf', version: 1, project: { id: 'musterregal' }, lastEntryNo: 1, entries: [
    { id: 'E1', kind: 'source', statement: 'Datenblatt des Backofens', status: 'proposed', attachments: [
      { hash: sha256(SHEET), type: 'application/pdf', name: 'Datenblatt Backofen.pdf' },
      { hash: 'b'.repeat(64), type: 'image/png', name: 'Skizze Nische.png' }
    ] }
  ] }
  const zip = zipSync({
    'Musterregal.abrichten.json': site.projectFile,
    'Musterregal.abrichten.entwurf.json': Buffer.from(JSON.stringify(entries, null, 2)),
    [`attachments/${sha256(SHEET)}.pdf`]: SHEET,
    [`attachments/${sha256(PHOTO)}.jpg`]: PHOTO,
    'documents/Musterregal_cut_list.csv': Buffer.from('Nr;Name\n'),
    'notiz.txt': Buffer.from('nicht Teil des Projekts')
  })
  const { errors } = await openPage(page, site)
  await welcome(page).getByRole('button', { name: 'Empty project' }).click()
  await openFile(page, 'von der Baustelle.zip', zip, 'application/zip')
  // a zip by its bytes, whatever it is named; held under its project file's name
  await expect.poll(async () => (await heldFile(page))?.target).toBe('web:file:Musterregal.abrichten.json')
  // said on loading, each in its sentence, none replacing another
  await expect(toast(page)).toContainText('In the zip file and no part of a project, not read: notiz.txt.')
  await expect(toast(page)).toContainText('1 generated documents (documents/) were not read: the page keeps none; export them again from the project.')
  await expect(toast(page)).toContainText('Attachments missing (an entry names them, the file is not there): Skizze Nische.png (E1).')
  await expect(toast(page)).toContainText(`Attachments no entry names are kept: JPG ${sha256(PHOTO).slice(0, 8)}….`)
  await closeLoadReport(page)

  // and it stays said in the entries panel, where it is dealt with
  const panel = await openEntries(page)
  await expect(panel.getByTestId('design-attachments-missing').locator('li')).toHaveText(['Skizze Nische.png (E1) – missing: the file is not in attachments/'])
  const unnamed = panel.getByTestId('design-attachments-unnamed').locator('li')
  await expect(unnamed).toHaveCount(1)
  await expect(unnamed).toContainText(`JPG ${sha256(PHOTO).slice(0, 8)}… (9 B)`)
  const e1 = entryRow(panel, 'E1')
  await e1.getByTestId('design-entry-row').click()
  await expect(e1.getByTestId('design-attachment')).toHaveCount(2)
  await expect(e1.locator('[data-testid="design-attachment"][data-state="present"]')).toContainText('Datenblatt Backofen.pdf')
  const missing = e1.locator('[data-testid="design-attachment"][data-state="missing"]')
  await expect(missing).toContainText('Skizze Nische.png (PNG) – missing: the file is not in attachments/')
  await expect(missing.getByTestId('design-attachment-save')).toHaveCount(0)
  // kept: the file no entry names is in the tab, can be handed back as the file it is …
  const back = page.waitForEvent('download')
  await unnamed.getByTestId('design-attachment-save').click()
  expect(sha256(await readFile((await (await back).path())!))).toBe(sha256(PHOTO))
  // … and is in what "Save" downloads; what was no part of a project is not (the panel is a dialog over the toolbar)
  await panel.getByRole('button', { name: 'Close' }).first().click()
  const kept = unzipSync((await save(page)).bytes)
  expect(Object.keys(kept).sort()).toEqual(['Musterregal.abrichten.entwurf.json', 'Musterregal.abrichten.json', `attachments/${sha256(SHEET)}.pdf`, `attachments/${sha256(PHOTO)}.jpg`].sort())
  expect(sha256(kept['Musterregal.abrichten.entwurf.json'])).toBe(sha256(JSON.stringify(entries, null, 2)))

  // dealt with on purpose: the entry lets go of the missing file, and the file no entry names is deleted
  await openEntries(page)
  await e1.getByTestId('design-entry-row').click()
  await missing.getByTestId('design-attachment-detach').click()
  await expect(panel.getByTestId('design-attachments-missing')).toHaveCount(0)
  await unnamed.getByTestId('design-attachment-remove').click()
  await expect(panel.getByTestId('design-attachment-notices')).toHaveCount(0)
  await expect(toast(page)).toContainText(`File deleted: JPG ${sha256(PHOTO).slice(0, 8)}…`)
  // a file taken from its entry is not deleted with it: kept, and named
  await e1.getByTestId('design-attachment-detach').click()
  await expect(panel.getByTestId('design-attachments-unnamed').locator('li')).toContainText(`PDF ${sha256(SHEET).slice(0, 8)}…`)
  await expect(toast(page)).toContainText(`Attachments no entry names are kept: PDF ${sha256(SHEET).slice(0, 8)}….`)
  expect((await heldAttachments(page)).map((f) => f.name)).toEqual([`${sha256(SHEET)}.pdf`])
  expect(errors).toEqual([])
})

test('the published example still refuses: read only in its sentence, no file to attach; saved, it is a bundle and one\'s own', async ({ page }) => {
  test.setTimeout(90_000)
  const { errors } = await openPage(page, site, `${SITE}/?example=example-kitchen`)
  await expect.poll(async () => (await heldFile(page))?.target).toBe('web:example:example-kitchen')
  await closeLoadReport(page)
  const published = await readFile(join(site.dir, 'site', 'examples', 'example-kitchen', 'example-kitchen.abrichten.entwurf.json'))
  let panel = await openEntries(page)
  await expect(panel.getByTestId('design-read-only')).toHaveText(`Read only: ${EXAMPLE_SENTENCE}`)
  await expect(panel.getByTestId('design-entry')).toHaveCount(5)
  await entryRow(panel, 'E1').getByTestId('design-entry-row').click()
  for (const action of ['design-new', 'design-edit', 'design-attach', 'design-attachment-detach', 'design-confirm', 'design-set-status']) {
    await expect(panel.getByTestId(action), action).toHaveCount(0)
  }
  // the published entries name no file: nothing is missing there
  await expect(panel.getByTestId('design-attachment-notices')).toHaveCount(0)
  await panel.getByRole('button', { name: 'Close' }).first().click()
  const list = await openFindings(page)
  const row = list.locator('[data-testid="finding"][data-finding-key="statics:fb"]')
  await row.locator('button').first().click()
  await expect(row.getByTestId('finding-accept')).toBeDisabled()
  await expect(row.getByTestId('finding-accept')).toHaveAttribute('title', EXAMPLE_SENTENCE)
  // asked of the bridge all the same: refused, in the same sentence, and nothing changes
  const refused = await page.evaluate(async () => {
    const api = (window as any).electronAPI
    const target = window.__uiStore.getState().projectFile.target
    const tries = [api.designWrite(target, '{}', null), api.attachmentAdd(target, 'a.pdf', new Uint8Array([1])), api.attachmentRemove(target, 'x')]
    return Promise.all(tries.map((p: Promise<unknown>) => p.then(() => 'written', (err: Error) => err.message)))
  })
  expect(refused).toEqual([EXAMPLE_SENTENCE, EXAMPLE_SENTENCE, EXAMPLE_SENTENCE])
  expect(await heldEntries(page)).toBe(sha256(published))

  // the example has entries, so "Save" is the bundle: the published entries as they are
  await expect(page.getByTestId('web-page-save')).toBeVisible()
  const saved = await save(page)
  expect(saved.name).toBe('Musterregal.abrichten.zip')
  const members = unzipSync(saved.bytes)
  expect(Object.keys(members).sort()).toEqual(['Musterregal.abrichten.entwurf.json', 'Musterregal.abrichten.json'])
  expect(sha256(members['Musterregal.abrichten.entwurf.json'])).toBe(sha256(published))
  // what the tab holds now is the saved copy, a project of one's own: its entries can be written
  expect((await heldFile(page))?.target).toBe('web:file:Musterregal.abrichten.json')
  await expect(page.getByTestId('web-page-example-note')).toHaveCount(0)
  panel = await openEntries(page)
  await expect(panel.getByTestId('design-read-only')).toHaveCount(0)
  await expect(panel.getByTestId('design-new')).toBeVisible()
  expect(errors).toEqual([])
})
