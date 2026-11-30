import { test, expect, type Page } from '@playwright/test'
import { bootWithSample, selectBoard, getBoard } from './helpers'

/**
 * Keys while a control has focus (hooks/useKeyboard.ts):
 *  - a checkbox or a slider has no typing of its own: Ctrl+Z is the app's undo there;
 *  - Ctrl+S in a text field hands the typed value over and saves, on every platform (before, only the
 *    macOS menu caught the key; on Windows and Linux it did nothing);
 *  - after that save the field keeps the focus, so Backspace edits the field and does not delete the
 *    selected part.
 */

/** A stand-in for the preload bridge that records what was saved. */
async function recordSaves(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const w = window as any
    w.__saved = []
    w.electronAPI = {
      fileOpen: async () => null,
      fileExport: async () => null,
      // what file:save answers: the revision written, and what it could not keep (src/shared/projectFile.ts)
      fileSave: async (data: string, name: string) => {
        w.__saved.push(data)
        const path = `/test/${name}`
        return { revision: { path, target: path, hash: 'h' }, notes: [] }
      },
      onMenuCommand: () => () => {}
    }
  })
}

async function openSection(page: Page, id: string): Promise<void> {
  const head = page.locator(`button[aria-controls="card-section-${id}"]`)
  await expect(head).toBeVisible()
  if ((await head.getAttribute('aria-expanded')) !== 'true') await head.click()
}

test.describe('Keys while a control has focus', () => {
  test('Ctrl+Z with a checkbox in focus undoes the last change of the design', async ({ page }) => {
    const { assemblyId, firstBoardId } = await bootWithSample(page)
    const before = (await getBoard(page, firstBoardId)).width
    await page.evaluate(({ a, b, w }) => window.__projectStore.getState().updateBoard(a, b, { width: w + 7 }), { a: assemblyId, b: firstBoardId, w: before })
    expect((await getBoard(page, firstBoardId)).width).toBe(before + 7)

    // the legend's controls: it starts folded to its head (decision 0285)
    await page.evaluate(() => { window.__uiStore.getState().toggleStaticOverlay(); window.__uiStore.getState().setStaticLegendCollapsed(false) })
    const box = page.getByTestId('static-contours')
    await expect(box).toBeVisible()
    await box.focus()
    await page.keyboard.press('Control+z')
    expect((await getBoard(page, firstBoardId)).width).toBe(before)
    await expect(box).toBeFocused()
  })

  test('Ctrl+S in a text field saves what was typed, and the field keeps the focus', async ({ page }) => {
    await recordSaves(page)
    const { assemblyId, firstBoardId } = await bootWithSample(page)
    await selectBoard(page, assemblyId, firstBoardId)
    await openSection(page, 'transform')
    const x = page.getByTestId('vec3-position-x')
    await expect(x).toBeVisible()

    await x.fill('47,5')
    await page.keyboard.press('Control+s')
    await expect.poll(() => page.evaluate(() => (window as any).__saved.length)).toBe(1)
    const saved = JSON.parse(await page.evaluate(() => (window as any).__saved[0]))
    expect(saved.assemblies[0].boards.find((b: { id: string }) => b.id === firstBoardId).position.x).toBe(47.5)
    expect((await getBoard(page, firstBoardId)).position.x).toBe(47.5)
    await expect(page).not.toHaveTitle(/•/)

    // the field still has the focus: Backspace edits it, the selected part stays
    await expect(x).toBeFocused()
    await page.keyboard.press('Backspace')
    const ids = await page.evaluate(() => window.__projectStore.getState().project.assemblies[0].boards.map((b: { id: string }) => b.id))
    expect(ids).toContain(firstBoardId)
  })
})
