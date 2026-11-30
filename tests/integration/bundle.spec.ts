import { test, expect, _electron, type ElectronApplication, type Page } from '@playwright/test'
import electronPath from 'electron'
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { unzipSync } from 'fflate'
import { packBundle } from '../../src/shared/bundle'

/*
 * The project as one bundle in the real app (spec 11 part 9; decisions 0354, 0357, 0362): the built main process,
 * preload and window together, the window hidden, the native dialogs answered in the main process. Until now the
 * desktop app's bundle path was held by unit tests with Electron stood in (tests/unit/bundle-folder.test.mjs).
 *  - "Open" with a bundle chosen asks for a folder, unpacks the bundle into it — the project file byte for byte, its
 *    entries, its attachment, a saved conversation — and the window then holds the project file of that folder, with
 *    its entries and the file an entry rests on;
 *  - a conversation with the assistant is saved through the bridge as a text file of documents/ beside it;
 *  - "Save as bundle…" packs the folder as it is on disk through a save dialog: the same project file, the entries,
 *    the attachment and both conversations — and nothing else; it never writes over the project file;
 *  - a project file without entries gets its first entry from a proposal the person accepts: the entries file is
 *    made beside it, on disk.
 * Invented data: a shelf unit "Musterregal".
 *
 * Run: npm run build && npm run test:electron (macOS and Windows).
 */

const ROOT = resolve(__dirname, '../..')
const MOD = process.platform === 'darwin' ? 'Meta' : 'Control'
const sha = (b: Uint8Array | string): string => createHash('sha256').update(b).digest('hex')
const utf8 = (text: string): Uint8Array => new TextEncoder().encode(text)

const board = (id: string, name: string, partNo: number, extra: Record<string, unknown> = {}) => ({
  id, name, width: 18, height: 720, depth: 300, position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex-birke', color: '#d2b48c', partNo, ...extra
})
const PROJECT = JSON.stringify({
  formatVersion: 2, id: 'mr7k2p', name: 'Musterregal', displayUnit: 'mm', language: 'de',
  createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  assemblies: [{ id: 'regal', name: 'Regal', visible: true, joints: [], boards: [
    board('seite-l', 'Seite links', 1), board('seite-r', 'Seite rechts', 2, { position: { x: 582, y: 0, z: 0 } }),
    board('boden', 'Boden', 3, { width: 564, height: 18, position: { x: 18, y: 0, z: 0 } })
  ] }]
}, null, 2)
const SHEET = Uint8Array.from([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37, 0, 1, 2, 3, 255, 254])
const SHEET_FILE = `${sha(SHEET)}.pdf`
const ENTRIES = JSON.stringify({ format: 'abrichten-entwurf', version: 1, project: { id: 'mr7k2p' }, lastEntryNo: 1, entries: [
  { id: 'E1', kind: 'source', statement: 'Datenblatt des Musterofens', status: 'proposed', attachments: [{ hash: sha(SHEET), type: 'application/pdf', name: 'Datenblatt Musterofen.pdf' }] }
] }, null, 2)
const EARLIER = 'assistant-conversation-2026-11-01-090000.txt'

let dir: string
let profile: string
let zip: string

test.beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'abrichten-bundle-app-'))
  profile = join(dir, 'profil')
  zip = join(dir, 'Musterregal.abrichten.zip')
  await writeFile(zip, await packBundle({
    project: { name: 'Musterregal.abrichten.json', bytes: utf8(PROJECT) },
    entries: { name: 'Musterregal.abrichten.entwurf.json', bytes: utf8(ENTRIES) },
    attachments: [{ name: SHEET_FILE, bytes: SHEET }],
    documents: [{ name: EARLIER, bytes: utf8('Mitschrift von früher') }]
  }))
})
// Electron may still hold its profile for a moment after it closed (Windows)
test.afterAll(async () => { await rm(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 }) })

async function launch(): Promise<{ app: ElectronApplication; page: Page }> {
  const app = await _electron.launch({
    executablePath: electronPath as unknown as string,
    args: ['.', `--user-data-dir=${profile}`, '--lang=de'],
    cwd: ROOT,
    // the window stays hidden and takes no focus (src/main/index.ts): nothing appears on the screen
    env: { ...process.env, ABRICHTEN_HIDDEN_WINDOW: '1' }
  })
  const page = await app.firstWindow()
  await page.waitForFunction(() => (window as any).__projectStore && (window as any).__uiStore && (window as any).__designStore)
  await page.evaluate(() => (window as any).__uiStore.getState().setHasSeenWelcome())
  return { app, page }
}

