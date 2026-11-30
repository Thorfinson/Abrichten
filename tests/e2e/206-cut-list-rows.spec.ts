import { test, expect } from '@playwright/test'
import { fakeDesignMain, PROJECT_PATH } from './design-fixture'

/**
 * The cut list's rows at 1600 × 1000 (decisions 0266, 0331): what the design module says of a row is its state's dot
 * and a number, the open entries are said once above the table, empty columns are left out, the table lies within the
 * dialog, and a row is one line. Invented data: a shelf unit "Musterregal" of 60 parts, one entry that names them all
 * and a requirement on one shelf that the model does not meet.
 */
const board = (id: string, name: string, y: number, thickness = 18) => ({
  id, name, width: 564, height: thickness, depth: 280, position: { x: 18, y, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex', color: '#d2b48c', role: 'carcass'
})
const parts = [
  { ...board('sl', 'Seite links', 0), width: 18, height: 2000, depth: 300, position: { x: 0, y: 0, z: 0 } },
  { ...board('sr', 'Seite rechts', 0), width: 18, height: 2000, depth: 300, position: { x: 582, y: 0, z: 0 } },
  ...Array.from({ length: 58 }, (_, i) => board(`fb${i + 1}`, `Fachboden ${i + 1}`, 30 + i * 33, i === 0 ? 16 : 18))
]
const project = {
  id: 'musterregal', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  assemblies: [{ id: 'regal', name: 'Regal', visible: true, joints: [], boards: parts }]
}
const entries = {
  format: 'abrichten-entwurf', version: 1, project: { id: 'musterregal' }, lastEntryNo: 2,
  entries: [
    { id: 'E1', kind: 'decision', statement: 'Alle Teile aus Multiplex', status: 'proposed', links: parts.map((p) => ({ kind: 'part', id: p.id })) },
    { id: 'E2', kind: 'requirement', statement: 'Unterster Boden mindestens 18 mm', status: 'decided', check: { kind: 'dimension', field: 'thickness', min: 18 },
      links: [{ kind: 'part', id: 'fb1' }], history: [{ status: 'decided', agent: 'person' }] }
  ]
}

test.use({ viewport: { width: 1600, height: 1000 } })

test('a dot and a number a row, the entries once above, the table within the dialog and one line a row', async ({ page }) => {
  await fakeDesignMain(page, JSON.stringify(entries, null, 2))
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  await page.waitForFunction(() => (window as any).__projectStore && (window as any).__designStore)
  await page.evaluate((p) => window.__projectStore.getState().loadProject(p), project)
  await page.evaluate((path) => window.__uiStore.setState({ projectFile: { path, target: path, hash: 'h' } }), PROJECT_PATH)
  await page.waitForFunction(() => (window as any).__designFake.reads > 0)
  await page.evaluate(() => window.__uiStore.getState().setShowCuttingList(true))
  const list = page.getByRole('dialog', { name: /Zuschnittliste|Cutting List/ })
  await expect(list.getByTestId('cut-label')).toHaveCount(60)

  // E1 names every part: said once above the table — how many parts, and the entry with its title one click away
  // (decision 0331; it was a chip "1 offen" above the table and "wie oben" in each row)
  await expect(list.getByTestId('cut-design-summary')).toHaveText('60 von 60 Teilen haben offene Entwurfseinträge')
  await list.getByTestId('cut-design-which').click()
  await expect(list.getByTestId('cut-design-entries').locator('li').first()).toHaveText(/E1 Alle Teile aus Multiplex – ungeprüft\s*60 Teile/)
  await list.getByTestId('cut-design-which').click()
  const lowest = list.locator('tr', { has: page.getByTestId('cut-label').filter({ hasText: /^Regal 3$/ }) })
  await expect(lowest).toContainText('Fachboden 1')
  // the lowest shelf: two open entries, the requirement not met in the model first in its tooltip, in the critical state
  const mark = lowest.getByTestId('cut-design-count')
  await expect(mark).toHaveAttribute('data-state', 'critical')
  await expect(mark).toHaveAttribute('data-count', '2')
  await expect(mark).toHaveText('2')
  await expect(mark).toHaveAttribute('title', /E2 Unterster Boden mindestens 18 mm – nicht erfüllt \(16 mm\)/)
  // every other row has the one entry: a dot and its number, no word
  const side = list.locator('tr', { hasText: 'Seite links' }).getByTestId('cut-design-count')
  await expect(side).toHaveText('1')
  await expect(side).toHaveAttribute('data-state', 'unknown')
  await expect(list.getByTestId('cut-design-count')).toHaveCount(60)
  // no edge banding, no cutouts, no machining in any row: no column of dashes
  await expect(list.getByRole('columnheader', { name: /^Kantenband/ })).toHaveCount(0)
  await expect(list.getByRole('columnheader', { name: /^Ausschnitte|^Bearbeitung/ })).toHaveCount(0)
  // the grain is neutral text, not the accent amber
  await expect(list.getByTestId('cut-grain').first().locator('span').first()).not.toHaveClass(/text-accent|text-danger/)

  // the table within the dialog, and one line a row: many rows in view
  const box = await page.evaluate(() => {
    const dialog = document.querySelector('[role="dialog"][aria-labelledby="cutting-list-title"]')!
    const table = dialog.querySelector('table')!
    const scroller = table.parentElement!
    const rows = [...table.querySelectorAll('tbody tr')]
    const view = scroller.getBoundingClientRect()
    const inView = rows.filter((r) => { const b = r.getBoundingClientRect(); return b.top >= view.top && b.bottom <= view.bottom }).length
    const heights = rows.map((r) => r.getBoundingClientRect().height)
    return { dialogRight: dialog.getBoundingClientRect().right, tableRight: table.getBoundingClientRect().right, scrollX: scroller.scrollWidth - scroller.clientWidth, inView, tallest: Math.max(...heights) }
  })
  expect(box.tableRight, 'the table ends inside the dialog').toBeLessThanOrEqual(box.dialogRight)
  expect(box.scrollX, 'no sideways scrolling').toBeLessThanOrEqual(1)
  expect(box.tallest, 'one line a row').toBeLessThanOrEqual(32)
  expect(box.inView, 'many rows in view (it was 8)').toBeGreaterThanOrEqual(20)
})
