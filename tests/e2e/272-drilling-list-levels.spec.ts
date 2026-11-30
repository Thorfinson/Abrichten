import { test, expect, type Page } from '@playwright/test'
import { bootWithSample } from './helpers'

/**
 * The drilling list has three levels (decision 0332, after the UI review of 2026-11-30): it starts as its parts, one
 * row each with the part's chip, its name, its number of holes and the state of its worst note, folded; a part unfolds
 * to its holes grouped by what is the same — kind, diameter, depth, face, and what they are for, the parts they join as
 * chips — with what is not drilled and the part's diagram beside them; a group unfolds to its coordinates as a small
 * table. The list is a tree for the keyboard. The print keeps every hole as a row.
 *
 * Invented data: a shelf "Musterregal" whose top lies on both sides (four holes of one kind, for two parts), whose
 * bottom stands between them, and whose back has a joint without a fastener (a note, no hole).
 */
const board = (id: string, name: string, [x, y, z]: number[], [w, h, d]: number[]) => ({
  id, name, width: w, height: h, depth: d, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', color: '#d2b48c'
})
const screws = (id: string, a: string, b: string, position: { x: number; y: number; z: number }, some = true) => ({ id, type: 'screw', boardA: a, boardB: b, position,
  fasteners: some ? [{ id: `${id}f`, type: 'wood_screw', diameter: 4, length: 40, quantity: 2, headType: 'countersunk', material: 'steel' }] : [] })
const project = {
  id: 'musterregal', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  assemblies: [{ id: 'regal', name: 'Regal', visible: true, boards: [
    board('sl', 'Musterseite links', [0, 0, 0], [18, 700, 300]), board('sr', 'Musterseite rechts', [582, 0, 0], [18, 700, 300]),
    board('bo', 'Musterboden', [18, 0, 0], [564, 18, 300]), board('de', 'Musterdeckel', [0, 700, 0], [600, 18, 300]),
    board('rw', 'Musterrückwand', [0, 0, -5], [600, 718, 5])
  ], joints: [
    screws('j1', 'bo', 'sl', { x: 18, y: 9, z: 150 }), screws('j2', 'bo', 'sr', { x: 582, y: 9, z: 150 }),
    screws('j3', 'de', 'sl', { x: 9, y: 700, z: 150 }), screws('j4', 'de', 'sr', { x: 591, y: 700, z: 150 }),
    screws('j5', 'rw', 'sl', { x: 9, y: 350, z: 0 }, false)
  ] }]
}

async function start(page: Page): Promise<void> {
  await bootWithSample(page)
  await page.evaluate((p) => window.__projectStore.getState().loadProject(p), project)
}
const stubPrint = (page: Page) => page.evaluate(() => {
  const w = window as any
  w.__printed = []
  const desc = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, 'contentWindow')!
  Object.defineProperty(HTMLIFrameElement.prototype, 'contentWindow', {
    configurable: true,
    get() { const win = desc.get!.call(this); if (win && this.getAttribute('sandbox') !== '') win.print = () => w.__printed.push(win.document.documentElement.outerHTML); return win }
  })
})

