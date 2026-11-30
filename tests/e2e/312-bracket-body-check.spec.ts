import { test, expect } from '@playwright/test'
import { bootWithSample } from './helpers'
import { checkRow, openFinding, unfoldCheck } from './findings-helpers'
import { FRAME, bodies, loadFrame, seatOf } from './bracket-seat-fixture'

/**
 * The body of a bracket is checked (decision 0377): the list of findings has it as a check of its own — an angle that
 * passes through a part, one wider than the face it sits on —, the finding leads to its joint, where the side is
 * stated, and goes when the side is changed; the workshop's column lists it with the drilling list; the body is marked
 * in the 3D view in the colour of its state. Invented frame "Mustergestell" (bracket-seat-fixture.ts).
 */

test('an angle stated into a part is a finding under its check; it leads to its joint and goes when the side is changed', async ({ page }) => {
  await bootWithSample(page)
  // the angle stated under the rail, where the block stands
  await loadFrame(page, { seat: '-y' })
  await expect.poll(async () => (await bodies(page)).map((b) => b.state)).toEqual(['warning', 'warning'])

  await page.evaluate(() => window.__uiStore.getState().setShowFindingsPanel(true))
  const panel = page.getByTestId('findings-panel')
  await expect(panel).toBeVisible()
  await unfoldCheck(panel, 'fastenerBody')
  await expect(checkRow(panel, 'fastenerBody')).toContainText('Winkel und Platten')
  const row = panel.locator('[data-testid="finding"][data-kind="fastenerBody"]')
  await expect(row).toHaveCount(1)
  await expect(row).toHaveAttribute('data-severity', 'warning')
  await expect(row).toHaveAttribute('data-finding-key', 'fastenerBody:j:w:through:klotz')

  // a click shows its part and the whole sentence: the joint, where the angle sits, the part it passes through, and
  // the corner that would be free
  await openFinding(row)
  await expect(row.getByTestId('finding-text')).toContainText('Winkel unter Gestell 2 Riegel – geht durch Gestell 3 Klotz – frei wäre: über Gestell 2 Riegel')
  expect(await page.evaluate(() => window.__uiStore.getState().selectedBoardIds)).toEqual(['riegel'])

  // "Open" goes to the view of its check: the joint, where the side is stated
  await row.getByTestId('finding-open').click()
  const dialog = page.getByRole('dialog', { name: /Verbindung bearbeiten|Edit Joint/ })
  await expect(dialog).toBeVisible()
  const seat = dialog.getByTestId('joint-seats').getByRole('combobox')
  await expect(seat).toHaveValue('-y')
  await seat.selectOption('+y')
  await dialog.getByRole('button', { name: /^Speichern$/ }).click()
  await expect(dialog).toBeHidden()
  expect(await seatOf(page)).toBe('+y')

  // the finding is gone with its check's row, and the body is steel again, above the rail
  await expect(checkRow(panel, 'fastenerBody')).toHaveCount(0, { timeout: 15_000 })
  await expect.poll(() => bodies(page)).toEqual([
    { x: 61, y: 460, state: 'none', side: '+y', color: '#9ca3af' },
    { x: 80, y: 441, state: 'none', side: '+y', color: '#9ca3af' }
  ])
})

test('an angle wider than its face is said with the sizes, and the workshop lists it with the drilling list', async ({ page }) => {
  test.setTimeout(120_000)
  await bootWithSample(page)
  // 80 mm wide on faces 60 mm wide, no block: free, but it does not fit
  await loadFrame(page, { width: 80 }, FRAME.slice(0, 2))
  await expect.poll(async () => (await bodies(page)).map((b) => [b.state, b.color])).toEqual([['warning', '#f59e0b'], ['warning', '#f59e0b']])

  await page.evaluate(() => window.__uiStore.getState().setShowFindingsPanel(true))
  const panel = page.getByTestId('findings-panel')
  await unfoldCheck(panel, 'fastenerBody')
  const row = panel.locator('[data-testid="finding"][data-kind="fastenerBody"]')
  await expect(row).toHaveCount(1)
  await expect(row).toHaveAttribute('data-finding-key', 'fastenerBody:j:w:wider:pfosten')
  await openFinding(row)
  await expect(row.getByTestId('finding-text')).toContainText('80 mm breit auf einer 60 mm breiten Fläche von Gestell 1 Pfosten: 20 mm zu breit')
  await page.evaluate(() => window.__uiStore.getState().setShowFindingsPanel(false))

  // the manufacturing workspace: under the drilling list, whose screws it places
  await page.getByTestId('workspace-manufacturing').click()
  const column = page.getByTestId('manufacturing-column')
  await expect(column).toBeVisible()
  const group = column.locator('[data-testid="manufacturing-finding-group"][data-group="out:drilling"]')
  await expect(group).toBeVisible({ timeout: 60_000 })
  if ((await group.getAttribute('aria-expanded')) !== 'true') await group.click()
  await expect(column.locator('[data-testid="manufacturing-finding"][data-kind="fastenerBody"]')).toHaveCount(1)

  // a narrower angle fits (the design is changed in the design workspace): nothing left to say, in the list or on
  // the model
  await page.getByTestId('workspace-design').click()
  await page.evaluate(() => {
    const store = window.__projectStore.getState()
    const joint = store.project.assemblies[0].joints[0]
    store.updateJoint('a', 'j', { fasteners: joint.fasteners.map((f) => (f.id === 'w' ? { ...f, diameter: 40 } : f)) })
  })
  await expect.poll(async () => (await bodies(page)).map((b) => b.state)).toEqual(['none', 'none'])
  await page.evaluate(() => window.__uiStore.getState().setShowFindingsPanel(true))
  await expect(panel).toBeVisible()
  await expect(panel.getByTestId('findings-check').first()).toBeVisible({ timeout: 30_000 })
  await expect(checkRow(panel, 'fastenerBody')).toHaveCount(0, { timeout: 15_000 })
})
