import { test, expect, type Page } from '@playwright/test'

/*
 * The project file of the window (spec 02, decision 0019), with the main process stood in for by a
 * small fake below: it holds a file, offers a token per revision, refuses an answer whose revision is
 * gone, and notifies the page (onFileNotice) when the test changes the file "outside".
 *  - Startup: the start restores the auto-save, not the file; when the file changed since, the app asks.
 *  - While running: with nothing unsaved the app reloads and says so; with unsaved work it asks (load,
 *    keep, compare, later). Answers are bound to the revision shown.
 *  - Switching files is one transaction: the main process accepts first; when it refuses, the window keeps
 *    its model, its file, its unsaved marker and its undo history. A late reply never overwrites newer edits.
 * The real main process is tested in tests/unit/file-changed.test.mjs and, with Electron, in
 * tests/integration/app.spec.ts.
 */

const board = (id: string, name: string, y = 0) => ({
  id, name, width: 600, height: 18, depth: 560, position: { x: 0, y, z: 0 }, materialId: 'spanplatte'
})
const regal = (boards: ReturnType<typeof board>[], extra: Record<string, unknown> = {}) => ({
  id: 'mr', name: 'Musterregal', assemblies: [{ id: 'a', name: 'Regal', boards, joints: [] }], ...extra
})
/** What the app auto-saved: one board */
const autoSaved = regal([board('b1', 'Boden')])
/** What a script wrote into the file since: a second board */
const fromScript = regal([board('b1', 'Boden'), board('b2', 'Fachboden', 300)])
const PATH = '/Werkstatt/Projekte/Musterregal.abrichten.json'
const MODIFIED = new Date(2026, 0, 15, 14, 30).getTime()
const text = (p: unknown): string => JSON.stringify(p, null, 2)

interface Start {
  /** The auto-save entry the app restores (no entry: a fresh start) */
  entry?: Record<string, unknown>
  /** The file on disk now */
  disk: string | null
  /** What the main process remembers of it (the content as last read or written), or null */
  memo?: string | null
}

/** The fake main process: one file on disk, a held revision, tokens by content. Hash = content. */
async function fakeMain(page: Page, { disk, memo }: Start): Promise<void> {
  await page.addInitScript(({ path, disk, memo, modifiedAt }) => {
    try { localStorage.setItem('abrichten-welcomed', '1') } catch { /* */ }
    const w = window as any
    const f = w.__fake = {
      disk: disk as string | null,
      memo: memo as string | null,
      held: null as null | { path: string; target: string; hash: string; ack?: string },
      before: null as null | { path: string; target: string; hash: string; ack?: string },
      calls: [] as string[],
      saves: [] as string[],
      refuseAccept: false,
      acceptDelay: 0,
      notice: null as null | (() => void)
    }
    const conflict = (): Error => new Error(`Error invoking remote method 'file:accept': ProjectFileConflict: abrichten:project-file-changed ${path}`)
    const tokenOf = (content: string): string => `t:${content.length}:${content.slice(-40)}`
    const observe = () => f.disk === null
      ? { kind: 'unavailable', path, reason: 'ENOENT' }
      : { kind: 'file', token: tokenOf(f.disk), revision: { path, target: path, hash: f.disk }, content: f.disk, modifiedAt }
    w.electronAPI = {
      fileSave: async (data: string, name: string) => {
        f.calls.push('save'); f.saves.push(name)
        if (f.held && f.disk !== null && f.disk !== f.held.hash && f.disk !== f.held.ack) {
          throw new Error(`Error invoking remote method 'file:save': ProjectFileConflict: abrichten:project-file-changed ${path}`)
        }
        f.disk = data
        f.held = { path, target: path, hash: data }
        return { revision: { ...f.held }, notes: [] }
      },
      fileOpen: async () => { f.calls.push('open'); return observe() },
      fileExport: async () => null,
      restoreFile: async () => { f.calls.push('restore'); return f.memo === null ? { known: null, observation: null } : { known: { path, hash: f.memo }, observation: observe() } },
      acceptFile: async (token: string, baseline?: string) => {
        f.calls.push(baseline ? 'adopt' : 'accept')
        if (f.acceptDelay) await new Promise((r) => setTimeout(r, f.acceptDelay))
        if (f.refuseAccept || f.disk === null || token !== tokenOf(f.disk)) throw conflict()
        f.before = f.held
        f.held = { path, target: path, hash: baseline ?? f.disk }
        return { path, target: path, hash: f.held.hash }
      },
      withdrawFile: async () => { f.calls.push('withdraw'); f.held = f.before },
      keepFile: async (token: string) => {
        f.calls.push('keep')
        if (f.disk === null || token !== tokenOf(f.disk) || !f.held) throw conflict()
        f.held.ack = f.disk
      },
      detachFile: async () => { f.calls.push('detach'); f.held = null },
      checkFile: async () => {
        f.calls.push('check')
        if (!f.held) return null
        if (f.disk !== null && (f.disk === f.held.hash || f.disk === f.held.ack)) return null
        return observe()
      },
      onFileNotice: (handler: () => void) => { f.notice = handler; return () => {} }
    }
  }, { path: PATH, disk, memo: memo === undefined ? disk : memo, modifiedAt: MODIFIED })
}