test('parts, then like holes, then coordinates: folded as it starts, and the print keeps every hole', async ({ page }) => {
  await start(page)
  await stubPrint(page)
  await page.evaluate(() => window.__uiStore.getState().setShowBoringPanel(true))
  const list = page.getByRole('dialog', { name: 'Bohrliste' })
  const part = (name: string) => list.locator(`[data-testid="drilling-part-block"][data-part-name="${name}"]`)
  const row = (name: string) => part(name).getByTestId('drilling-part')

  // level 1: a row per part — the four drilled parts and the back, which has a note and no hole — all folded
  await expect(list.getByTestId('drilling-part')).toHaveCount(5)
  for (const r of await list.getByTestId('drilling-part').all()) await expect(r).toHaveAttribute('aria-expanded', 'false')
  await expect(list.locator('tbody tr[data-source]')).toHaveCount(0)
  await expect(list.getByTestId('drilling-group')).toHaveCount(0)
  await expect(list.getByTestId('drilling-diagram')).toHaveCount(0)
  // its chip (the part's number), its name, its holes; no note, no marker
  await expect(row('Musterdeckel').getByTestId('part-ref')).toHaveText('Regal 4')
  await expect(row('Musterdeckel')).toContainText('Musterdeckel')
  await expect(row('Musterdeckel').getByTestId('drilling-part-holes')).toHaveText('4 Löcher')
  await expect(row('Musterdeckel').getByTestId('drilling-part-notes')).toHaveCount(0)
  // the state of the worst note: the back's joint has no fastener
  await expect(row('Musterrückwand').getByTestId('drilling-part-holes')).toHaveText('0 Löcher')
  await expect(row('Musterrückwand').getByTestId('drilling-part-notes')).toHaveAttribute('data-state', 'warning')
  await expect(row('Musterrückwand').getByTestId('drilling-part-notes')).toHaveText('1')
  // the totals stay, with the number of parts
  await expect(list.getByTestId('boring-total')).toHaveText('Gesamt: 16 Bohrungen · in 4 Teilen')
  // one line a part: the whole list in view without scrolling
  const heights = await list.getByTestId('drilling-part').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height))
  expect(Math.max(...heights)).toBeLessThanOrEqual(26)

  // level 2: the top unfolds to its holes grouped by what is the same — four holes of one kind, for two parts
  await row('Musterdeckel').click()
  await expect(row('Musterdeckel')).toHaveAttribute('aria-expanded', 'true')
  const groups = part('Musterdeckel').getByTestId('drilling-group')
  await expect(groups).toHaveCount(1)
  await expect(groups).toHaveText(/^4 ×\s*Durchgangsloch Ø 4, Senkung Ø 8, durch \(18\), Fläche oben\s*—\s*Holzschraube · Schraubenverbindung mit\s*Regal 1\s*Regal 2$/)
  await expect(groups).toHaveAccessibleName('4 × Durchgangsloch Ø 4, Senkung Ø 8, durch (18), Fläche oben — Holzschraube · Schraubenverbindung mit Regal 1 Musterseite links, Regal 2 Musterseite rechts')
  // the parts it joins are chips: the number, the whole name as the chip's name
  await expect(groups.getByRole('button', { name: 'Regal 1 Musterseite links' })).toHaveText('Regal 1')
  await expect(groups.getByRole('button', { name: 'Regal 2 Musterseite rechts' })).toHaveText('Regal 2')
  // the chosen part's diagram beside its holes — one, not a strip of them all
  await expect(list.getByTestId('drilling-diagram')).toHaveCount(1)
  await expect(part('Musterdeckel').getByTestId('drilling-diagram').locator('svg g[data-source="joint"]')).toHaveCount(4)
  // the bottom's holes go into two edges: two groups
  await row('Musterboden').click()
  await expect(part('Musterboden').getByTestId('drilling-group')).toHaveText([/^2 ×\s*Vorbohrung Ø 2\.5, 22 tief, Kante E3 links/, /^2 ×\s*Vorbohrung Ø 2\.5, 22 tief, Kante E4 rechts/])
  await expect(list.getByTestId('drilling-diagram')).toHaveCount(2)

  // level 3: a group unfolds to its coordinates as a small table; with several parts, each hole names its own
  await expect(groups).toHaveAttribute('aria-expanded', 'false')
  await groups.click()
  await expect(groups).toHaveAttribute('aria-expanded', 'true')
  const holes = part('Musterdeckel').getByTestId('drilling-holes')
  await expect(holes.getByRole('columnheader')).toHaveText(['Loch', 'X (mm)', 'Y (mm)', 'Mit'])
  const cells = await holes.locator('tbody tr').evaluateAll((trs) => trs.map((tr) => [...tr.querySelectorAll('td')].map((td) => td.textContent?.trim())))
  expect(cells).toEqual([['1', '9', '250', 'Regal 1'], ['2', '9', '50', 'Regal 1'], ['3', '591', '250', 'Regal 2'], ['4', '591', '50', 'Regal 2']])
  // a group for one part needs no such column
  await part('Musterboden').getByTestId('drilling-group').first().click()
  await expect(part('Musterboden').getByTestId('drilling-holes').getByRole('columnheader')).toHaveText(['Loch', 'X (mm)', 'Y (mm)'])

  // what is not drilled stands with its part: a marker in the state's colour, the text in the body colour
  await row('Musterrückwand').click()
  const note = part('Musterrückwand').getByTestId('drilling-note')
  await expect(note).toHaveText(/Schraubenverbindung mit\s*Regal 1\s*· kein Verbindungsmittel eingetragen – keine Bohrungen/)
  await expect(note).toHaveAttribute('data-state', 'warning')
  await expect(note.locator('[data-state-dot="warning"]')).toHaveCount(1)
  // (the warning's two colours of the one palette, utils/stateColors: on the marker only)
  const colour = await note.evaluate((li) => getComputedStyle(li).color)
  expect(['rgb(245, 158, 11)', 'rgb(252, 211, 77)'], 'the note is no amber paragraph').not.toContain(colour)
  expect(await note.locator('[data-state-dot="warning"]').evaluate((dot) => getComputedStyle(dot).backgroundColor)).toBe('rgb(245, 158, 11)')
  // said once above the list, with a filter for the parts with notes
  await expect(list.getByTestId('boring-noted-summary')).toHaveText('1 von 5 Teilen hat Hinweise (nicht oder nicht ganz gebohrt)')
  await list.getByTestId('boring-noted-only').check()
  await expect(list.getByTestId('drilling-part')).toHaveCount(1)
  await list.getByTestId('boring-noted-only').uncheck()
  await expect(list.getByTestId('drilling-part')).toHaveCount(5)

  // the part filter stays: one part, shown unfolded
  await list.getByTestId('boring-part-filter').selectOption({ label: 'Regal 1 Musterseite links' })
  await expect(list.getByTestId('drilling-part')).toHaveCount(1)
  await expect(row('Musterseite links')).toHaveAttribute('aria-expanded', 'true')
  await expect(list.getByTestId('drilling-diagram')).toHaveCount(1)
  await list.getByTestId('boring-part-filter').selectOption('')

  // everything at once, and folded again
  await list.getByTestId('drilling-expand-all').click()
  await expect(list.locator('tbody tr[data-source]')).toHaveCount(16)
  await list.getByTestId('drilling-expand-all').click()
  await expect(list.getByTestId('drilling-group')).toHaveCount(0)

  // the print keeps every hole as a row with its coordinates, whatever the screen has folded
  await list.getByRole('button', { name: 'PDF drucken' }).click()
  await expect.poll(() => page.evaluate(() => (window as any).__printed.length)).toBe(1)
  const html = await page.evaluate(() => (window as any).__printed[0] as string)
  expect((html.match(/<h2 data-drilling-part/g) ?? []).length).toBe(4)
  expect((html.match(/<tr><td class="n">\d+<\/td>/g) ?? []).length).toBe(16)
  expect(html).toContain('<td class="n">591</td><td class="n">250</td><td class="n">4</td><td>durch (18)</td><td>Fläche oben</td><td>Holzschraube · Schraubenverbindung mit Regal 2 Musterseite rechts</td>')
})

