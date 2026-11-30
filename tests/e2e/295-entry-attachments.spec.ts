import { test, expect, type Page } from '@playwright/test'
import { createHash } from 'node:crypto'
import { ENTRIES_NAME, PROJECT_PATH, entries, fakeDesignMain, musterregal } from './design-fixture'

/**
 * The files an entry rests on, in the window of the desktop app (spec 11 part 9; decision 0355). The main process is
 * stood in for, as for the entries file (./design-fixture): a fake that holds the files of attachments/ beside the
 * one project file and records what the window asks of it (src/main/bundleFolder.ts and bundleIpc.ts do it for real,
 * tested in tests/unit/bundle-folder.test.mjs).
 *  - "Add file…" on an entry stores the file through the bridge first, and then writes the entry, which names it by
 *    the hash of its bytes and its type: one write, over the version read.
 *  - The file is listed with the entry; "Open" asks the bridge to open exactly that file, "Save…" hands its bytes to
 *    the export under the name it was added under.
 *  - Taking it from the entry does not delete it: it is kept, listed above the entries and said; "Delete file" removes
 *    it on purpose.
 *  - A file an entry names that is not there is said on loading and stays said in the panel.
 *  - In the assembly workspace the panel reads: no file is added, taken or deleted there.
 *  - Without the bridge's attachment calls, and with entries that name none, the panel is as it was.
 * Invented data: the shelf unit "Musterregal" of the design fixture. On the web page: 293-web-bundle.spec.ts.
 */
const SHEET = Buffer.from([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37, 0, 1, 2, 3, 255, 254])
const sha = (b: Buffer) => createHash('sha256').update(b).digest('hex')
const SHEET_FILE = `${sha(SHEET)}.pdf`

/** Start as ./design-fixture startWithEntries does, with the attachments' part of the bridge stood in too */
async function start(page: Page, content: string | null, files: Record<string, number[]> = {}) {
  await fakeDesignMain(page, content)
  await page.addInitScript(({ path, files }) => {
    const w = window as any
    const fake = w.__attachFake = { files: { ...files } as Record<string, number[]>, added: [] as string[], opened: [] as string[], removed: [] as string[], exported: [] as { name: string; bytes: number[] }[] }
    const sha256 = async (bytes: Uint8Array) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes as Uint8Array<ArrayBuffer>)), (b) => b.toString(16).padStart(2, '0')).join('')
    const TYPES: Record<string, string> = { pdf: 'application/pdf', jpg: 'image/jpeg', txt: 'text/plain' }
    Object.assign(w.electronAPI, {
      attachmentList: async (target: string) => (target !== path ? [] : Promise.all(Object.keys(fake.files).sort().map(async (name) => ({ name, size: fake.files[name].length, hash: await sha256(new Uint8Array(fake.files[name])) })))),
      attachmentAdd: async (_target: string, name: string, bytes: Uint8Array) => {
        const ext = name.split('.').pop()!.toLowerCase()
        const hash = await sha256(bytes)
        fake.files[`${hash}.${ext}`] = Array.from(bytes)
        fake.added.push(name)
        return { hash, type: TYPES[ext], file: `${hash}.${ext}`, size: bytes.length }
      },
      attachmentRead: async (_target: string, file: string) => (fake.files[file] ? new Uint8Array(fake.files[file]) : null),
      attachmentOpen: async (_target: string, file: string) => { fake.opened.push(file) },
      attachmentRemove: async (_target: string, file: string) => { fake.removed.push(file); delete fake.files[file] },
      fileExport: async (content: Uint8Array | string, name: string) => { fake.exported.push({ name, bytes: Array.from(content as Uint8Array) }); return `/Werkstatt/Projekte/${name}` }
    })
  }, { path: PROJECT_PATH, files })
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  await page.waitForFunction(() => (window as any).__projectStore && (window as any).__designStore)
  await page.evaluate((p) => window.__projectStore.getState().loadProject(p), musterregal())
  await page.evaluate((path) => window.__uiStore.setState({ projectFile: { path, target: path, hash: 'h' } }), PROJECT_PATH)
  await page.waitForFunction(() => (window as any).__designFake.reads > 0)
  await page.waitForFunction(() => (window as any).__designStore.getState().attachments !== null)
}
const fake = (page: Page) => page.evaluate(() => { const f = (window as any).__attachFake; return { files: Object.keys(f.files).sort(), added: f.added, opened: f.opened, removed: f.removed, exported: f.exported } })
const written = (page: Page) => page.evaluate(() => (window as any).__designFake.writes as { expected: string | null; content: string }[])
const panelOf = async (page: Page) => {
  await page.getByTestId('hud-design').click()
  const panel = page.getByRole('dialog', { name: 'Entwurfseinträge' })
  await expect(panel).toBeVisible()
  return panel
}
const entry = (panel: ReturnType<Page['getByRole']>, id: string) => panel.locator(`[data-testid="design-entry"][data-id="${id}"]`)
const toast = (page: Page) => page.getByTestId('app-toast')