/** The native dialogs, answered in the main process: the file to open, the folder to unpack into, where to save */
async function answerDialogs(app: ElectronApplication, answers: { file: string; folder: string; save: string }): Promise<void> {
  await app.evaluate(({ dialog }, a) => {
    const g = globalThis as any
    g.__answers = a
    g.__dialogs = { open: [] as string[], save: 0 }
    dialog.showOpenDialog = (async (...args: any[]) => {
      const options = args[args.length - 1] ?? {}
      const folder = (options.properties ?? []).includes('openDirectory')
      g.__dialogs.open.push(folder ? 'folder' : 'file')
      return { canceled: false, filePaths: [folder ? g.__answers.folder : g.__answers.file] }
    }) as any
    dialog.showSaveDialog = (async () => { g.__dialogs.save++; return { canceled: false, filePath: g.__answers.save } }) as any
  }, answers)
}
const setAnswers = (app: ElectronApplication, more: Record<string, string>) => app.evaluate((_e, m) => { Object.assign((globalThis as any).__answers, m) }, more)
const dialogs = (app: ElectronApplication) => app.evaluate(() => (globalThis as any).__dialogs as { open: string[]; save: number })
const held = (page: Page) => page.evaluate(() => (window as any).__uiStore.getState().projectFile?.path ?? null)
const toast = (page: Page) => page.getByTestId('app-toast')
const blur = (page: Page) => page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
/** Every file below a folder, by its path with forward slashes */
async function filesIn(root: string, sub = ''): Promise<string[]> {
  const out: string[] = []
  for (const e of await readdir(join(root, sub), { withFileTypes: true })) {
    const rel = sub ? `${sub}/${e.name}` : e.name
    if (e.isDirectory()) out.push(...await filesIn(root, rel)); else out.push(rel)
  }
  return out.sort()
}

test('a bundle is opened into a folder, a conversation is saved beside it, and "Save as bundle" packs the folder', async () => {
  const folder = join(dir, 'Werkstatt', 'Musterregal')
  const out = join(dir, 'Abgabe.abrichten.zip')
  const { app, page } = await launch()
  try {
    await answerDialogs(app, { file: zip, folder, save: out })

    // open: the key, the open dialog, the bundle found by its bytes, the folder asked for, the unpacking, the load
    await blur(page)
    await page.keyboard.press(`${MOD}+o`)
    const projectFile = join(folder, 'Musterregal.abrichten.json')
    await expect.poll(() => held(page)).toBe(projectFile)
    expect((await dialogs(app)).open).toEqual(['file', 'folder'])
    await expect(toast(page)).toContainText(folder)
    expect(await filesIn(folder)).toEqual(['Musterregal.abrichten.entwurf.json', 'Musterregal.abrichten.json', `attachments/${SHEET_FILE}`, `documents/${EARLIER}`].sort())
    expect(await readFile(projectFile, 'utf8')).toBe(PROJECT)
    expect(sha(await readFile(join(folder, 'attachments', SHEET_FILE)))).toBe(sha(SHEET))
    expect(await page.evaluate(() => (window as any).__projectStore.getState().project.name)).toBe('Musterregal')
    // the window works on the folder: the entries beside the project file, and the file an entry rests on
    await expect.poll(() => page.evaluate(() => (window as any).__designStore.getState().status)).toBe('loaded')
    expect(await page.evaluate(() => (window as any).__designStore.getState().design.entries.map((e: any) => e.id))).toEqual(['E1'])
    await expect.poll(() => page.evaluate(() => ((window as any).__designStore.getState().attachments ?? []).map((f: any) => [f.name, f.hash]))).toEqual([[SHEET_FILE, sha(SHEET)]])

    // a conversation saved through the bridge: a new text file of documents/, never over one that is there
    const target = await page.evaluate(() => (window as any).__uiStore.getState().projectFile.target)
    const NAME = 'assistant-conversation-2026-11-30-140509.txt'
    expect(await page.evaluate(([t, n]) => (window as any).electronAPI.documentSave(t, n, 'Mitschrift äöü'), [target, NAME])).toEqual({ file: NAME })
    expect(await page.evaluate(([t, n]) => (window as any).electronAPI.documentSave(t, n, 'noch eine'), [target, NAME])).toEqual({ file: 'assistant-conversation-2026-11-30-140509-2.txt' })
    expect(await readFile(join(folder, 'documents', NAME), 'utf8')).toBe('Mitschrift äöü')
    // nothing else can be written this way, and not for a file the window does not hold
    expect(await page.evaluate(([t]) => (window as any).electronAPI.documentSave(t, 'notiz.txt', 'x').then(() => 'written', (e: Error) => /bundle-unsafeName/.test(e.message)), [target])).toBe(true)
    expect(await page.evaluate(() => (window as any).electronAPI.documentSave('C:/anderes/Projekt.abrichten.json', 'assistant-conversation-2026-11-30-140509.txt', 'x').then(() => 'written', (e: Error) => /design-no-project/.test(e.message)))).toBe(true)

    // "Save as bundle…": the command, its dialog, the save dialog in main, the folder packed as it is on disk
    await page.evaluate(() => (window as any).__uiStore.getState().setShowCommandPalette(true))
    const palette = page.getByRole('dialog').filter({ has: page.getByRole('combobox').or(page.getByRole('textbox')) }).last()
    await palette.getByRole('combobox').or(palette.getByRole('textbox')).first().fill('Als Bündel speichern')
    await page.getByText('Als Bündel speichern …', { exact: true }).first().click()
    const save = page.getByRole('dialog', { name: 'Als Bündel speichern' })
    await expect(save.getByTestId('save-bundle-holds')).toBeVisible()
    await save.getByTestId('save-bundle-go').click()
    await expect(save).toHaveCount(0)
    await expect(toast(page)).toContainText(out)
    expect((await dialogs(app)).save).toBe(1)
    const members = unzipSync(await readFile(out))
    expect(Object.keys(members).sort()).toEqual([
      'Musterregal.abrichten.entwurf.json', 'Musterregal.abrichten.json', `attachments/${SHEET_FILE}`,
      `documents/${EARLIER}`, `documents/${NAME}`, 'documents/assistant-conversation-2026-11-30-140509-2.txt'
    ].sort())
    expect(Buffer.from(members['Musterregal.abrichten.json']).toString('utf8')).toBe(PROJECT)
    expect(Buffer.from(members['Musterregal.abrichten.entwurf.json']).toString('utf8')).toBe(ENTRIES)
    expect(sha(members[`attachments/${SHEET_FILE}`])).toBe(sha(SHEET))
    expect(Buffer.from(members[`documents/${NAME}`]).toString('utf8')).toBe('Mitschrift äöü')

    // never over the project file: refused, said, and the file is as it was
    await setAnswers(app, { save: projectFile })
    await page.evaluate(() => (window as any).__uiStore.getState().setShowCommandPalette(true))
    await palette.getByRole('combobox').or(palette.getByRole('textbox')).first().fill('Als Bündel speichern')
    await page.getByText('Als Bündel speichern …', { exact: true }).first().click()
    await save.getByTestId('save-bundle-go').click()
    await expect(toast(page)).toContainText('Musterregal.abrichten.json')
    expect(await readFile(projectFile, 'utf8')).toBe(PROJECT)
  } finally {
    await app.close()
  }
})