/** Boot once to create the database, put the auto-save in, start again. */
async function startWith(page: Page, start: Start): Promise<void> {
  await fakeMain(page, start)
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  if (start.entry) {
    await page.waitForFunction(async () => (await indexedDB.databases()).some((d) => d.name === 'abrichten-db'))
    await page.evaluate((data) => new Promise<void>((resolve, reject) => {
      const req = indexedDB.open('abrichten-db')
      req.onerror = () => reject(req.error)
      req.onsuccess = () => {
        const tx = req.result.transaction('projects', 'readwrite')
        tx.objectStore('projects').put({ key: 'current', ...data })
        tx.oncomplete = () => { req.result.close(); resolve() }
        tx.onerror = () => reject(tx.error)
      }
    }), start.entry)
    await page.reload()
    await page.waitForLoadState('networkidle')
    await page.waitForFunction(() => (window as any).__projectStore?.getState().project.id === 'mr')
  }
  await page.waitForFunction(() => (window as any).__fake.calls.includes('restore') || (window as any).__fake.notice)
}

const boardNames = (page: Page) => page.evaluate(() =>
  (window as any).__projectStore.getState().project.assemblies.flatMap((a: any) => a.boards.map((b: any) => b.name)))
const dirty = (page: Page) => page.evaluate(() => {
  const s = (window as any).__projectStore.getState()
  return s.project !== s.savedProject
})
const calls = (page: Page) => page.evaluate(() => (window as any).__fake.calls.filter((c: string) => c !== 'check') as string[])
const heldPath = (page: Page) => page.evaluate(() => (window as any).__uiStore.getState().projectFile?.path ?? null)
const undoSteps = (page: Page) => page.evaluate(() => (window as any).__projectStore.temporal.getState().pastStates.length)
const question = (page: Page) => page.getByRole('alertdialog', { name: /Datei außerhalb der App geändert|File changed outside the app/ })
const toast = (page: Page) => page.getByTestId('app-toast')
/** A script or sync client changes the file; the main process notices and tells the page */
const outside = (page: Page, content: string | null) => page.evaluate((c) => {
  const f = (window as any).__fake
  f.disk = c
  f.notice?.()
}, content)
const rename = (page: Page, id: string, name: string) => page.evaluate(({ id, name }) =>
  (window as any).__projectStore.getState().updateBoard('a', id, { name }), { id, name })