test('a file is added to an entry, listed with it, opened, saved again, taken from it and deleted on purpose', async ({ page }) => {
  const before = JSON.stringify(entries())
  await start(page, before)
  const panel = await panelOf(page)
  const e2 = entry(panel, 'E2')
  await e2.getByTestId('design-entry-row').click()
  await expect(e2.getByTestId('design-attachment')).toHaveCount(0)

  // stored first, through the bridge, then named by the entry: one write over the version read
  const chooser = page.waitForEvent('filechooser')
  await e2.getByTestId('design-attach').click()
  await (await chooser).setFiles({ name: 'Datenblatt Backofen.pdf', mimeType: 'application/pdf', buffer: SHEET })
  const attached = e2.getByTestId('design-attachment')
  await expect(attached).toHaveAttribute('data-state', 'present')
  await expect(attached).toContainText('Datenblatt Backofen.pdf (PDF, 14 B)')
  expect((await fake(page)).added).toEqual(['Datenblatt Backofen.pdf'])
  const writes = await written(page)
  expect(writes).toHaveLength(1)
  expect(writes[0].expected).toBe(before)
  const file = JSON.parse(writes[0].content)
  expect(file.entries[1].attachments).toEqual([{ hash: sha(SHEET), type: 'application/pdf', name: 'Datenblatt Backofen.pdf' }])
  // nothing else of the file moved
  expect(file.entries.map((e: any) => e.id)).toEqual(['E1', 'E2', 'E3', 'E4', 'E5'])
  await expect(panel.getByTestId('design-attachment-notices')).toHaveCount(0)

  // "Open": exactly this file, by the name its hash gives it; "Save…": its bytes, under the name it was added under
  await attached.getByTestId('design-attachment-open').click()
  await attached.getByTestId('design-attachment-save').click()
  await expect.poll(async () => (await fake(page)).exported.length).toBe(1)
  expect(await fake(page)).toMatchObject({ opened: [SHEET_FILE], exported: [{ name: 'Datenblatt Backofen.pdf', bytes: Array.from(SHEET) }] })

  // taken from the entry: the entry no longer names it, and the file is kept — listed above the entries, and said
  await attached.getByTestId('design-attachment-detach').click()
  await expect(e2.getByTestId('design-attachment')).toHaveCount(0)
  const unnamed = panel.getByTestId('design-attachments-unnamed').locator('li')
  await expect(unnamed).toContainText(`PDF ${sha(SHEET).slice(0, 8)}… (14 B)`)
  await expect(toast(page)).toContainText(`Anhänge, die kein Eintrag nennt, bleiben erhalten: PDF ${sha(SHEET).slice(0, 8)}….`)
  expect((await fake(page)).files).toEqual([SHEET_FILE])
  expect(JSON.parse((await written(page))[1].content).entries[1].attachments).toBeUndefined()
  // it can be given to an entry again: the same bytes are the same file
  const again = page.waitForEvent('filechooser')
  await entry(panel, 'E1').getByTestId('design-entry-row').click()
  await entry(panel, 'E1').getByTestId('design-attach').click()
  await (await again).setFiles({ name: 'Backofen.PDF', mimeType: 'application/pdf', buffer: SHEET })
  await expect(entry(panel, 'E1').getByTestId('design-attachment')).toContainText('Backofen.PDF (PDF, 14 B)')
  await expect(panel.getByTestId('design-attachment-notices')).toHaveCount(0)
  expect((await fake(page)).files).toEqual([SHEET_FILE])
  // deleted only on purpose, and only a file no entry names
  await entry(panel, 'E1').getByTestId('design-attachment-detach').click()
  await panel.getByTestId('design-attachments-unnamed').getByTestId('design-attachment-remove').click()
  await expect(panel.getByTestId('design-attachment-notices')).toHaveCount(0)
  expect(await fake(page)).toMatchObject({ files: [], removed: [SHEET_FILE] })
})