test('a project file without entries gets its first entry from a proposal the person accepts, on disk', async () => {
  const folder = join(dir, 'Ohne Einträge')
  await mkdir(folder, { recursive: true })
  const file = join(folder, 'Musterregal.abrichten.json')
  await writeFile(file, PROJECT)
  const { app, page } = await launch()
  try {
    await answerDialogs(app, { file, folder, save: join(dir, 'x.zip') })
    await blur(page)
    await page.keyboard.press(`${MOD}+o`)
    await expect.poll(() => held(page)).toBe(file)
    await expect.poll(() => page.evaluate(() => (window as any).__designStore.getState().status)).toBe('none')
    await page.waitForFunction(() => (window as any).__assistant)
    const told = await page.evaluate(() => (window as any).__assistant.runTool('propose_entries', { title: 'Eine Frage zum Regal', actions: [{ action: 'addEntry', args: [{ kind: 'question', statement: 'Trägt der Boden die Ordner?', links: [{ kind: 'part', id: 'boden' }] }] }] }))
    expect(told.ok, told.text).toBe(true)
    // nothing is written by a proposal
    expect(await filesIn(folder)).toEqual(['Musterregal.abrichten.json'])
    const card = page.getByTestId('proposal-card')
    await card.getByTestId('proposal-accept').click()
    await expect(card).toHaveCount(0)
    await expect.poll(() => filesIn(folder)).toEqual(['Musterregal.abrichten.entwurf.json', 'Musterregal.abrichten.json'])
    const [entry] = JSON.parse(await readFile(join(folder, 'Musterregal.abrichten.entwurf.json'), 'utf8')).entries
    expect([entry.id, entry.kind, entry.status, entry.provenance.agent, entry.checked]).toEqual(['E1', 'question', 'proposed', 'ai', undefined])
    expect(await readFile(file, 'utf8')).toBe(PROJECT)
    await expect.poll(() => page.evaluate(() => (window as any).__designStore.getState().status)).toBe('loaded')
  } finally {
    await app.close()
  }
})