test('the list is a tree for the keyboard: arrows move and open, one tab stop', async ({ page }) => {
  await start(page)
  await page.evaluate(() => window.__uiStore.getState().setShowBoringPanel(true))
  const list = page.getByRole('dialog', { name: 'Bohrliste' })
  const tree = list.getByRole('tree', { name: 'Bohrliste' })
  const items = tree.getByRole('treeitem')
  await expect(items).toHaveCount(5)
  // one tab stop: the first part
  await expect(tree.locator('[role="treeitem"][tabindex="0"]')).toHaveCount(1)
  await items.nth(0).focus()
  // ↓ moves and opens nothing
  await page.keyboard.press('ArrowDown')
  await expect(items.nth(1)).toBeFocused()
  await expect(items.nth(1)).toHaveAttribute('aria-expanded', 'false')
  await page.keyboard.press('End')
  await expect(items.nth(4)).toBeFocused()
  await page.keyboard.press('Home')
  await expect(items.nth(0)).toBeFocused()
  // → opens the part, → again goes into it; its groups are level 2
  await page.keyboard.press('ArrowRight')
  await expect(items.nth(0)).toHaveAttribute('aria-expanded', 'true')
  await expect(items).toHaveCount(7)
  await page.keyboard.press('ArrowRight')
  await expect(items.nth(1)).toBeFocused()
  await expect(items.nth(1)).toHaveAttribute('aria-level', '2')
  // → on a group opens its coordinates, ← closes them, ← again goes back to the part
  await page.keyboard.press('ArrowRight')
  await expect(items.nth(1)).toHaveAttribute('aria-expanded', 'true')
  await expect(list.getByTestId('drilling-holes')).toHaveCount(1)
  await page.keyboard.press('ArrowLeft')
  await expect(list.getByTestId('drilling-holes')).toHaveCount(0)
  await page.keyboard.press('ArrowLeft')
  await expect(items.nth(0)).toBeFocused()
  // Enter is a click: it folds the part again
  await page.keyboard.press('Enter')
  await expect(items.nth(0)).toHaveAttribute('aria-expanded', 'false')
  await expect(items).toHaveCount(5)
  await expect(items.nth(0)).toBeFocused()
  // still one tab stop, on the part the keyboard is on
  await page.keyboard.press('ArrowDown')
  await expect(tree.locator('[role="treeitem"][tabindex="0"]')).toHaveCount(1)
  await expect(items.nth(1)).toHaveAttribute('tabindex', '0')
})

