import { test, expect, type Page } from '@playwright/test'
import { bootWithSample, selectBoard, showAllCardFields } from './helpers'

/**
 * Where the front faces (decision 0131): a run along the left wall states that its assembly's front faces +x; the
 * properties card names the choice, and the cut list then calls the banded edge at the room front "vorn", not
 * "rechts". Invented shelf unit "Regal" along the left wall.
 */

async function loadRun(page: Page): Promise<void> {
  await page.evaluate(() => {
    const p = (id: string, name: string, x: number, y: number, z: number, width: number, height: number, depth: number) =>
      ({ id, name, width, height, depth, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', color: '#d2b48c', edgeBanding: { e4: true } })
    window.__projectStore.getState().loadProject({
      id: 'p-run', name: 'Musterzeile', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
      assemblies: [{ id: 'a', name: 'Regal', visible: true, joints: [], boards: [p('boden', 'Boden', 0, 0, 18, 560, 18, 600)] }]
    })
  })
}

const edgesCell = (page: Page) => page.getByRole('dialog', { name: /Zuschnittliste|Cutting List/ }).locator('tbody tr').filter({ hasText: 'Boden' }).first()

test('the assembly says its front faces +x: the banded front edge is "vorn" in the cut list', async ({ page }) => {
  // the card's transform section open, where the front is chosen
  await page.addInitScript(() => { try { localStorage.setItem('abrichten-card-sections', JSON.stringify({ transform: true })) } catch {} })
  await bootWithSample(page)
  await loadRun(page)

  await page.evaluate(() => window.__uiStore.getState().setShowCuttingList(true))
  await expect(edgesCell(page)).toContainText('E4 rechts')
  await page.keyboard.press('Escape')

  await selectBoard(page, 'a', 'boden')
  // neither front is set: the fields wait under "+ N more" (decision 0251)
  await showAllCardFields(page)
  const front = page.getByTestId('part-front')
  await expect(front.getByRole('combobox', { name: 'Vorderseite des Teils zeigt' })).toHaveValue('')
  await front.getByRole('combobox', { name: /Vorderseite der Baugruppe „Regal“ zeigt/ }).selectOption('+x')
  expect(await page.evaluate(() => window.__projectStore.getState().project.assemblies[0].front)).toBe('+x')
  // the part itself states none: it takes the assembly's
  await expect(front.getByRole('combobox', { name: 'Vorderseite des Teils zeigt' }).locator('option').first()).toHaveText(/wie die Baugruppe \(nach rechts/)

  await page.evaluate(() => window.__uiStore.getState().setShowCuttingList(true))
  await expect(edgesCell(page)).toContainText('E4 vorn')
})
