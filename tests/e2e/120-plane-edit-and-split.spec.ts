import { test, expect, type Page } from '@playwright/test'
import { bootWithSample, selectBoard } from './helpers'

/**
 * Bulk edits by a plane and splitting a part, in the window (decisions 0150, 0151): the worktop of an invented shelf
 * "Musterregal" raised by 15 mm from the panels menu's modelling tools — the preview names what moves and what
 * stretches, "Change" is one undo step; the shelf split from its context menu with a 4 mm gap.
 */

async function loadShelf(page: Page): Promise<void> {
  await page.evaluate(() => {
    const p = (id: string, name: string, x: number, y: number, z: number, width: number, height: number, depth: number, extra = {}) =>
      ({ id, name, width, height, depth, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', color: '#d2b48c', ...extra })
    window.__projectStore.getState().loadProject({
      id: 'p-shelf', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
      assemblies: [{ id: 'a', name: 'Regal', visible: true, boards: [
        p('links', 'Seite links', 0, 0, 0, 18, 720, 300), p('rechts', 'Seite rechts', 582, 0, 0, 18, 720, 300),
        p('boden', 'Boden', 18, 0, 0, 564, 18, 300), p('fach', 'Fachboden', 18, 300, 0, 564, 18, 300),
        p('deckel', 'Arbeitsplatte', 0, 720, 0, 600, 30, 320, { role: 'worktop' })
      ], joints: [{ id: 'j', type: 'screw', boardA: 'deckel', boardB: 'links', position: { x: 9, y: 720, z: 150 }, fasteners: [] }] }]
    })
  })
}

test('raise the worktop by 15 mm with a plane: the preview names it, Change is one undo step', async ({ page }) => {
  await bootWithSample(page)
  await loadShelf(page)
  await page.evaluate(() => window.__uiStore.getState().setShowPanelHub(true))
  await page.getByRole('button', { name: /Modellierwerkzeuge/ }).click()
  await page.getByTestId('modelling-open-plane').click()
  const dialog = page.getByRole('dialog', { name: 'An einer Ebene strecken oder verschieben' })
  await dialog.getByTestId('plane-at').fill('700')
  await dialog.getByTestId('plane-by').fill('15')
  await expect(dialog.getByTestId('plane-row-move')).toHaveCount(1)
  await expect(dialog.getByTestId('plane-row-move')).toContainText('Arbeitsplatte')
  await expect(dialog.getByTestId('plane-row-stretch')).toHaveCount(2)
  await expect(dialog.getByTestId('plane-row-stretch').first()).toContainText('720 → 735 mm')
  await expect(dialog.getByTestId('plane-summary')).toContainText('1 Verbindung folgt ihren Teilen')
  await dialog.getByTestId('plane-apply').click()
  await expect(dialog).toHaveCount(0)
  const after = await page.evaluate(() => Object.fromEntries(window.__projectStore.getState().project.assemblies[0].boards.map((b: { id: string; height: number; position: { y: number } }) => [b.id, [b.height, b.position.y]])))
  expect(after).toEqual({ links: [735, 0], rechts: [735, 0], boden: [18, 0], fach: [18, 300], deckel: [30, 735] })
  expect(await page.evaluate(() => window.__projectStore.getState().project.assemblies[0].joints[0].position.y)).toBe(735)
  // one undo step brings it back
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  await page.keyboard.press('Control+z')
  expect(await page.evaluate(() => window.__projectStore.getState().project.assemblies[0].boards[0].height)).toBe(720)
})

test('split the shelf from its context menu: two pieces with a 4 mm gap, the second right after it', async ({ page }) => {
  await bootWithSample(page)
  await loadShelf(page)
  await selectBoard(page, 'a', 'fach')
  await page.evaluate(() => window.__uiStore.getState().setContextMenu({ x: 400, y: 300, assemblyId: 'a', boardId: 'fach' }))
  await page.getByTestId('context-split').click()
  const dialog = page.getByRole('dialog', { name: 'Teil teilen' })
  await expect(dialog.getByTestId('split-at')).toHaveValue('300')
  await dialog.getByTestId('split-gap').fill('4')
  await expect(dialog.getByTestId('split-preview')).toContainText('Erstes Stück 280 × 300 mm, zweites Stück 280 × 300 mm')
  await dialog.getByTestId('split-apply').click()
  await expect(dialog).toHaveCount(0)
  const boards = await page.evaluate(() => window.__projectStore.getState().project.assemblies[0].boards.map((b: { id: string; width: number; name: string }) => [b.id === 'fach' ? 'fach' : b.name, b.width]))
  expect(boards.slice(3, 5)).toEqual([['fach', 280], ['Fachboden (2)', 280]])
  // across its thickness it is not split, and said why
  await selectBoard(page, 'a', 'boden')
  await page.evaluate(() => window.__modellingStore.getState().open('split'))
  const again = page.getByRole('dialog', { name: 'Teil teilen' })
  await again.getByTestId('split-at').fill('2000')
  await expect(again.getByTestId('split-problem')).toHaveText('Der Schnitt (mit der Fuge) liegt nicht im Teil')
  await page.keyboard.press('Escape')
  await expect(again).toHaveCount(0)
})
