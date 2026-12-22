import { test, expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import './helpers'
import { startSite, openPage, originStorage, SITE, type Site } from './web-page-site'

/**
 * Work is not lost, and the app does not say it is saved when it is not (decision 0470). Before: the auto-save waited
 * for three quiet seconds, so steady work was never stored; a drawing fault ended it with the window's components, and
 * the crash screen then said that the project was auto-saved, on the web page too, which stores nothing.
 *  - steady work is stored every few seconds, and at once when the window is hidden, closed or reloaded;
 *  - a drawing fault: what was done up to it is stored at once; the crash screen says when, saves the project as it is
 *    through the app's guarded save, and "Reload" brings it back;
 *  - a copy that could not be written is said in the status bar and on the crash screen, and "Reload" asks first;
 *  - on the web page the crash screen says that nothing is kept, and hands the project over as a download; leaving still
 *    asks;
 *  - a stored project that makes the window fail at every start can be left out: it is set aside, not deleted.
 * The fault is a real one: the canvas' message is given an object React cannot draw. Invented shelf unit.
 */

const board = (id: string, name: string, x: number) => ({ id, name, width: 18, height: 720, depth: 300, position: { x, y: 0, z: 0 }, materialId: 'spanplatte' })
const musterregal = (name = 'Musterregal') => ({
  id: 'mr', name, displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  assemblies: [{ id: 'a', name: 'Regal', visible: true, joints: [], boards: [board('b1', 'Seite links', 0), board('b2', 'Seite rechts', 582)] }]
})
/** This name makes the window fail as soon as the project is in it (breaksAtStart) */
const BREAKS = 'Bricht das Fenster'

/** The app as in the desktop window: a bridge that writes files and remembers what it was given */
async function desktop(page: Page, { bridge = true }: { bridge?: boolean } = {}): Promise<void> {
  await page.addInitScript((bridge) => {
    try { localStorage.setItem('abrichten-welcomed', '1') } catch { /* */ }
    if (!bridge) return
    const w = window as any
    w.__saves = [] as { data: string; name: string }[]
    w.__exports = [] as { data: string; name: string }[]
    w.electronAPI = {
      fileOpen: async () => null,
      fileSave: async (data: string, name: string) => {
        w.__saves.push({ data, name })
        const path = `/Werkstatt/${name}`
        return { revision: { path, target: path, hash: `h${w.__saves.length}` }, notes: [] }
      },
      fileExport: async (data: string, name: string) => { w.__exports.push({ data, name }); return `/Werkstatt/${name}` },
      detachFile: async () => {},
      onFileNotice: () => () => {}
    }
  }, bridge)
  await page.goto('/')
  await page.waitForFunction(() => !!window.__projectStore && !!window.__uiStore)
}
const load = (page: Page, project: unknown) => page.evaluate((p) => { window.__projectStore.getState().loadProject(p) }, project)
const moveTo = (page: Page, x: number) => page.evaluate((x) => window.__projectStore.getState().updateBoard('a', 'b1', { position: { x, y: 0, z: 0 } }), x)
const xOf = (page: Page) => page.evaluate(() => window.__projectStore.getState().project.assemblies[0]?.boards[0]?.position.x ?? null)
const unsaved = (page: Page) => page.evaluate(() => { const s = window.__projectStore.getState(); return s.project !== s.savedProject })

/** The entries of the app's own database: key → the project's name and where its first part stands */
const stored = (page: Page) => page.evaluate(() => new Promise<{ key: string; name: string; x: number | null; at: string | null }[]>((resolve, reject) => {
  const req = indexedDB.open('abrichten-db')
  req.onerror = () => reject(req.error)
  req.onsuccess = () => {
    const all = req.result.transaction('projects', 'readonly').objectStore('projects').getAll()
    all.onerror = () => reject(all.error)
    all.onsuccess = () => {
      req.result.close()
      resolve(all.result.map((e: any) => ({ key: e.key, name: e.data.name, x: e.data.assemblies[0]?.boards[0]?.position.x ?? null, at: e.at ?? null })))
    }
  }
}))
const copy = async (page: Page) => (await stored(page)).find((e) => e.key === 'current') ?? null

const breakWindow = (page: Page) => page.evaluate(() => window.__uiStore.setState({ exportStatus: { no: 'text' } }))
const crash = (page: Page) => page.getByRole('alertdialog', { name: /Die Anzeige ist abgestürzt|The display crashed/ })
const TIME = String.raw`\d{2}:\d{2}`

test('steady work is stored every few seconds, and the status bar says when', async ({ page }) => {
  await desktop(page, { bridge: false })
  await load(page, musterregal())
  // a change every second and never a pause: each is stored at most 5 s later (1.5 s for the clock of a busy machine)
  const made: number[] = []
  const t0 = Date.now()
  while (Date.now() - t0 < 12_000) {
    await moveTo(page, made.length + 1)
    made.push(Date.now())
    await page.waitForTimeout(1000)
    const kept = (await copy(page))?.x ?? 0
    const oldest = made[kept]
    if (oldest !== undefined) expect(Date.now() - oldest, `change ${kept + 1} is not stored`).toBeLessThan(6500)
  }
  expect((await copy(page))?.x).toBeGreaterThan(3)
  await expect(page.getByTestId('status-copied')).toHaveText(new RegExp(`^Automatisch gesichert ${TIME}$`))
  // the copy is no saving: the file marker stays
  await expect(page.getByText('Ungespeicherte Änderungen')).toBeVisible()
})

test('a window that is hidden, or reloaded right after a change, has stored the change', async ({ page }) => {
  await desktop(page, { bridge: false })
  await load(page, musterregal())
  await moveTo(page, 41)
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await expect.poll(async () => (await copy(page))?.x, { timeout: 1500 }).toBe(41)
  // the page goes away in the same moment
  await page.evaluate(() => {
    window.__projectStore.getState().updateBoard('a', 'b1', { position: { x: 42, y: 0, z: 0 } })
    window.location.reload()
  })
  await page.waitForFunction(() => window.__projectStore?.getState().project.name === 'Musterregal')
  expect(await xOf(page)).toBe(42)
  expect(await unsaved(page)).toBe(true)
})

test('a drawing fault: the work up to it is stored, saved from the crash screen, and back after a reload', async ({ page }) => {
  await desktop(page)
  await load(page, musterregal())
  for (let x = 1; x <= 5; x++) await moveTo(page, x)
  await breakWindow(page)
  await expect(crash(page)).toBeVisible()
  const said = crash(page).getByTestId('crash-copy')
  await expect(said).toHaveText(new RegExp(`^Automatisch gesichert: ${TIME}, mit allem bis zu diesem Fehler\\. „Neu laden“ öffnet das Projekt wieder so\\.$`))
  expect((await copy(page))?.x).toBe(5)
  // the project was not brought in by the start: no word of starting without it
  await expect(crash(page).getByRole('button', { name: 'Ohne dieses Projekt starten' })).toHaveCount(0)

  // saved as it is in memory, through the bridge's guarded save, with the window gone
  await crash(page).getByRole('button', { name: 'Als Datei speichern …' }).click()
  await expect(crash(page).getByTestId('crash-said')).toHaveText('Gespeichert: /Werkstatt/Musterregal.abrichten.json')
  const saves = await page.evaluate(() => (window as any).__saves)
  expect(saves).toHaveLength(1)
  expect(JSON.parse(saves[0].data).assemblies[0].boards[0].position.x).toBe(5)
  expect(await unsaved(page)).toBe(false)

  // trying to go on while the cause is there: the screen comes back; with the cause gone the window does
  await breakWindow(page)
  await crash(page).getByRole('button', { name: 'Weiter versuchen' }).click()
  await expect(crash(page)).toBeVisible()
  await page.evaluate(() => window.__uiStore.setState({ exportStatus: null }))
  await crash(page).getByRole('button', { name: 'Weiter versuchen' }).click()
  await expect(crash(page)).toHaveCount(0)
  expect(await xOf(page)).toBe(5)

  // the auto-save goes on after it, and a reload from the crash screen asks nothing when the copy holds everything
  const asked: string[] = []
  page.on('dialog', (d) => { asked.push(d.type()); void d.accept() })
  await moveTo(page, 6)
  await breakWindow(page)
  await crash(page).getByRole('button', { name: 'Neu laden' }).click()
  await page.waitForFunction(() => window.__projectStore?.getState().project.name === 'Musterregal')
  await expect(crash(page)).toHaveCount(0)
  expect(asked).toEqual([])
  expect(await xOf(page)).toBe(6)
  expect(await unsaved(page)).toBe(true)
})

test('a copy that could not be written: the status bar and the crash screen say so, and a reload asks first', async ({ page }) => {
  await desktop(page)
  await load(page, musterregal())
  await moveTo(page, 1)
  await expect.poll(async () => (await copy(page))?.x, { timeout: 8000 }).toBe(1)
  await page.evaluate(() => {
    const w = window as any
    w.__put = IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put = () => { throw new DOMException('Die Platte ist voll', 'QuotaExceededError') }
  })
  await moveTo(page, 2)
  await expect(page.getByText('Automatisches Speichern fehlgeschlagen')).toBeVisible({ timeout: 8000 })
  await expect(page.getByTestId('status-copied')).toHaveCount(0)

  await breakWindow(page)
  await expect(crash(page).getByTestId('crash-copy')).toHaveText(new RegExp(`^Die automatische Sicherung ist fehlgeschlagen \\(Die Platte ist voll\\)\\. Die letzte ist diese: ${TIME}\\. Was du danach geändert hast, steht nur noch in diesem Fenster\\.`))
  expect((await copy(page))?.x, 'the copy before is still there').toBe(1)
  // a reload would lose the last change: asked, and staying keeps the screen and the work
  const asked: string[] = []
  page.once('dialog', (d) => { asked.push(`${d.type()}: ${d.message()}`); void d.dismiss() })
  await crash(page).getByRole('button', { name: 'Neu laden' }).click()
  await expect.poll(() => asked).toEqual(['confirm: Deine letzten Änderungen sind nirgends gesichert. Wenn du jetzt neu lädst, sind sie weg. Trotzdem neu laden?'])
  await expect(crash(page)).toBeVisible()
  expect(await xOf(page)).toBe(2)
  // room again: the copy is tried again by itself, and the screen then says what is so
  await page.evaluate(() => { IDBObjectStore.prototype.put = (window as any).__put })
  await expect(crash(page).getByTestId('crash-copy')).toHaveAttribute('data-kept', 'true', { timeout: 10_000 })
  expect((await copy(page))?.x).toBe(2)
})

test('"discard" on closing puts the last saved version back, and nothing writes over it', async ({ page }) => {
  await desktop(page)
  await load(page, musterregal())
  await moveTo(page, 3)
  await expect.poll(async () => (await copy(page))?.x, { timeout: 8000 }).toBe(3)
  // what the main process calls when "discard" is chosen in the close dialog (src/main/index.ts)
  await page.evaluate(() => (window as any).__abrichtenDiscard())
  expect((await copy(page))?.x).toBe(0)
  await moveTo(page, 4)
  await page.evaluate(() => { window.dispatchEvent(new Event('pagehide')) })
  await page.waitForTimeout(300)
  expect((await copy(page))?.x).toBe(0)
})

test('a stored project that makes the window fail at every start is left out, set aside and given back as a file', async ({ page }) => {
  await desktop(page)
  await load(page, musterregal(BREAKS))
  await moveTo(page, 7)
  await expect.poll(async () => (await copy(page))?.x, { timeout: 8000 }).toBe(7)
  // from now on this project breaks the window as soon as it is in it
  await page.addInitScript((name) => {
    let store: any
    Object.defineProperty(window, '__projectStore', {
      configurable: true,
      get: () => store,
      set: (v) => {
        store = v
        v.subscribe((s: any) => { if (s.project.name === name) setTimeout(() => window.__uiStore.setState({ exportStatus: { no: 'text' } }), 0) })
      }
    })
  }, BREAKS)
  page.on('dialog', (d) => void d.accept())
  for (let start = 0; start < 2; start++) {
    if (start === 0) await page.reload()
    else await crash(page).getByRole('button', { name: 'Neu laden' }).click()
    await expect(crash(page)).toBeVisible()
    await expect(crash(page).getByTestId('crash-copy')).toContainText('mit allem bis zu diesem Fehler')
  }
  await expect(crash(page)).toContainText('Es wird nicht gelöscht')

  await crash(page).getByRole('button', { name: 'Ohne dieses Projekt starten' }).click()
  await expect(crash(page)).toHaveCount(0)
  await expect(page.getByTestId('app-toast')).toContainText('Gestartet ohne das letzte Projekt. Seine Sicherung liegt beiseite')
  expect(await page.evaluate(() => window.__projectStore.getState().project.assemblies.length)).toBe(0)
  const [aside, ...others] = await stored(page)
  expect(others).toEqual([])
  expect(aside.key).toMatch(/^unreadable-\d{4}-/)
  expect([aside.name, aside.x]).toEqual([BREAKS, 7])

  // the next start opens without it, and the command gives it back
  await page.reload()
  await page.waitForFunction(() => !!window.__projectStore && !!window.__uiStore)
  await expect(page.getByTestId('context-hud')).toBeVisible()
  await expect(crash(page)).toHaveCount(0)
  await page.evaluate(() => window.__uiStore.getState().setShowCommandPalette(true))
  await page.locator('[aria-modal="true"] input[type=text]').fill('Sicherung')
  await page.getByText('Zurückgelegte Sicherung als Datei speichern …', { exact: true }).click()
  await expect(page.getByTestId('app-toast')).toContainText('Du kannst die Datei mit „Öffnen“ laden.')
  const exported = await page.evaluate(() => (window as any).__exports[0])
  expect(JSON.parse(exported.data).assemblies[0].boards[0].position.x).toBe(7)
})

test.describe('on the web page', () => {
  let site: Site
  test.beforeAll(async () => {
    test.setTimeout(120_000)   // three scripts run for it, slow on a busy machine
    site = await startSite()
  })
  test.afterAll(async () => { await site?.stop() })

  test('the crash screen says that nothing is kept and hands the project over; leaving still asks', async ({ page }) => {
    await openPage(page, site, `${SITE}/?lang=en`)
    await load(page, musterregal())
    await moveTo(page, 9)
    await breakWindow(page)
    await expect(crash(page).getByTestId('crash-copy')).toHaveText('This web page keeps nothing: after “Reload” the project is gone. Save it to a file first if you want to keep it.')
    await expect(crash(page)).not.toContainText(/auto-save/i)

    // the question before leaving is still there although the window's components are gone
    const asked: string[] = []
    page.on('dialog', (d) => { asked.push(d.type()); void (d.type() === 'confirm' ? d.dismiss() : d.accept()) })
    await crash(page).getByRole('button', { name: 'Reload' }).click()
    await expect.poll(() => asked).toEqual(['confirm'])
    await expect(crash(page)).toBeVisible()

    const download = page.waitForEvent('download')
    await crash(page).getByRole('button', { name: 'Save to a file …' }).click()
    const file = await download
    expect(file.suggestedFilename()).toBe('Musterregal.abrichten.json')
    expect(JSON.parse(await readFile((await file.path())!, 'utf8')).assemblies[0].boards[0].position.x).toBe(9)
    await expect(crash(page).getByTestId('crash-said')).toHaveText('The project was downloaded as a file. You will find it among your downloads.')
    expect(await originStorage(page, site)).toMatchObject({ local: [], databases: [] })

    // changed again after the save: closing or reloading the tab itself asks
    await moveTo(page, 10)
    await page.reload()
    expect(asked).toEqual(['confirm', 'beforeunload'])
  })
})
