import { test, expect, _electron, type ElectronApplication, type Page } from '@playwright/test'
import electronPath from 'electron'
import { execFile } from 'node:child_process'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { promisify } from 'node:util'

/*
 * The real app: the built main process, preload and renderer together (known defect T1). Electron from
 * node_modules, started with a temporary --user-data-dir, so no one's own auto-save is touched. The
 * native dialogs are answered in the main process (app.evaluate); everything else runs as shipped:
 * the key handler, the IPC handlers file:open and file:save, the guarded write, the folder watch and
 * scripts/edit-project.mjs as a script next to the running app.
 *
 * Run: npm run build && npm run test:electron (macOS and Windows).
 */

const ROOT = resolve(__dirname, '../..')
const MOD = process.platform === 'darwin' ? 'Meta' : 'Control'
const sha = (b: Buffer | string): string => createHash('sha256').update(b).digest('hex')

const board = (id: string, name: string, partNo: number, extra: Record<string, unknown> = {}) => ({
  id, name, width: 600, height: 720, depth: 18, position: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', partNo, ...extra
})
/** An invented shelf unit, written as the app writes it */
const musterregal = {
  id: 'mr7k2p', name: 'Musterregal', displayUnit: 'mm', language: 'de',
  createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  assemblies: [{ id: 'regal', name: 'Regal', visible: true, joints: [], boards: [
    board('seite-l', 'Seite links', 1),
    board('seite-r', 'Seite rechts', 2, { position: { x: 582, y: 0, z: 0 } }),
    board('boden', 'Boden', 3, { width: 564, height: 18, depth: 300, position: { x: 18, y: 0, z: 0 } })
  ] }]
}
const content = (p: unknown): string => JSON.stringify(p, null, 2)
/** The time of the last change differs between two edits made at two moments */
const withoutTime = (text: string): string => text.replace(/\n {2}"updatedAt": "[^"]*",?/, '')

let dir: string
let file: string
let profile: string

test.beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'abrichten-app-'))
  file = join(dir, 'Musterregal.abrichten.json')
  profile = join(dir, 'profil')
  await writeFile(file, content(musterregal))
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
  expect(await app.evaluate(({ app }) => app.getPath('userData'))).toBe(profile)
  const page = await app.firstWindow()
  await page.waitForFunction(() => (window as any).__projectStore && (window as any).__uiStore)
  // no welcome over the window
  await page.evaluate(() => (window as any).__uiStore.getState().setHasSeenWelcome())
  return { app, page }
}

/** The native dialogs, answered in the main process with this file; counts how often they were shown */
async function answerDialogs(app: ElectronApplication, path: string): Promise<void> {
  await app.evaluate(({ dialog }, p) => {
    const g = globalThis as any
    g.__dialogs = { open: 0, save: 0 }
    dialog.showOpenDialog = (async () => { g.__dialogs.open++; return { canceled: false, filePaths: [p] } }) as any
    dialog.showSaveDialog = (async () => { g.__dialogs.save++; return { canceled: false, filePath: p } }) as any
  }, path)
}
const dialogs = (app: ElectronApplication) => app.evaluate(() => (globalThis as any).__dialogs as { open: number; save: number })

const held = (page: Page) => page.evaluate(() => (window as any).__uiStore.getState().projectFile?.path ?? null)
const dirty = (page: Page) => page.evaluate(() => {
  const s = (window as any).__projectStore.getState()
  return s.project !== s.savedProject
})
const windowContent = (page: Page) => page.evaluate(() => JSON.stringify((window as any).__projectStore.getState().project, null, 2))
const boardX = (page: Page, id: string) => page.evaluate((id) =>
  (window as any).__projectStore.getState().project.assemblies[0].boards.find((b: any) => b.id === id).position.x, id)
const toast = (page: Page) => page.getByTestId('app-toast')
const question = (page: Page) => page.getByRole('alertdialog', { name: 'Datei außerhalb der App geändert' })
/** Keys go to the page, not to a field */
const blur = (page: Page) => page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())

/** scripts/edit-project.mjs on `path`, as a script next to the running app would call it */
async function script(path: string, actions: unknown[]): Promise<{ ok: boolean; error?: { code: string } }> {
  const request = join(dir, `auftrag-${Date.now()}.json`)
  await writeFile(request, JSON.stringify({ expectedSha256: sha(await readFile(path)), actions }))
  const { stdout } = await promisify(execFile)(process.execPath, ['scripts/edit-project.mjs', path, request], { cwd: ROOT, windowsHide: true })
    .catch((err) => ({ stdout: err.stdout as string }))
  return JSON.parse(stdout)
}

