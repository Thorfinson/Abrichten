import { test, expect, _electron, type ElectronApplication, type Page } from '@playwright/test'
import electronPath from 'electron'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

/*
 * The app started with a project file as an argument (src/main/startFile.ts, decision 0221): the built main process
 * reads its command line, offers the file as the open dialog's choice is offered, and the window takes it through the
 * same guarded open. Electron from node_modules with a temporary --user-data-dir; the window is never shown
 * (ABRICHTEN_HIDDEN_WINDOW), and no dialog is opened: none is needed.
 *
 * Run: npm run build && npm run test:electron (macOS and Windows).
 */

const ROOT = resolve(__dirname, '../..')

const board = (id: string, name: string, partNo: number, extra: Record<string, unknown> = {}) => ({
  id, name, width: 600, height: 720, depth: 18, position: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', partNo, ...extra
})
/** Two invented shelf units, written as the app writes them */
const regal = (id: string, name: string) => ({
  formatVersion: 2, id, name, displayUnit: 'mm', language: 'de',
  createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  assemblies: [{ id: 'regal', name: 'Regal', visible: true, joints: [], boards: [
    board('seite-l', 'Seite links', 1),
    board('seite-r', 'Seite rechts', 2, { position: { x: 582, y: 0, z: 0 } })
  ] }]
})

let dir: string
let first: string
let second: string
let profile: string

test.beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'abrichten-start-'))
  first = join(dir, 'Musterregal.abrichten.json')
  second = join(dir, 'Zweitregal.abrichten.json')
  profile = join(dir, 'profil')
  await writeFile(first, JSON.stringify(regal('mr1', 'Musterregal'), null, 2))
  await writeFile(second, JSON.stringify(regal('mr2', 'Zweitregal'), null, 2))
})
// Electron may still hold its profile for a moment after it closed (Windows)
test.afterAll(async () => { await rm(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 }) })

async function launch(...files: string[]): Promise<{ app: ElectronApplication; page: Page }> {
  const app = await _electron.launch({
    executablePath: electronPath as unknown as string,
    args: ['.', `--user-data-dir=${profile}`, '--lang=de', ...files],
    cwd: ROOT,
    // the window stays hidden and takes no focus (src/main/index.ts): nothing appears on the screen
    env: { ...process.env, ABRICHTEN_HIDDEN_WINDOW: '1' }
  })
  const page = await app.firstWindow()
  await page.waitForFunction(() => (window as any).__projectStore && (window as any).__uiStore)
  await page.evaluate(() => (window as any).__uiStore.getState().setHasSeenWelcome())
  return { app, page }
}

const held = (page: Page) => page.evaluate(() => (window as any).__uiStore.getState().projectFile?.path ?? null)
const projectName = (page: Page) => page.evaluate(() => (window as any).__projectStore.getState().project.name as string)
const dirty = (page: Page) => page.evaluate(() => {
  const s = (window as any).__projectStore.getState()
  return s.project !== s.savedProject
})
const status = (page: Page) => page.evaluate(() => (window as any).__uiStore.getState().exportStatus as string | null)
/** The system hands a file to the running app, as macOS does for a double click: the event the main process listens to */
const handOver = (app: ElectronApplication, path: string) => app.evaluate(({ app }, p) => { app.emit('open-file', { preventDefault: () => {} }, p) }, path)

test('started with a file, the app opens it; a file handed over later is not opened over unsaved work', async () => {
  let { app, page } = await launch(first)
  try {
    // the argument: read by main, offered, accepted, loaded — as the open dialog's choice
    await expect.poll(() => held(page)).toBe(first)
    expect(await projectName(page)).toBe('Musterregal')
    expect(await dirty(page)).toBe(false)
    await expect(page).toHaveTitle(`Musterregal.abrichten.json — ${dir} — Abrichten`)
    expect(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().map((w) => w.isVisible()))).toEqual([false])

    // an edit, then another file handed over: not opened, said, the window keeps its project and its file
    await page.evaluate(() => (window as any).__projectStore.getState().updateBoard('regal', 'seite-r', { position: { x: 600, y: 0, z: 0 } }))
    expect(await dirty(page)).toBe(true)
    await handOver(app, second)
    await expect.poll(() => status(page)).toContain('„Zweitregal.abrichten.json“ wurde nicht geöffnet: Die App hat ungespeicherte Änderungen.')
    expect(await held(page)).toBe(first)
    expect(await projectName(page)).toBe('Musterregal')

    // the edit undone, the window has nothing unsaved: handed over again, the file is opened
    await page.evaluate(() => (window as any).__projectStore.temporal.getState().undo())
    expect(await dirty(page)).toBe(false)
    await handOver(app, second)
    await expect.poll(() => held(page)).toBe(second)
    expect(await projectName(page)).toBe('Zweitregal')
    expect(await dirty(page)).toBe(false)
    // the auto-save belongs to the second file before the app closes
    await expect.poll(() => page.evaluate(() => (window as any).__uiStore.getState().projectFile?.hash ?? null)).not.toBeNull()
  } finally {
    await app.close()
  }

  // started again with the file it held: held again, not loaded a second time, nothing unsaved
  ;({ app, page } = await launch(second))
  try {
    await expect.poll(() => held(page)).toBe(second)
    expect(await projectName(page)).toBe('Zweitregal')
    expect(await dirty(page)).toBe(false)
  } finally {
    await app.close()
  }

  // started with a file that is not there: said, and the app keeps what it held
  ;({ app, page } = await launch(join(dir, 'Fehlt.abrichten.json')))
  try {
    await expect.poll(() => status(page)).toContain('ENOENT')
    expect(await held(page)).toBe(second)
    expect(await projectName(page)).toBe('Zweitregal')
  } finally {
    await app.close()
  }
})