/** A running app that opened the file through the open dialog */
async function openedFile(page: Page, content = text(autoSaved)): Promise<void> {
  await startWith(page, { disk: content, memo: null })
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  await page.keyboard.press('ControlOrMeta+o')
  await expect.poll(() => heldPath(page)).toBe(PATH)
  // the open goes on after the file is held (the auto-save) and ends with a check of the file
  // (services/projectFile transaction); an open pressed before that is a second press of the same key and is
  // dropped, so a test that opens again waits for the end
  await expect.poll(() => page.evaluate(() => {
    const c: string[] = (window as any).__fake.calls
    return c.lastIndexOf('check') > c.lastIndexOf('accept')
  })).toBe(true)
}

test.describe('Startup: file changed outside the app', () => {
  test('asks, and "Datei laden" loads the file as saved', async ({ page }) => {
    await startWith(page, { entry: { data: autoSaved, unsaved: false }, disk: text(fromScript), memo: text(autoSaved) })

    const dlg = question(page)
    await expect(dlg).toBeVisible()
    // the app knows only that the file differs, not which version is newer (E22)
    await expect(dlg.getByText('Die Datei ist nicht mehr der Stand, den die App zuletzt gelesen oder gespeichert hat – laden?')).toBeVisible()
    await expect(dlg.getByText(/„Musterregal\.abrichten\.json“ wurde am 15\.01\.2026 um 14:30 außerhalb von Abrichten geändert/)).toBeVisible()
    await expect(dlg.getByText('/Werkstatt/Projekte', { exact: true })).toBeVisible()
    await expect(dlg.getByText(/ungesicherte Änderungen/)).toHaveCount(0)
    // until answered, the app shows its own saved state
    expect(await boardNames(page)).toEqual(['Boden'])

    await dlg.getByRole('button', { name: 'Datei laden' }).click()
    await expect(dlg).toHaveCount(0)
    expect(await boardNames(page)).toEqual(['Boden', 'Fachboden'])
    expect(await dirty(page)).toBe(false)
    // an auto-save of an older build: the file is taken as the restored state's (same id), then loaded
    expect(await calls(page)).toEqual(['restore', 'adopt', 'accept'])
    // the swap is not an undo step back to the old state
    expect(await undoSteps(page)).toBe(0)
  })

  test('"Stand der App behalten" keeps the auto-save, for this version of the file, and the state counts as unsaved', async ({ page }) => {
    await startWith(page, { entry: { data: autoSaved, unsaved: false }, disk: text(fromScript), memo: text(autoSaved) })
    await question(page).getByRole('button', { name: 'Stand der App behalten' }).click()
    await expect(question(page)).toHaveCount(0)
    expect(await boardNames(page)).toEqual(['Boden'])
    expect(await calls(page)).toEqual(['restore', 'adopt', 'keep'])
    // the file holds something else: the app's state is in no file
    expect(await dirty(page)).toBe(true)
    await expect(toast(page)).toContainText('Stand der App behalten')
  })

  test('unsaved changes in the app are pointed out; Esc leaves it undecided', async ({ page }) => {
    const edited = regal([board('b1', 'Boden (geändert)')])
    await startWith(page, { entry: { data: edited, unsaved: true, saved: autoSaved }, disk: text(fromScript), memo: text(autoSaved) })
    const dlg = question(page)
    await expect(dlg.getByText('In der App gibt es ungesicherte Änderungen. Beim Laden der Datei gehen sie verloren.')).toBeVisible()

    await page.keyboard.press('Escape')
    await expect(dlg).toHaveCount(0)
    expect(await boardNames(page)).toEqual(['Boden (geändert)'])
    expect(await dirty(page)).toBe(true)
    // not answered
    expect(await calls(page)).toEqual(['restore', 'adopt'])
    // the same version is not asked about again while the app runs
    await outside(page, text(fromScript))
    await page.waitForTimeout(300)
    await expect(dlg).toHaveCount(0)
  })

  test('no question when an older auto-save holds another project (e.g. after "New")', async ({ page }) => {
    await startWith(page, { entry: { data: autoSaved, unsaved: false }, disk: text({ ...fromScript, id: 'anderes' }), memo: text(autoSaved) })
    await page.waitForTimeout(300)
    await expect(question(page)).toHaveCount(0)
    expect(await boardNames(page)).toEqual(['Boden'])
    expect(await heldPath(page)).toBe(null)
  })

  test('the file unchanged: no question, and the app knows its file again after the restart (E5)', async ({ page }) => {
    await startWith(page, { entry: { data: autoSaved, unsaved: false }, disk: text(autoSaved), memo: text(autoSaved) })
    await expect.poll(() => heldPath(page)).toBe(PATH)
    await expect(question(page)).toHaveCount(0)
    // the title names the file and its folder; ⌘S suggests the file itself, not a bare name
    await expect(page).toHaveTitle('Musterregal.abrichten.json — /Werkstatt/Projekte — Abrichten')
    await rename(page, 'b1', 'Boden 2')
    await page.keyboard.press('ControlOrMeta+s')
    await expect.poll(() => page.evaluate(() => (window as any).__fake.saves)).toEqual([PATH])
  })

  test('an entry that records its file is asked about by path, also when the file now holds another project', async ({ page }) => {
    const binding = { path: PATH, target: PATH, hash: text(autoSaved) }
    const other = regal([board('x1', 'Werkbankplatte')], { id: 'werkbank', name: 'Werkbank' })
    await startWith(page, { entry: { data: autoSaved, unsaved: false, binding }, disk: text(other), memo: text(autoSaved) })
    const dlg = question(page)
    await expect(dlg.getByText('Die Datei enthält jetzt ein anderes Projekt („Werkbank“).')).toBeVisible()
    expect(await calls(page)).toEqual(['restore', 'adopt'])
  })

  test('an entry of a project without file is not tied to the file last held', async ({ page }) => {
    await startWith(page, { entry: { data: autoSaved, unsaved: false, binding: null }, disk: text(fromScript), memo: text(autoSaved) })
    await page.waitForTimeout(300)
    await expect(question(page)).toHaveCount(0)
    expect(await heldPath(page)).toBe(null)
  })

  test('a changed file that does not load is reported; the app keeps its state', async ({ page }) => {
    await startWith(page, { entry: { data: autoSaved, unsaved: false, binding: { path: PATH, target: PATH, hash: text(autoSaved) } }, disk: '{ "id": "mr", "assemblies": ', memo: text(autoSaved) })
    await expect(page.getByText(/„Musterregal\.abrichten\.json“ wurde außerhalb der App geändert, lässt sich aber nicht laden/)).toBeVisible()
    await expect(question(page)).toHaveCount(0)
    expect(await boardNames(page)).toEqual(['Boden'])
  })
})

