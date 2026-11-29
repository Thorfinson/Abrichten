import { test, expect, type Page } from '@playwright/test'

/**
 * E14 remainder: an auto-save that no longer loads is set aside at the start ("unreadable-…" in the app's database),
 * and nothing in the app gave it back. "Zurückgelegte Sicherung als Datei speichern" writes it, as it was, through the
 * export dialog, and the status bar says why it did not load. Invented shelf unit, a part 200 m from the origin.
 */

const broken = {
  id: 'mr', name: 'Musterregal', assemblies: [{ id: 'a', name: 'Regal', boards: [
    { id: 'b1', name: 'Boden', width: 600, height: 18, depth: 300, position: { x: 200_000, y: 0, z: 0 }, materialId: 'spanplatte' }
  ], joints: [] }]
}

async function startWithBrokenAutoSave(page: Page): Promise<void> {
  await page.addInitScript(() => {
    try { localStorage.setItem('abrichten-welcomed', '1') } catch { /* */ }
    const w = window as any
    w.__exports = [] as { content: string; name: string }[]
    w.electronAPI = {
      fileOpen: async () => null,
      fileSave: async () => null,
      fileExport: async (content: string, name: string) => { w.__exports.push({ content, name }); return `/Werkstatt/Rettung/${name}` },
      onFileNotice: () => () => {}
    }
  })
  await page.goto('/')
  await page.waitForFunction(async () => (await indexedDB.databases()).some((d) => d.name === 'abrichten-db'))
  await page.evaluate((data) => new Promise<void>((resolve, reject) => {
    const req = indexedDB.open('abrichten-db')
    req.onerror = () => reject(req.error)
    req.onsuccess = () => {
      const tx = req.result.transaction('projects', 'readwrite')
      tx.objectStore('projects').put({ key: 'current', data })
      tx.oncomplete = () => { req.result.close(); resolve() }
      tx.onerror = () => reject(tx.error)
    }
  }), broken)
  await page.reload()
  await page.waitForFunction(() => !!(window as any).__projectStore)
}

test('an auto-save set aside as unreadable is given back as a file, with why it did not load', async ({ page }) => {
  await startWithBrokenAutoSave(page)
  await expect(page.getByTestId('app-toast')).toContainText('Automatische Sicherung konnte nicht geladen werden')
  await expect(page.getByTestId('app-toast')).toContainText('Zurückgelegte Sicherung als Datei speichern')
  expect(await page.evaluate(() => window.__projectStore.getState().project.name)).not.toBe('Musterregal')

  await page.evaluate(() => window.__uiStore.getState().setShowCommandPalette(true))
  await page.locator('[aria-modal="true"] input[type=text]').fill('Sicherung')
  await page.getByText('Zurückgelegte Sicherung als Datei speichern …', { exact: true }).click()
  await expect(page.getByTestId('app-toast')).toContainText('Zurückgelegte Sicherung vom')
  await expect(page.getByTestId('app-toast')).toContainText('position must be')
  const exported = await page.evaluate(() => (window as any).__exports[0])
  expect(exported.name).toMatch(/^Musterregal \(Sicherung \d{4}-\d{2}-\d{2}\)\.abrichten\.json$/)
  expect(JSON.parse(exported.content)).toEqual(broken)
})