test('a file an entry names that is not there is said on loading and in the panel; in the assembly workspace nothing is changed', async ({ page }) => {
  const named = entries()
  ;(named.entries[1] as any).attachments = [{ hash: sha(SHEET), type: 'application/pdf', name: 'Datenblatt Backofen.pdf' }, { hash: 'b'.repeat(64), type: 'image/jpeg', name: 'Nische.jpg' }]
  await start(page, JSON.stringify(named), { [SHEET_FILE]: Array.from(SHEET) })
  await expect(toast(page)).toContainText('Anhänge fehlen (ein Eintrag nennt sie, die Datei ist nicht da): Nische.jpg (E2).')
  const panel = await panelOf(page)
  await expect(panel.getByTestId('design-attachments-missing').locator('li')).toHaveText(['Nische.jpg (E2) – fehlt: die Datei liegt nicht in attachments/'])
  const e2 = entry(panel, 'E2')
  await e2.getByTestId('design-entry-row').click()
  await expect(e2.locator('[data-testid="design-attachment"][data-state="present"]')).toContainText('Datenblatt Backofen.pdf')
  await expect(e2.locator('[data-testid="design-attachment"][data-state="missing"]')).toContainText('Nische.jpg (JPG) – fehlt')
  // the assembly workspace reads the design: the files are shown and can be opened, nothing is added, taken or deleted
  await page.evaluate(() => window.__uiStore.getState().setWorkspace('assembly'))
  await expect(panel.getByTestId('design-read-only')).toBeVisible()
  for (const action of ['design-attach', 'design-attachment-detach', 'design-attachment-remove']) await expect(panel.getByTestId(action), action).toHaveCount(0)
  await expect(e2.locator('[data-state="present"]').getByTestId('design-attachment-open')).toBeVisible()
  expect(await written(page)).toEqual([])
})

test('entries that name no file, and a bridge without attachments, leave the panel as it was', async ({ page }) => {
  // an older main process, or the harness of the other specs: the entries file is read and written, nothing else
  await fakeDesignMain(page, JSON.stringify(entries()))
  await page.goto('/')
  await page.waitForFunction(() => (window as any).__projectStore && (window as any).__designStore)
  await page.evaluate((p) => window.__projectStore.getState().loadProject(p), musterregal())
  await page.evaluate((path) => window.__uiStore.setState({ projectFile: { path, target: path, hash: 'h' } }), PROJECT_PATH)
  await page.waitForFunction(() => (window as any).__designFake.reads > 0)
  const panel = await panelOf(page)
  await expect(panel.getByTestId('design-file')).toContainText(ENTRIES_NAME)
  await expect(panel.getByTestId('design-entry')).toHaveCount(5)
  await entry(panel, 'E2').getByTestId('design-entry-row').click()
  for (const part of ['design-attachments', 'design-attach', 'design-attachment', 'design-attachment-notices']) await expect(panel.getByTestId(part), part).toHaveCount(0)
  await expect(entry(panel, 'E2').getByTestId('design-edit')).toBeVisible()
  await expect(page.getByTestId('app-toast')).toHaveCount(0)
})
