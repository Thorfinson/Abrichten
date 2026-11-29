import { test, expect, type Page } from '@playwright/test'
import { bootWithSample, getBoard } from './helpers'
import { appMenuTemplate } from '../../src/main/appMenu'

/**
 * E9: undo or save might act twice on macOS, once from the page and once from the menu. On macOS the page sees a key
 * first; Electron offers the menu only a key the page left alone (no preventDefault), and the menu item then sends its
 * command to the page (src/main/appMenu.ts, hooks/useKeyboard.ts runMenuCommand). So one press acts once as long as
 * the page, for every key of the menu, either acts and prevents the default, or leaves the key alone and does not act.
 *
 * This test holds the page to that, with the menu simulated as Electron runs it: after each key press has gone through
 * the page, a key of the menu's own template (its accelerators, read from appMenuTemplate) that the page left alone is
 * handed to the menu, which sends its command through the bridge. In every context one press gives one action: no
 * focus, a text field, a checkbox, under a dialog, and a click in the menu. What it cannot test: Electron's own half
 * (a prevented key never reaches the menu) needs a real macOS key press.
 */

/** The menu's keys: each accelerator of the template, with the command its click sends */
function menuCommands(): { key: string; shift: boolean; command: string }[] {
  const keys: { key: string; shift: boolean; command: string }[] = []
  let sent = ''
  const template = appMenuTemplate(true, 'Abrichten', (command) => { sent = command })
  for (const top of template) {
    for (const item of (top.submenu as { accelerator?: string; click?: (item: unknown, win: unknown, e: unknown) => void }[])) {
      if (!item.accelerator || !item.click) continue
      sent = ''
      item.click(item, undefined, {})
      const parts = item.accelerator.split('+')
      keys.push({ key: parts[parts.length - 1].toLowerCase(), shift: parts.includes('Shift'), command: sent })
    }
  }
  return keys
}

async function macWithMenu(page: Page): Promise<void> {
  const keys = menuCommands()
  expect(keys.map((k) => k.command).sort()).toEqual(['redo', 'save', 'selectAll', 'undo'])
  await page.addInitScript((keys) => {
    Object.defineProperty(Navigator.prototype, 'platform', { get: () => 'MacIntel', configurable: true })
    const w = window as any
    w.__saves = 0
    w.__menuGot = [] as string[]
    w.__prevented = [] as boolean[]
    w.electronAPI = {
      fileOpen: async () => null,
      fileExport: async () => null,
      fileSave: async (_data: string, name: string) => { w.__saves++; const path = `/Ablage/${name}`; return { revision: { path, target: path, hash: 'h' }, notes: [] } },
      onMenuCommand: (handler: (c: string) => void) => { w.__menu = handler; return () => { w.__menu = null } }
    }
    // Electron's order on macOS: the page first; a menu key the page left alone then goes to the menu
    window.addEventListener('keydown', (e) => {
      if (!e.metaKey || e.ctrlKey || e.altKey) return
      setTimeout(() => {
        w.__prevented.push(e.defaultPrevented)
        if (e.defaultPrevented) return
        const k = keys.find((x: { key: string; shift: boolean }) => x.key === e.key.toLowerCase() && x.shift === e.shiftKey)
        if (!k) return
        w.__menuGot.push(k.command)
        w.__menu?.(k.command)
      }, 0)
    }, true)
  }, keys)
}

const menuGot = (page: Page) => page.evaluate(() => (window as any).__menuGot.splice(0) as string[])
const saves = (page: Page) => page.evaluate(() => (window as any).__saves as number)
const settle = (page: Page) => page.evaluate(() => new Promise((r) => setTimeout(r, 30)))

async function press(page: Page, combo: string): Promise<void> {
  await page.keyboard.press(combo)
  await settle(page)
}

