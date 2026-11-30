import { test, expect, type Page } from '@playwright/test'
import { bootWithSample } from './helpers'

/**
 * A row and its part are linked in a docked output (decision 0328): in the cut list (a row), the drilling list (a
 * part's row, decision 0332), the sheet layout (a piece) and the shop drawings (a part's sheet) a click selects the part
 * in the model and frames it, as a click on a finding does, and a part selected in the model marks its row and scrolls
 * it into view. The rows only name their part (`data-part-id`); the docked frame does the rest. In the design
 * workspace's dialogs nothing changes. An invented shelf, "Musterregal", with forty shelves so its lists scroll.
 */
async function loadMusterregal(page: Page): Promise<void> {
  await page.evaluate(() => {
    const b = (id: string, name: string, x: number, y: number, width: number, height: number, depth: number) =>
      ({ id, name, width, height, depth, position: { x, y, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', color: '#d2b48c' })
    const screws = (id: string, boardA: string, boardB: string, x: number, y: number) =>
      ({ id, type: 'screw', boardA, boardB, position: { x, y, z: 150 }, fasteners: [{ id: `f-${id}`, type: 'wood_screw', diameter: 4, length: 40, quantity: 2, headType: 'countersunk', material: 'steel' }] })
    const shelves = Array.from({ length: 40 }, (_, i) => b(`boden-${i + 1}`, `Musterboden ${i + 1}`, 19, i * 60, 562, 19, 300))
    window.__projectStore.getState().loadProject({
      id: 'p-musterregal', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
      assemblies: [{ id: 'regal', name: 'Regal', visible: true, boards: [
        b('links', 'Musterseite links', 0, 0, 19, 2400, 300), b('rechts', 'Musterseite rechts', 581, 0, 19, 2400, 300),
        // a thicker top: a second group of sheets in the layout
        b('deckel', 'Musterdeckel', 0, 2400, 600, 30, 300), ...shelves],
      joints: [screws('j1', 'boden-1', 'links', 19, 9), screws('j2', 'boden-1', 'rechts', 581, 9), screws('j3', 'boden-2', 'links', 19, 69)] }]
    })
  })
}
const selected = (page: Page) => page.evaluate(() => window.__uiStore.getState().selectedBoardIds as string[])
const frames = (page: Page) => page.evaluate(() => window.__uiStore.getState().frameRequest as { ids: string[]; n: number })
/** What a click on a part in the model does to the selection */
const selectInModel = (page: Page, id: string) => page.evaluate((id) => window.__uiStore.getState().selectBoard('regal', id), id)
async function dock(page: Page, output: string, title: string) {
  await bootWithSample(page)
  await loadMusterregal(page)
  await page.getByTestId('workspace-manufacturing').click()
  await page.getByTestId(`manufacturing-out-${output}`).click()
  const pane = page.getByRole('region', { name: title })
  await expect(pane).toBeVisible()
  return pane
}

test('cut list: a click on a row selects and frames its part; a part selected in the model marks its row and scrolls to it', async ({ page }) => {
  const pane = await dock(page, 'cutList', 'Zuschnittliste')
  const row = (id: string) => pane.locator(`tr[data-part-id="${id}"]`)
  await expect(pane.locator('tr[data-part-id]')).toHaveCount(43)
  await expect(pane.locator('[aria-current="true"]')).toHaveCount(0)

  // a row → its part
  const before = (await frames(page)).n
  await row('boden-2').getByText('Musterboden 2', { exact: true }).click()
  expect(await selected(page)).toEqual(['boden-2'])
  const framed = await frames(page)
  expect(framed.n).toBe(before + 1)
  expect(framed.ids).toEqual(['boden-2'])
  await expect(row('boden-2')).toHaveAttribute('aria-current', 'true')
  await expect(pane.locator('[aria-current="true"]')).toHaveCount(1)

  // a part → its row: far down the list, brought into view
  await expect(row('boden-40')).not.toBeInViewport()
  await selectInModel(page, 'boden-40')
  await expect(row('boden-40')).toHaveAttribute('aria-current', 'true')
  await expect(row('boden-40')).toBeInViewport()
  await expect(row('boden-2')).not.toHaveAttribute('aria-current', 'true')
  // and back up, clear of the table's sticky head
  await selectInModel(page, 'links')
  await expect(row('links')).toBeInViewport()
  const head = (await pane.locator('thead').first().boundingBox())!
  expect((await row('links').boundingBox())!.y).toBeGreaterThanOrEqual(head.y + head.height - 1)

  // the mark follows the rows when the list is sorted anew
  await pane.locator('thead th', { hasText: /^Name/ }).first().click()
  await expect(row('links')).toHaveAttribute('aria-current', 'true')
  await expect(pane.locator('[aria-current="true"]')).toHaveCount(1)

  // nothing selected: nothing marked
  await page.keyboard.press('Escape')
  await expect(pane.locator('[aria-current="true"]')).toHaveCount(0)
})

test('cut list: the rows take the keyboard — one tab stop, arrows move, Enter chooses — and the model is not nudged', async ({ page }) => {
  const pane = await dock(page, 'cutList', 'Zuschnittliste')
  const rows = pane.locator('tr[data-part-id]')
  await expect(pane.locator('tr[data-part-id][tabindex="0"]')).toHaveCount(1)
  await rows.nth(0).click()
  const first = (await selected(page))[0]
  const position = () => page.evaluate((id) => {
    const b = window.__projectStore.getState().project.assemblies[0].boards.find((x: { id: string }) => x.id === id)
    return JSON.stringify(b.position)
  }, first)
  const at = await position()
  await expect(rows.nth(0)).toBeFocused()
  // ↓ moves to the next row and does not choose it; the selected part does not move, and nothing says "read only"
  await page.keyboard.press('ArrowDown')
  await expect(rows.nth(1)).toBeFocused()
  expect(await selected(page)).toEqual([first])
  expect(await position()).toBe(at)
  expect(await page.evaluate(() => window.__uiStore.getState().exportStatus)).toBeNull()
  // Enter chooses the focused row
  await page.keyboard.press('Enter')
  const second = await rows.nth(1).getAttribute('data-part-id')
  expect(await selected(page)).toEqual([second])
  await page.keyboard.press('End')
  await expect(rows.last()).toBeFocused()
  await page.keyboard.press('Home')
  await expect(rows.nth(0)).toBeFocused()
  // still one tab stop
  await expect(pane.locator('tr[data-part-id][tabindex="0"]')).toHaveCount(1)
})

test('in the design workspace the cut list is the dialog it was: a click on a row selects nothing', async ({ page }) => {
  await bootWithSample(page)
  await loadMusterregal(page)
  await page.evaluate(() => window.__uiStore.getState().setShowCuttingList(true))
  const dialog = page.getByRole('dialog', { name: 'Zuschnittliste' })
  await dialog.locator('tr[data-part-id="boden-2"]').getByText('Musterboden 2', { exact: true }).click()
  expect(await selected(page)).toEqual([])
  await expect(dialog.locator('[aria-current="true"]')).toHaveCount(0)
  await expect(dialog.locator('[data-part-id][tabindex]')).toHaveCount(0)
  await page.evaluate(() => window.__uiStore.getState().selectBoard('regal', 'boden-40'))
  await expect(dialog.locator('[aria-current="true"]')).toHaveCount(0)
})

test('drilling list: a part\'s row is its part, and the part chosen in the model is unfolded', async ({ page }) => {
  const pane = await dock(page, 'drilling', 'Bohrliste')
  // the list is its parts, a row each, with the holes folded under it (decision 0332; it was a group of hole rows)
  const row = (id: string) => pane.locator(`[data-testid="drilling-part"][data-part-id="${id}"]`)
  await expect(row('boden-1')).toBeVisible()
  await expect(row('boden-2')).toHaveAttribute('aria-expanded', 'false')
  // a click on a part's row chooses the part, and unfolds it to its holes
  await row('boden-2').click()
  expect(await selected(page)).toEqual(['boden-2'])
  await expect(row('boden-2')).toHaveAttribute('aria-current', 'true')
  await expect(row('boden-2')).toHaveAttribute('aria-expanded', 'true')
  // the part chosen in the model marks its row, unfolds it and brings it into view
  await selectInModel(page, 'links')
  await expect(row('links')).toHaveAttribute('aria-current', 'true')
  await expect(row('links')).toHaveAttribute('aria-expanded', 'true')
  await expect(row('links')).toBeInViewport()
  await expect(pane.locator('[aria-current="true"]')).toHaveCount(1)
})

test('sheet layout: a piece is its part, and the layout turns to the sheet of the part chosen in the model', async ({ page }) => {
  const pane = await dock(page, 'nesting', 'Plattenbelegung')
  const pieces = pane.getByTestId('nesting-pieces')
  await expect(pieces).toBeVisible()
  // the shown sheet's pieces lie over its picture, piece for piece
  const picture = (await pane.getByTestId('nesting-preview').locator('svg').boundingBox())!
  const over = (await pieces.boundingBox())!
  expect(Math.round(over.width)).toBe(Math.round(picture.width))
  expect(Math.round(over.height)).toBe(Math.round(picture.height))
  const some = await pieces.locator('rect[data-part-id]').first().getAttribute('data-part-id')
  await pieces.locator(`rect[data-part-id="${some}"]`).click()
  expect(await selected(page)).toEqual([some])
  await expect(pieces.locator(`rect[data-part-id="${some}"]`)).toHaveAttribute('aria-current', 'true')

  // the thicker top lies on a sheet of another group: chosen in the model, its sheet is shown and its piece marked
  await expect(pieces.locator('rect[data-part-id="deckel"]')).toHaveCount(0)
  await selectInModel(page, 'deckel')
  await expect(pieces.locator('rect[data-part-id="deckel"]')).toHaveAttribute('aria-current', 'true')
  await expect(pieces.locator('[aria-current="true"]')).toHaveCount(1)
})

test('sheet layout in a dialog: the picture alone, no pieces to click', async ({ page }) => {
  await bootWithSample(page)
  await loadMusterregal(page)
  await page.evaluate(() => window.__uiStore.getState().setShowNestingPanel(true))
  const dialog = page.getByRole('dialog', { name: 'Plattenbelegung' })
  await expect(dialog.getByTestId('nesting-preview').locator('svg')).toBeVisible()
  await expect(dialog.getByTestId('nesting-pieces')).toHaveCount(0)
})

test('shop drawings: the part chosen in the model is the sheet shown, and the picker chooses the part', async ({ page }) => {
  const pane = await dock(page, 'drawings', 'Werkstattzeichnungen')
  const picker = pane.getByTestId('shop-drawings-part')
  // the panel starts with the first part's sheet (decision 0333; it was every part), and chooses nothing in the model
  await expect(picker).toHaveValue('links')
  expect(await selected(page)).toEqual([])
  await selectInModel(page, 'boden-3')
  await expect(picker).toHaveValue('boden-3')
  // the one drawing: the sheet of that part
  await expect(pane.getByTestId('shop-edit-cutouts')).toBeVisible()
  const before = (await frames(page)).n
  await picker.selectOption('deckel')
  expect(await selected(page)).toEqual(['deckel'])
  expect((await frames(page)).n).toBe(before + 1)
  // all parts again: nothing is chosen
  await picker.selectOption('')
  expect(await selected(page)).toEqual([])
  await expect(picker).toHaveValue('')
})
