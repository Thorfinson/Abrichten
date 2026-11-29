import { test, expect, type Page } from '@playwright/test'

/*
 * A project file names its format (decision 0170), in the window, with the main process stood in for by a fake that
 * holds one file:
 *  - a file of a newer format opens read only: the title says "nur lesen", the load report names the format first and
 *    says why, and ⌘S/Ctrl+S writes nothing and says so;
 *  - a file of this app's format opens as before;
 *  - "Für eine ältere App speichern (Format 1)" writes a copy through the export dialog, without the format field, and
 *    the window keeps its file.
 */

const board = (id: string, name: string, y = 0) => ({ id, name, width: 600, height: 18, depth: 560, position: { x: 0, y, z: 0 }, materialId: 'spanplatte', partNo: 1 })
const regal = (extra: Record<string, unknown> = {}) => ({
  ...extra, id: 'mr', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  assemblies: [{ id: 'a', name: 'Regal', visible: true, boards: [board('b1', 'Boden')], joints: [] }]
})
const PATH = '/Werkstatt/Projekte/Musterregal.abrichten.json'

async function start(page: Page, disk: string): Promise<void> {
  await page.addInitScript(({ path, disk }) => {
    try { localStorage.setItem('abrichten-welcomed', '1') } catch { /* */ }
    const w = window as any
    const f = w.__fake = { disk, saves: [] as string[], exports: [] as { content: string; name: string }[] }
    const observe = () => ({ kind: 'file', token: `t:${f.disk.length}`, revision: { path, target: path, hash: f.disk }, content: f.disk, modifiedAt: 0 })
    w.electronAPI = {
      fileOpen: async () => observe(),
      fileSave: async (data: string) => { f.saves.push(data); f.disk = data; return { revision: { path, target: path, hash: data }, notes: [] } },
      fileExport: async (content: string, name: string) => { f.exports.push({ content, name }); return `/Werkstatt/Weitergabe/${name}` },
      restoreFile: async () => ({ known: null, observation: null }),
      acceptFile: async () => ({ path, target: path, hash: f.disk }),
      withdrawFile: async () => {},
      keepFile: async () => {},
      detachFile: async () => {},
      checkFile: async () => null,
      onFileNotice: () => () => {}
    }
  }, { path: PATH, disk })
  await page.goto('/')
  await page.waitForFunction(() => !!(window as any).__projectStore)
}

const toast = (page: Page) => page.getByTestId('app-toast')
const cmd = process.platform === 'darwin' ? 'Meta' : 'Control'

test('a file of a newer format opens read only, says why, and is never saved', async ({ page }) => {
  await start(page, JSON.stringify(regal({ formatVersion: 3 }), null, 2))
  await page.keyboard.press(`${cmd}+o`)
  await expect(page.getByTestId('load-changes-format')).toHaveText('Dateiformat 3 · diese App liest und schreibt Format 2: nur lesen, Speichern gesperrt')
  await expect(page.getByTestId('load-changes')).toContainText('Dateiformat 3 ist neuer als diese App (Format 2) – nur lesen')
  await expect(page).toHaveTitle('Musterregal.abrichten.json (nur lesen) — /Werkstatt/Projekte — Abrichten')
  await page.getByTestId('load-changes').getByRole('button', { name: 'Verstanden' }).click()

  // an edit is possible, a save is not
  await page.evaluate(() => window.__projectStore.getState().updateBoard('a', 'b1', { width: 580 }))
  await expect(page).toHaveTitle('Musterregal.abrichten.json • (nur lesen) — /Werkstatt/Projekte — Abrichten')
  await page.keyboard.press(`${cmd}+s`)
  await expect(toast(page)).toContainText('Nicht gespeichert: Das Projekt stammt aus einer Datei im Dateiformat 3, diese App kennt Format 2.')
  expect(await page.evaluate(() => (window as any).__fake.saves.length)).toBe(0)
})

test('a file of this app\'s format opens as before; a copy for format 1 leaves the format field out', async ({ page }) => {
  await start(page, JSON.stringify(regal({ formatVersion: 2 }), null, 2))
  await page.keyboard.press(`${cmd}+o`)
  await expect(page).toHaveTitle('Musterregal.abrichten.json — /Werkstatt/Projekte — Abrichten')
  await expect(page.getByTestId('load-changes')).toHaveCount(0)
  expect(await page.evaluate(() => 'formatVersion' in window.__projectStore.getState().project)).toBe(false)

  // the palette: a copy for an app of format 1
  await page.evaluate(() => window.__uiStore.getState().setShowCommandPalette(true))
  await page.locator('[aria-modal="true"] input[type=text]').fill('ältere App')
  await page.getByText('Für eine ältere App speichern (Format 1) …').click()
  await expect(toast(page)).toContainText('Für Format 1 gespeichert: /Werkstatt/Weitergabe/Musterregal (Format 1).abrichten.json')
  const exported = await page.evaluate(() => (window as any).__fake.exports[0])
  expect(exported.name).toBe('Musterregal (Format 1).abrichten.json')
  const file = JSON.parse(exported.content)
  expect('formatVersion' in file).toBe(false)
  expect(file.assemblies[0].boards[0].name).toBe('Boden')
  // the window keeps its own file, and saving writes this app's format
  await page.keyboard.press(`${cmd}+s`)
  await expect.poll(() => page.evaluate(() => (window as any).__fake.saves.length)).toBe(1)
  expect(JSON.parse(await page.evaluate(() => (window as any).__fake.saves[0])).formatVersion).toBe(2)
})
