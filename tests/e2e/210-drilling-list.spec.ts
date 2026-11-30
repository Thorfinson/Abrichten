import { test, expect, type Page } from '@playwright/test'
import { unfoldDrillingList } from './helpers'

/**
 * The drilling list (decisions 0270, 0332): one name, "Bohrliste"; the 32 mm row settings one quiet line while no
 * shelf pins are planned; the holes by part, a row each, with a part filter; the hole's own number named "Loch"; the
 * CSV export says CSV, and the list prints. Invented data: a shelf "Musterregal" whose bottom is screwed to both
 * sides, no shelf pins.
 */
const board = (id: string, name: string, [x, y, z]: number[], [w, h, d]: number[]) => ({
  id, name, width: w, height: h, depth: d, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', color: '#d2b48c'
})
const screw = (id: string, a: string, b: string, x: number) => ({ id, type: 'screw', boardA: a, boardB: b, position: { x, y: 9, z: 150 },
  fasteners: [{ id: `${id}f`, type: 'wood_screw', diameter: 4, length: 40, quantity: 2, headType: 'countersunk', material: 'steel' }] })
const project = {
  id: 'musterregal', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  assemblies: [{ id: 'regal', name: 'Regal', visible: true, boards: [
    board('sl', 'Seite links', [0, 0, 0], [18, 700, 300]), board('sr', 'Seite rechts', [582, 0, 0], [18, 700, 300]), board('bo', 'Boden', [18, 0, 0], [564, 18, 300])
  ], joints: [screw('j1', 'bo', 'sl', 9), screw('j2', 'bo', 'sr', 591)] }]
}

async function start(page: Page): Promise<void> {
  await page.addInitScript(() => { try { localStorage.setItem('abrichten-welcomed', '1') } catch { /* */ } })
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  await page.waitForFunction(() => (window as any).__projectStore)
  await page.evaluate((p) => window.__projectStore.getState().loadProject(p), project)
  await page.evaluate(() => {
    const w = window as any
    w.__printed = []
    const desc = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, 'contentWindow')!
    Object.defineProperty(HTMLIFrameElement.prototype, 'contentWindow', {
      configurable: true,
      get() { const win = desc.get!.call(this); if (win && this.getAttribute('sandbox') !== '') win.print = () => w.__printed.push(win.document.documentElement.outerHTML); return win }
    })
  })
}

test('one name, the unused row settings one quiet line, the holes by part with a filter, CSV and print', async ({ page }) => {
  await start(page)
  await page.evaluate(() => window.__uiStore.getState().setShowBoringPanel(true))
  const list = page.getByRole('dialog', { name: 'Bohrliste' })
  await expect(list).toBeVisible()
  await expect(list.getByRole('heading', { name: 'Bohrliste' })).toBeVisible()

  // no shelf pins: the row settings are one quiet line (decision 0332; it was their summary with a note under it),
  // the reason a tooltip away, opened when wanted
  const rows = list.getByTestId('boring-row-settings')
  await expect(rows).not.toHaveAttribute('data-open', /.*/)
  await expect(rows).toHaveAttribute('data-quiet', 'true')
  await expect(rows).toHaveText(/^32-mm-Lochreihen:\s*keine geplant\s*· ändern$/)
  await expect(list.getByTestId('boring-row-summary')).toHaveAttribute('title', /keine Bodenträger/)
  await expect(list.getByTestId('boring-empty')).toHaveCount(0)
  await expect(list.getByRole('combobox', { name: /Lochreihen für Bodenträger/ })).toHaveCount(0)
  await rows.getByRole('button').click()
  await expect(list.getByRole('combobox', { name: /Lochreihen für Bodenträger/ })).toBeVisible()
  // opened, the reason stands with the fields
  await expect(list.getByTestId('boring-empty')).toContainText('keine Bodenträger')

  // by part: a row each with its number of holes (decision 0332: its holes are under it, folded as the list starts)
  const groups = list.getByTestId('drilling-part-block')
  await expect(groups).toHaveCount(3)
  await expect(list.locator('[data-testid="drilling-part-block"][data-part-name="Boden"] [data-part-head]')).toContainText(/Boden.*\d+ Löcher/)
  // the hole's own number is the column "Loch" of a group's table; the part's "Nr." is its chip, no column of its own
  await unfoldDrillingList(list)
  await expect(list.getByRole('columnheader', { name: 'Loch', exact: true }).first()).toBeVisible()
  await expect(list.getByRole('columnheader', { name: 'Nr.', exact: true })).toHaveCount(0)
  // one part chosen: its diagram and its holes only
  await list.getByTestId('boring-part-filter').selectOption({ label: 'Regal 1 Seite links' })
  await expect(groups).toHaveCount(1)
  await expect(list.getByTestId('drilling-diagram')).toHaveCount(1)
  await list.getByTestId('boring-part-filter').selectOption('')
  await expect(groups).toHaveCount(3)

  // the export says CSV; the list prints, grouped as on the screen
  await expect(list.getByRole('button', { name: 'Als CSV exportieren' })).toBeVisible()
  await list.getByRole('button', { name: 'PDF drucken' }).click()
  await expect.poll(() => page.evaluate(() => (window as any).__printed.length)).toBe(1)
  const html = await page.evaluate(() => (window as any).__printed[0] as string)
  expect((html.match(/<h2 data-drilling-part/g) ?? []).length).toBe(3)
  expect(html).toContain('Entwurf – nicht freigegeben')
})