test.describe('While the app runs: the open file changed outside', () => {
  test('nothing unsaved: the app reloads the file and says so', async ({ page }) => {
    await openedFile(page)
    await outside(page, text(fromScript))
    await expect.poll(() => boardNames(page)).toEqual(['Boden', 'Fachboden'])
    await expect(toast(page)).toContainText('„Musterregal.abrichten.json“ wurde außerhalb der App geändert und neu geladen.')
    await expect(question(page)).toHaveCount(0)
    expect(await dirty(page)).toBe(false)
  })

  test('unsaved changes: the app asks; compare names the differences; load takes the file', async ({ page }) => {
    await openedFile(page)
    await rename(page, 'b1', 'Boden (App)')
    await outside(page, text(fromScript))
    const dlg = question(page)
    await expect(dlg).toBeVisible()
    expect(await boardNames(page)).toEqual(['Boden (App)'])
    await dlg.getByRole('button', { name: 'Vergleichen' }).click()
    const diff = page.getByTestId('changed-file-compare')
    await expect(diff).toContainText('Boden (App): Name „Boden (App)“ → „Boden“')
    await expect(diff).toContainText('Fachboden: Teil 2 entfernt („Fachboden“)')
    await dlg.getByRole('button', { name: 'Datei laden' }).click()
    await expect(dlg).toHaveCount(0)
    expect(await boardNames(page)).toEqual(['Boden', 'Fachboden'])
    expect(await dirty(page)).toBe(false)
  })

  test('unsaved changes: keep my version, then the save replaces the version shown', async ({ page }) => {
    await openedFile(page)
    await rename(page, 'b1', 'Boden (App)')
    await outside(page, text(fromScript))
    await question(page).getByRole('button', { name: 'Stand der App behalten' }).click()
    await expect(question(page)).toHaveCount(0)
    expect(await boardNames(page)).toEqual(['Boden (App)'])
    await page.keyboard.press('ControlOrMeta+s')
    await expect(toast(page)).toContainText(`Gespeichert: ${PATH}`)
    expect(await page.evaluate(() => JSON.parse((window as any).__fake.disk).assemblies[0].boards[0].name)).toBe('Boden (App)')
  })

  test('an answer is bound to the version shown: changed again, the load is refused and the app asks again', async ({ page }) => {
    await openedFile(page)
    await rename(page, 'b1', 'Boden (App)')
    await outside(page, text(fromScript))
    await expect(question(page)).toBeVisible()
    // the file changes once more while the question is open, without a notice yet
    const third = regal([board('b1', 'Boden'), board('b3', 'Rückwand', 300)])
    await page.evaluate((c) => { (window as any).__fake.disk = c }, text(third))
    await question(page).getByRole('button', { name: 'Datei laden' }).click()
    await expect(toast(page)).toContainText('wurde inzwischen noch einmal geändert')
    // asked again, now about what the file holds
    await expect(question(page)).toBeVisible()
    expect(await boardNames(page)).toEqual(['Boden (App)'])
    await question(page).getByRole('button', { name: 'Datei laden' }).click()
    await expect.poll(() => boardNames(page)).toEqual(['Boden', 'Rückwand'])
  })

  test('a save over a file changed outside is refused, and the app asks', async ({ page }) => {
    await openedFile(page)
    await rename(page, 'b1', 'Boden (App)')
    // the change arrives without a notice (no event, before the timer): the save itself finds it
    await page.evaluate((c) => { (window as any).__fake.disk = c }, text(fromScript))
    await page.keyboard.press('ControlOrMeta+s')
    await expect(toast(page)).toContainText('wurde außerhalb der App geändert, seit die App sie gelesen oder gespeichert hat. Nichts wurde geschrieben.')
    await expect(question(page)).toBeVisible()
    expect(await page.evaluate(() => (window as any).__fake.disk)).toBe(text(fromScript))
    expect(await dirty(page)).toBe(true)
    // decided later, then saved again: refused again, and asked again about the same version
    await page.keyboard.press('Escape')
    await expect(question(page)).toHaveCount(0)
    await page.keyboard.press('ControlOrMeta+s')
    await expect(question(page)).toBeVisible()
    expect(await page.evaluate(() => (window as any).__fake.disk)).toBe(text(fromScript))
  })

  test('the app\'s own save is no outside change', async ({ page }) => {
    await openedFile(page)
    await rename(page, 'b1', 'Boden 2')
    await page.keyboard.press('ControlOrMeta+s')
    await expect(toast(page)).toContainText('Gespeichert')
    await page.evaluate(() => (window as any).__fake.notice())
    await page.waitForTimeout(300)
    await expect(question(page)).toHaveCount(0)
    expect(await boardNames(page)).toEqual(['Boden 2'])
    expect(await dirty(page)).toBe(false)
  })

  test('a missing file is said once; the app keeps its state and its file', async ({ page }) => {
    await openedFile(page)
    await outside(page, null)
    await expect(toast(page)).toContainText('„Musterregal.abrichten.json“ ist gerade nicht lesbar (ENOENT)')
    expect(await boardNames(page)).toEqual(['Boden'])
    expect(await heldPath(page)).toBe(PATH)
  })

  test('a switch to another project lets the file go', async ({ page }) => {
    await openedFile(page)
    page.on('dialog', (d) => void d.accept())
    await page.getByRole('button', { name: 'Neu', exact: true }).click()
    await expect.poll(() => heldPath(page)).toBe(null)
    expect(await calls(page)).toContain('detach')
    await outside(page, text(fromScript))
    await page.waitForTimeout(300)
    await expect(question(page)).toHaveCount(0)
    expect(await boardNames(page)).toEqual([])
  })
})

