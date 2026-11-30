import { test, expect } from '@playwright/test'
import { bootWithSample, deselectAll } from './helpers'

/**
 * The parts column is a tree for the keyboard (decision 0297): its rows are tree items with one tab stop; ↑ ↓ move,
 * → opens a group or moves into it, ← closes it or moves to the group a part belongs to, Enter chooses a row as a
 * click does. Moving does not choose, and the arrow keys in the tree never nudge the selected part.
 */
test('the parts tree takes the keyboard: one tab stop, arrows move, → and ← open and close, Enter chooses', async ({ page }) => {
  const { assemblyId, firstBoardId } = await bootWithSample(page)
  await deselectAll(page)
  await page.evaluate(() => window.__uiStore.getState().setShowAssemblyDrawer(true))
  // by its name: once a part is chosen, the properties card shows its findings as a tree of their own (decision 0334)
  const tree = page.getByRole('tree', { name: /^(Baugruppen|Assemblies)$/ })
  await expect(tree).toBeVisible()
  const group = tree.locator(`[data-tree-key="a:${assemblyId}"]`)
  await expect(group).toHaveAttribute('role', 'treeitem')
  // one tab stop: the first row
  await expect(tree.locator('[role="treeitem"][tabindex="0"]')).toHaveCount(1)
  await group.focus()
  await expect(group).toHaveAttribute('aria-expanded', 'false')

  // → opens the group, → again moves into it, to its first part
  await page.keyboard.press('ArrowRight')
  await expect(group).toHaveAttribute('aria-expanded', 'true')
  await page.keyboard.press('ArrowRight')
  const focused = () => page.evaluate(() => (document.activeElement as HTMLElement | null)?.dataset.treeKey ?? null)
  await expect.poll(focused).toMatch(/^b:/)
  // ↓ moves on without choosing
  const first = await focused()
  await page.keyboard.press('ArrowDown')
  await expect.poll(focused).not.toBe(first)
  expect(await page.evaluate(() => window.__uiStore.getState().selectedBoardIds)).toEqual([])
  // Enter chooses the part, as a click does
  const key = (await focused())!.slice(2)
  await page.keyboard.press('Enter')
  await expect.poll(() => page.evaluate(() => window.__uiStore.getState().selectedBoardIds)).toEqual([key])
  // the arrow keys stay the tree's: the part does not move
  const x = () => page.evaluate((id) => window.__projectStore.getState().project.assemblies.flatMap((a: any) => a.boards).find((b: any) => b.id === id).position.x, key)
  const before = await x()
  await page.keyboard.press('ArrowUp')
  expect(await x()).toBe(before)
  // ← on a part goes to its group, ← again closes it; the tab stop follows the focus
  await page.keyboard.press('ArrowLeft')
  await expect.poll(focused).toBe(`a:${assemblyId}`)
  await page.keyboard.press('ArrowLeft')
  await expect(group).toHaveAttribute('aria-expanded', 'false')
  await expect(tree.locator('[role="treeitem"][tabindex="0"]')).toHaveCount(1)
  await expect(group).toHaveAttribute('tabindex', '0')
  expect(firstBoardId).toBeTruthy()
})
