import { test, expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { bootWithSample } from './helpers'

/**
 * Deleting hardware that boards carry, and the project file, through the real panels:
 *  - deleting a project hardware item that boards carry offers a replacement first (× in the hardware panel,
 *    askRemoval, decision 0156), and "Keep" leaves it; an item removed all the same (a file, a script) shows in
 *    the cost panel, the print and the CSV as missing with "–" and the note that the total is too low (before,
 *    the CSV had empty cells and no note); undo brings it back;
 *  - ⌘S suggests the file the project was opened from, the title names that file with a bullet while unsaved;
 *    after New the bare name; a file main refuses as read-only is said in the status bar, the project stays unsaved.
 */

async function addProjectHandle(page: Page, assemblyId: string, boardIds: string[]): Promise<string> {
  return page.evaluate(({ a, bs }) => {
    const s = window.__projectStore.getState()
    const id = s.addCustomHardware({ name: 'Prüfgriff', nameEn: 'Test handle', category: 'handles', unitPrice: 2.5 } as any)
    for (const b of bs) window.__projectStore.getState().updateBoard(a, b, { hardware: [{ hardwareId: id, quantity: 2 }] })
    return id
  }, { a: assemblyId, bs: boardIds })
}

test.describe('Missing hardware and the project file', () => {
  test('a deleted hardware item reads the same in panel, print and CSV, and undo brings it back', async ({ page }) => {
    const { assemblyId } = await bootWithSample(page)
    const boards = await page.evaluate((a) => window.__projectStore.getState().project.assemblies.find((x) => x.id === a)!.boards.slice(0, 2).map((b) => b.id), assemblyId)
    const id = await addProjectHandle(page, assemblyId, boards)

    // × in the hardware panel no longer deletes an item boards carry (decision 0156): it offers a replacement, and
    // "Keep" leaves it; nothing asks through the browser's confirm any more
    await page.evaluate(() => window.__uiStore.getState().setShowHardwarePanel(true))
    const asked: string[] = []
    page.on('dialog', (d) => { asked.push(d.message()); void d.accept() })
    await page.getByRole('tab', { name: 'Eigene' }).click()
    await page.getByRole('row', { name: /Prüfgriff/ }).getByRole('button', { name: 'Löschen' }).click()
    const replace = page.getByRole('dialog', { name: 'Beschlag Prüfgriff ersetzen und löschen' })
    await expect(replace.getByTestId('replace-users')).toHaveText('4 Stück an 2 Teilen.')
    await replace.getByRole('button', { name: 'Behalten' }).click()
    expect(asked).toEqual([])
    expect(await page.evaluate(() => (window.__projectStore.getState().project.customHardware ?? []).length)).toBe(1)
    await page.evaluate(() => window.__uiStore.getState().setShowHardwarePanel(false))
    // a missing item still comes from a file or a script that removed it: the store's own removal stands for it
    await page.evaluate((hw) => window.__projectStore.getState().removeCustomHardware(hw), id)
    expect(await page.evaluate(() => (window.__projectStore.getState().project.customHardware ?? []).length)).toBe(0)

    // panel: "fehlt", "–" for unit price and total, the note
    await page.evaluate(() => window.__uiStore.getState().setShowCostPanel(true))
    const missingRow = page.getByTestId('cost-hw-missing')
    await expect(missingRow).toContainText(id)
    await expect(missingRow).toContainText('fehlt')
    await expect(missingRow.locator('td').nth(2)).toHaveText('–')
    await expect(missingRow.locator('td').nth(3)).toHaveText('–')
    const note = (await page.getByTestId('cost-hw-missing-note').textContent())!
    expect(note).toMatch(/Die Summe ist darum zu niedrig/)

    // print: the same sign and the same note
    // print goes through a sandboxed iframe: catch its print() (as in 21-calc-panels)
    await page.evaluate(() => {
      const w = window as any
      w.__printed = []
      const desc = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, 'contentWindow')!
      Object.defineProperty(HTMLIFrameElement.prototype, 'contentWindow', {
        configurable: true,
        get() {
          const win = desc.get!.call(this)
          if (win) win.print = () => w.__printed.push({ html: win.document.documentElement.outerHTML })
          return win
        }
      })
    })
    await page.getByRole('button', { name: /PDF drucken|Print PDF/ }).click()
    await expect.poll(() => page.evaluate(() => (window as any).__printed.length)).toBe(1)
    const html = await page.evaluate(() => (window as any).__printed[0].html as string)
    expect(html).toContain(`<tr><td>Beschlag</td><td>${id} (fehlt)</td><td>4</td><td>–</td></tr>`)
    expect(html).toContain(note)

    // CSV (the browser build downloads it): the same sign and the same note
    const download = page.waitForEvent('download')
    await page.getByRole('button', { name: /Als CSV exportieren|Export as CSV/ }).click()
    const csv = await readFile((await (await download).path())!, 'utf8')
    const line = csv.split('\n').find((l) => l.includes(`${id} (fehlt)`))
    expect(line).toBeDefined()
    expect(line!.split(/[;,]/)).toEqual(['"Beschlag"', `"${id} (fehlt)"`, '4', '"–"', '"–"'])
    expect(csv).toContain(`"${note}"`)

    // undo: the item is back, nothing is missing
    await page.evaluate(() => window.__uiStore.getState().setShowCostPanel(false))
    await page.evaluate(() => (window.__projectStore.temporal.getState() as any).undo())
    expect(await page.evaluate(() => (window.__projectStore.getState().project.customHardware ?? []).map((h) => h.name))).toEqual(['Prüfgriff'])
    await page.evaluate(() => window.__uiStore.getState().setShowCostPanel(true))
    await expect(page.getByTestId('cost-hw-missing')).toHaveCount(0)
  })

  test('⌘S suggests the opened file, the title names it, New suggests the bare name, a read-only file is refused', async ({ page }) => {
    await bootWithSample(page)
    // the Electron bridge, as main would answer: open hands a file, save records what it was asked to suggest
    await page.evaluate(() => {
      const w = window as any
      w.__saveCalls = [] as string[]
      w.__saveRefuse = false
      const content = JSON.stringify(window.__projectStore.getState().project)
      const path = '/Ablage/Musterküche.abrichten.json'
      const revision = (hash: string) => ({ path, target: path, hash })
      w.electronAPI = {
        ...w.electronAPI,
        fileOpen: async () => ({ kind: 'file', token: 't1', revision: revision('h1'), content, modifiedAt: 0 }),
        acceptFile: async () => revision('h1'),
        fileSave: async (_data: string, name: string) => {
          w.__saveCalls.push(name)
          // what the renderer receives when main throws ReadOnlyFileError (src/main/safeWrite.ts)
          if (w.__saveRefuse) throw new Error(`Error invoking remote method 'file:save': ReadOnlyFileError: abrichten:read-only ${name}`)
          return { revision: { path: name, target: name, hash: 'h2' }, notes: [] }
        }
      }
    })
    const saves = () => page.evaluate(() => (window as any).__saveCalls as string[])
    const edit = () => page.evaluate(() => {
      const p = window.__projectStore.getState().project
      window.__projectStore.getState().updateBoard(p.assemblies[0].id, p.assemblies[0].boards[0].id, { width: p.assemblies[0].boards[0].width + 1 })
    })

    page.on('dialog', (d) => void d.accept())
    await page.keyboard.press('ControlOrMeta+o')
    // the title names the file and its folder, so a copy elsewhere can be told apart
    await expect(page).toHaveTitle(/^Musterküche\.abrichten\.json( •)? — \/Ablage — Abrichten$/)
    await edit()
    await expect(page).toHaveTitle('Musterküche.abrichten.json • — /Ablage — Abrichten')
    await page.keyboard.press('ControlOrMeta+s')
    await expect.poll(saves).toEqual(['/Ablage/Musterküche.abrichten.json'])
    await expect(page).toHaveTitle('Musterküche.abrichten.json — /Ablage — Abrichten')

    // read-only: refused with a clear sentence, the project stays unsaved
    await edit()
    await page.evaluate(() => { (window as any).__saveRefuse = true })
    await page.keyboard.press('ControlOrMeta+s')
    await expect(page.getByTestId('app-toast')).toContainText('„Musterküche.abrichten.json“ ist schreibgeschützt')
    await expect(page.getByTestId('app-toast')).toContainText('Nichts wurde geschrieben')
    await expect(page.getByTestId('app-toast')).not.toContainText('invoking remote method')
    await expect(page).toHaveTitle('Musterküche.abrichten.json • — /Ablage — Abrichten')
    await page.evaluate(() => { (window as any).__saveRefuse = false })

    // New: a project without a file, ⌘S suggests the bare (safe) name, not the old file
    await page.getByRole('button', { name: 'Neu', exact: true }).click()
    await page.evaluate(() => window.__projectStore.getState().setProjectName('Regal 60/80'))
    await page.keyboard.press('ControlOrMeta+s')
    await expect.poll(async () => (await saves()).at(-1)).toMatch(/^[^/]+\.abrichten\.json$/)
  })
})
