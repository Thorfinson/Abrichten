import { test, expect } from '@playwright/test'
import { bootWithSample } from './helpers'

/**
 * The macOS menu (src/main/appMenu.ts) sends File › Save and Edit ›
 * Undo / Redo to the page as menu:command (preload onMenuCommand). The page runs them by the rules of the keys
 * (hooks/useKeyboard.ts runMenuCommand):
 *  - without a text field in focus: the app's undo and redo of the design, and save;
 *  - with a text field in focus: the field's own undo of its typing, the design stays; save hands the field's
 *    value over first and saves;
 *  - under a dialog, focus not in a text field: undo does nothing, as the key.
 * Before, Undo and Redo were the menu's roles: a click undid only a text field's typing, never the design.
 */

test.describe('Menu commands', () => {
  test('save, undo and redo from the menu are the app\'s; in a text field undo is the field\'s', async ({ page }) => {
    // the Electron bridge, as preload offers it: the menu command arrives through onMenuCommand
    await page.addInitScript(() => {
      const w = window as any
      w.__saveCalls = []
      w.electronAPI = {
        fileOpen: async () => null,
        fileExport: async () => null,
        fileSave: async (_data: string, name: string) => {
          w.__saveCalls.push(name)
          const path = `/Ablage/${name}`
          return { revision: { path, target: path, hash: 'h' }, notes: [] }
        },
        onMenuCommand: (handler: (c: string) => void) => { w.__menu = handler; return () => { w.__menu = null } }
      }
    })
    await bootWithSample(page)
    const menu = (c: 'save' | 'undo' | 'redo' | 'selectAll') => page.evaluate((cmd) => (window as any).__menu(cmd), c)
    const width = () => page.evaluate(() => window.__projectStore.getState().project.assemblies[0].boards[0].width)
    const w0 = await width()
    await page.evaluate(() => {
      const p = window.__projectStore.getState().project
      window.__projectStore.getState().updateBoard(p.assemblies[0].id, p.assemblies[0].boards[0].id, { width: p.assemblies[0].boards[0].width + 5 })
    })
    expect(await width()).toBe(w0 + 5)

    // no text field in focus: the app's undo and redo
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
    await menu('undo')
    expect(await width()).toBe(w0)
    await menu('redo')
    expect(await width()).toBe(w0 + 5)

    // select all (E34): the parts of the assembly worked in, as ⌘A, not the page's text
    await page.evaluate(() => { const p = window.__projectStore.getState().project; window.__uiStore.getState().selectBoard(p.assemblies[0].id, p.assemblies[0].boards[0].id) })
    await menu('selectAll')
    expect(await page.evaluate(() => window.__uiStore.getState().selectedBoardIds.length)).toBe(await page.evaluate(() => window.__projectStore.getState().project.assemblies[0].boards.length))
    expect(await page.evaluate(() => window.getSelection()?.toString() ?? '')).toBe('')
    await page.evaluate(() => window.__uiStore.getState().deselectAll())

    // save: the app's save, the project counts as saved
    await menu('save')
    await expect.poll(() => page.evaluate(() => (window as any).__saveCalls.length)).toBe(1)
    await expect(page).not.toHaveTitle(/•/)

    // a text field in focus: the field's own undo, the design stays
    await page.evaluate(() => window.__uiStore.getState().setShowCommandPalette(true))
    const field = page.locator('[aria-modal="true"] input[type=text]')
    await field.focus()
    await page.keyboard.insertText('regal')        // one step of typing (key by key Chrome undoes in pieces)
    await expect(field).toHaveValue('regal')
    await menu('undo')
    await expect(field).toHaveValue('')
    expect(await width()).toBe(w0 + 5)

    // under the dialog, focus not in the field: undo does nothing, as ⌘Z there
    await page.locator('[aria-modal="true"]').first().focus()
    await menu('undo')
    expect(await width()).toBe(w0 + 5)

    // save with focus in a text field: saved (the field hands its value over first)
    await field.focus()
    await menu('save')
    await expect.poll(() => page.evaluate(() => (window as any).__saveCalls.length)).toBe(2)
  })
})