test.describe('E9: one key press acts once on macOS, page or menu, never both', () => {
  test.beforeEach(async ({ page }) => { await macWithMenu(page) })

  test('no focus: the page acts, the menu gets nothing', async ({ page }) => {
    const { assemblyId, firstBoardId } = await bootWithSample(page)
    const w0 = (await getBoard(page, firstBoardId)).width
    for (const d of [1, 2, 3]) {
      await page.evaluate(({ a, b, w }) => window.__projectStore.getState().updateBoard(a, b, { width: w }), { a: assemblyId, b: firstBoardId, w: w0 + d })
    }
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())

    await press(page, 'Meta+z')
    expect((await getBoard(page, firstBoardId)).width).toBe(w0 + 2)   // one step back, not two
    await press(page, 'Meta+Shift+z')
    expect((await getBoard(page, firstBoardId)).width).toBe(w0 + 3)
    const before = await saves(page)
    await press(page, 'Meta+s')
    await expect.poll(() => saves(page)).toBe(before + 1)
    await settle(page)
    expect(await saves(page)).toBe(before + 1)
    await page.evaluate(({ a, b }) => window.__uiStore.getState().selectBoard(a, b), { a: assemblyId, b: firstBoardId })
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
    await press(page, 'Meta+a')
    const all = await page.evaluate((a) => window.__projectStore.getState().project.assemblies.find((x: any) => x.id === a).boards.length, assemblyId)
    expect((await page.evaluate(() => window.__uiStore.getState().selectedBoardIds)).length).toBe(all)
    expect(await menuGot(page)).toEqual([])
  })

  test('a text field: undo and select all are the menu\'s, once, on the field; save is the page\'s, once', async ({ page }) => {
    const { firstBoardId } = await bootWithSample(page)
    const width = (await getBoard(page, firstBoardId)).width
    await page.evaluate(() => window.__uiStore.getState().setShowCommandPalette(true))
    const field = page.locator('[aria-modal="true"] input[type=text]')
    await field.focus()
    await page.keyboard.insertText('regal')
    await expect(field).toHaveValue('regal')

    await press(page, 'Meta+z')
    expect(await menuGot(page)).toEqual(['undo'])
    await expect(field).toHaveValue('')
    expect((await getBoard(page, firstBoardId)).width).toBe(width)

    await page.keyboard.insertText('wand')
    await press(page, 'Meta+a')
    expect(await menuGot(page)).toEqual(['selectAll'])
    expect(await field.evaluate((el: HTMLInputElement) => [el.selectionStart, el.selectionEnd])).toEqual([0, 4])

    const before = await saves(page)
    await press(page, 'Meta+s')
    await expect.poll(() => saves(page)).toBe(before + 1)
    await settle(page)
    expect(await saves(page)).toBe(before + 1)
    expect(await menuGot(page)).toEqual([])
  })

  test('a checkbox in focus: undo is the app\'s, once', async ({ page }) => {
    const { assemblyId, firstBoardId } = await bootWithSample(page)
    const w0 = (await getBoard(page, firstBoardId)).width
    for (const d of [1, 2]) {
      await page.evaluate(({ a, b, w }) => window.__projectStore.getState().updateBoard(a, b, { width: w }), { a: assemblyId, b: firstBoardId, w: w0 + d })
    }
    await page.evaluate(() => {
      const box = document.createElement('input')
      box.type = 'checkbox'
      box.id = 'test-box'
      document.body.appendChild(box)
      box.focus()
    })
    await press(page, 'Meta+z')
    expect((await getBoard(page, firstBoardId)).width).toBe(w0 + 1)
    expect(await menuGot(page)).toEqual([])
  })

  test('under a dialog: undo does nothing, save saves once', async ({ page }) => {
    const { assemblyId, firstBoardId } = await bootWithSample(page)
    const w0 = (await getBoard(page, firstBoardId)).width
    await page.evaluate(({ a, b, w }) => window.__projectStore.getState().updateBoard(a, b, { width: w }), { a: assemblyId, b: firstBoardId, w: w0 + 1 })
    await page.evaluate(() => window.__uiStore.getState().setShowShortcutsOverlay(true))
    await page.locator('[aria-modal="true"]').first().focus()
    await press(page, 'Meta+z')
    expect((await getBoard(page, firstBoardId)).width).toBe(w0 + 1)
    const before = await saves(page)
    await press(page, 'Meta+s')
    await expect.poll(() => saves(page)).toBe(before + 1)
    await settle(page)
    expect(await saves(page)).toBe(before + 1)
    expect(await menuGot(page)).toEqual([])
  })

  test('a click in the menu acts once, as its key', async ({ page }) => {
    const { assemblyId, firstBoardId } = await bootWithSample(page)
    const w0 = (await getBoard(page, firstBoardId)).width
    for (const d of [1, 2]) {
      await page.evaluate(({ a, b, w }) => window.__projectStore.getState().updateBoard(a, b, { width: w }), { a: assemblyId, b: firstBoardId, w: w0 + d })
    }
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
    await page.evaluate(() => (window as any).__menu('undo'))
    expect((await getBoard(page, firstBoardId)).width).toBe(w0 + 1)
    await page.evaluate(({ a, b }) => window.__uiStore.getState().selectBoard(a, b), { a: assemblyId, b: firstBoardId })
    await page.evaluate(() => (window as any).__menu('selectAll'))
    const all = await page.evaluate((a) => window.__projectStore.getState().project.assemblies.find((x: any) => x.id === a).boards.length, assemblyId)
    expect((await page.evaluate(() => window.__uiStore.getState().selectedBoardIds)).length).toBe(all)
    // E34: the parts, not the page's text as the menu's role "Select All" did
    expect(await page.evaluate(() => window.getSelection()?.toString() ?? '')).toBe('')
  })
})