test.describe('Switching files is one transaction', () => {
  test('the main process refuses: model, file, unsaved marker and undo history stay as they were', async ({ page }) => {
    await openedFile(page)
    await rename(page, 'b1', 'Boden (App)')
    const before = await page.evaluate(() => (window as any).__projectStore.getState().project)
    expect(await undoSteps(page)).toBe(1)
    // another file, but main refuses the takeover (it changed again between reading and accepting)
    await page.evaluate((c) => {
      const f = (window as any).__fake
      const other = '/Werkstatt/Projekte/Werkbank.abrichten.json'
      f.refuseAccept = true
      ;(window as any).electronAPI.fileOpen = async () => ({ kind: 'file', token: 'werkbank', revision: { path: other, target: other, hash: 'w' }, content: c, modifiedAt: 0 })
    }, text(regal([board('x1', 'Werkbankplatte')], { id: 'werkbank', name: 'Werkbank' })))
    page.on('dialog', (d) => void d.accept())
    await page.keyboard.press('ControlOrMeta+o')
    await expect(toast(page)).toContainText('wurde nicht geladen: Die Datei hat sich beim Öffnen geändert')
    expect(await page.evaluate(() => (window as any).__projectStore.getState().project)).toEqual(before)
    expect(await boardNames(page)).toEqual(['Boden (App)'])
    expect(await heldPath(page)).toBe(PATH)
    expect(await dirty(page)).toBe(true)
    expect(await undoSteps(page)).toBe(1)
    await expect(question(page)).toHaveCount(0)
  })

  test('a late reply never overwrites newer edits: the accept is taken back', async ({ page }) => {
    await openedFile(page)
    await page.evaluate((c) => { const f = (window as any).__fake; f.disk = c; f.acceptDelay = 400 }, text(fromScript))
    // nothing unsaved: the change is taken without asking, but the accept takes a while …
    await page.evaluate(() => (window as any).__fake.notice())
    await expect.poll(() => calls(page)).toContain('accept')
    // … and meanwhile the user edits
    await rename(page, 'b1', 'Boden (neuer)')
    await expect.poll(() => calls(page)).toContain('withdraw')
    expect(await boardNames(page)).toEqual(['Boden (neuer)'])
    expect(await dirty(page)).toBe(true)
    // the change is then asked about, as there is unsaved work now
    await expect(question(page)).toBeVisible()
  })

  test('opening a copy (same project id, another file) starts the eye afresh and names its folder', async ({ page }) => {
    await openedFile(page)
    await page.evaluate(() => (window as any).__uiStore.setState({ hiddenParts: ['b1'] }))
    // the copy: same content and id, another folder
    await page.evaluate(() => {
      const api = (window as any).electronAPI
      const copy = '/Werkstatt/Sicherung/Musterregal.abrichten.json'
      const content = (window as any).__fake.disk
      api.fileOpen = async () => ({ kind: 'file', token: 'kopie', revision: { path: copy, target: copy, hash: 'k' }, content, modifiedAt: 0 })
      api.acceptFile = async () => ({ path: copy, target: copy, hash: 'k' })
    })
    await page.keyboard.press('ControlOrMeta+o')
    await expect.poll(() => heldPath(page)).toBe('/Werkstatt/Sicherung/Musterregal.abrichten.json')
    expect(await page.evaluate(() => (window as any).__uiStore.getState().hiddenParts)).toEqual([])
    await expect(page).toHaveTitle('Musterregal.abrichten.json — /Werkstatt/Sicherung — Abrichten')
  })
})