test('docked: the part chosen in the model is unfolded and in view, and the tree\'s arrows do not nudge it', async ({ page }) => {
  await start(page)
  await page.getByTestId('workspace-manufacturing').click()
  await page.getByTestId('manufacturing-out-drilling').click()
  const pane = page.getByRole('region', { name: 'Bohrliste' })
  const row = (id: string) => pane.locator(`[data-testid="drilling-part"][data-part-id="${id}"]`)
  await expect(pane.getByTestId('drilling-part')).toHaveCount(5)
  await expect(row('de')).toHaveAttribute('aria-expanded', 'false')
  // chosen in the model: marked, unfolded to its holes, its diagram beside them
  await page.evaluate(() => window.__uiStore.getState().selectBoard('regal', 'de'))
  await expect(row('de')).toHaveAttribute('aria-current', 'true')
  await expect(row('de')).toHaveAttribute('aria-expanded', 'true')
  await expect(row('de')).toBeInViewport()
  await expect(pane.getByTestId('drilling-diagram')).toHaveCount(1)
  // a click on another part's row chooses that part and unfolds it
  await row('bo').click()
  expect(await page.evaluate(() => window.__uiStore.getState().selectedBoardIds)).toEqual(['bo'])
  await expect(row('bo')).toHaveAttribute('aria-expanded', 'true')
  await expect(pane.locator('[aria-current="true"]')).toHaveCount(1)
  // the keys are the tree's: ↓ goes to the part's first group and does not move the part in the model
  const position = () => page.evaluate(() => JSON.stringify(window.__projectStore.getState().project.assemblies[0].boards.find((b: { id: string }) => b.id === 'bo').position))
  const at = await position()
  await expect(row('bo')).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(pane.getByRole('treeitem', { level: 2 }).filter({ hasText: 'Kante E3 links' })).toBeFocused()
  expect(await position()).toBe(at)
  expect(await page.evaluate(() => window.__uiStore.getState().selectedBoardIds)).toEqual(['bo'])
  // one tab stop among the parts' rows, kept by the docked frame
  await expect(pane.locator('[data-testid="drilling-part"][tabindex="0"]')).toHaveCount(1)
})