test('open, edit and save through the real handlers; a script next to the app; the app knows its file after a restart', async () => {
  let { app, page } = await launch()
  try {
    await answerDialogs(app, file)

    // open: the key, the open dialog in main, file:open, the accept, the load
    await blur(page)
    await page.keyboard.press(`${MOD}+o`)
    await expect.poll(() => held(page)).toBe(file)
    expect(await page.evaluate(() => (window as any).__projectStore.getState().project.name)).toBe('Musterregal')
    expect(await dirty(page)).toBe(false)
    await expect(page).toHaveTitle(`Musterregal.abrichten.json — ${dir} — Abrichten`)

    // edit with the keys: the floor 10 mm to the right
    await page.evaluate(() => (window as any).__uiStore.getState().selectBoard('regal', 'boden'))
    await blur(page)
    await page.keyboard.press('Shift+ArrowRight')
    await expect.poll(() => boardX(page, 'boden')).toBe(28)
    expect(await dirty(page)).toBe(true)

    // save: the key, the save dialog in main, file:save, the guarded write
    await page.keyboard.press(`${MOD}+s`)
    await expect(toast(page)).toContainText(`Gespeichert: ${file}`)
    expect(await dirty(page)).toBe(false)
    expect((await dialogs(app)).save).toBe(1)

    // what was written is the window's project, byte for byte
    const saved = await readFile(file, 'utf8')
    expect(saved).toBe(await windowContent(page))
    expect(JSON.parse(saved).assemblies[0].boards[2].position.x).toBe(28)

    // and the same edit made headless gives the same file (but for the time of the change)
    const copy = join(dir, 'Kopie.abrichten.json')
    await writeFile(copy, content(musterregal))
    const headless = await script(copy, [{ action: 'nudgeBoards', args: ['regal', ['boden'], { x: 10, y: 0, z: 0 }] }])
    expect(headless.ok).toBe(true)
    expect(withoutTime(await readFile(copy, 'utf8'))).toBe(withoutTime(saved))

    // the app's own save was no outside change
    await page.waitForTimeout(1500)
    await expect(question(page)).toHaveCount(0)

    // a script changes the file while nothing is unsaved: the app notices and reloads
    expect((await script(file, [{ action: 'updateBoard', args: ['regal', 'boden', { name: 'Fachboden' }] }])).ok).toBe(true)
    await expect.poll(() => page.evaluate(() => (window as any).__projectStore.getState().project.assemblies[0].boards[2].name), { timeout: 10_000 }).toBe('Fachboden')
    await expect(toast(page)).toContainText('wurde außerhalb der App geändert und neu geladen')
    expect(await dirty(page)).toBe(false)
    expect(await windowContent(page)).toBe(await readFile(file, 'utf8'))

    // with unsaved work the app asks; a save meanwhile does not overwrite the newer file
    await page.evaluate(() => (window as any).__uiStore.getState().selectBoard('regal', 'boden'))
    await blur(page)
    await page.keyboard.press('Shift+ArrowRight')
    await expect.poll(() => boardX(page, 'boden')).toBe(38)
    expect((await script(file, [{ action: 'setProjectName', args: ['Musterregal (Skript)'] }])).ok).toBe(true)
    const fromScript = await readFile(file, 'utf8')
    await expect(question(page)).toBeVisible({ timeout: 10_000 })
    await page.keyboard.press('Escape')                           // decide later
    await expect(question(page)).toHaveCount(0)
    await blur(page)
    await page.keyboard.press(`${MOD}+s`)
    await expect(toast(page)).toContainText('Nichts wurde geschrieben')
    expect(await readFile(file, 'utf8')).toBe(fromScript)
    // refused, the app asks again; load takes the script's version
    await expect(question(page)).toBeVisible()
    await question(page).getByRole('button', { name: 'Datei laden' }).click()
    await expect(question(page)).toHaveCount(0)
    await expect.poll(() => page.evaluate(() => (window as any).__projectStore.getState().project.name)).toBe('Musterregal (Skript)')
    expect(await boardX(page, 'boden')).toBe(28)
    expect(await dirty(page)).toBe(false)

    // a restart: the app holds its file again (E5), and asks nothing, as the file is unchanged
    await page.waitForTimeout(3500)                                // the auto-save writes 3 s after the last change
    await app.close()
    ;({ app, page } = await launch())
    await expect.poll(() => held(page)).toBe(file)
    await expect(page).toHaveTitle(`Musterregal.abrichten.json — ${dir} — Abrichten`)
    await expect(question(page)).toHaveCount(0)

    // and a change made while the app was closed is asked about at the start
    await app.close()
    expect((await script(file, [{ action: 'renameAssembly', args: ['regal', 'Wandregal'] }])).ok).toBe(true)
    ;({ app, page } = await launch())
    await expect(question(page)).toBeVisible({ timeout: 10_000 })
    await question(page).getByRole('button', { name: 'Datei laden' }).click()
    await expect.poll(() => page.evaluate(() => (window as any).__projectStore.getState().project.assemblies[0].name)).toBe('Wandregal')
    // what the script wrote opens without a load report: it needs no repair
    expect(await page.getByTestId('load-changes').count()).toBe(0)
    expect(await dirty(page)).toBe(false)
  } finally {
    await app.close()
  }
})
