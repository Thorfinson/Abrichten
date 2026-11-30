import { test, expect, type Page } from '@playwright/test'
import { bootWithSample, selectBoard, unfoldDrillingList } from './helpers'

/**
 * A direction per fastener (decision 0130): a bracket's own screws are entered in the joint dialog as "into each part";
 * the drilling list then drills them into each part from the bracket's side instead of calling them too short.
 * Invented shelf unit "Regal".
 */

const part = (id: string, name: string, x: number, y: number, z: number, width: number, height: number, depth: number) =>
  ({ id, name, width, height, depth, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', color: '#d2b48c' })

async function loadRegal(page: Page): Promise<void> {
  await page.evaluate((parts) => {
    const store = window.__projectStore.getState()
    store.loadProject({
      id: 'p-regal', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
      assemblies: [{ id: 'a', name: 'Regal', visible: true, boards: parts, joints: [{ id: 'j', type: 'butt', boardA: 'boden', boardB: 'seite', position: { x: 0, y: 0, z: 0 },
        fasteners: [
          { id: 'w', type: 'angle_bracket', diameter: 40, length: 40, quantity: 2, headType: 'countersunk', material: 'steel' },
          { id: 's', type: 'wood_screw', diameter: 4, length: 16, quantity: 8, headType: 'countersunk', material: 'steel' }
        ] }] }]
    })
  }, [part('seite', 'Seite', 0, 0, 0, 18, 720, 300), part('boden', 'Boden', 18, 0, 0, 564, 18, 300)])
}

const drillingRows = (page: Page) => page.getByRole('dialog', { name: /Bohrliste|Drilling list/ }).locator('tbody tr[data-source="joint"]')

test('the bracket screws are drilled into each part once the fastener says so', async ({ page }) => {
  await bootWithSample(page)
  await loadRegal(page)

  // as entered: through-screws, too short, with the hint how to enter them
  await page.evaluate(() => window.__uiStore.getState().setShowBoringPanel(true))
  const boring = page.getByRole('dialog', { name: /Bohrliste|Drilling list/ })
  // what is not drilled stands with its part, which starts folded (decision 0332)
  await unfoldDrillingList(boring)
  await expect(boring).toContainText(/zu kurz/)
  await expect(boring).toContainText(/„in jedes Teil“ wählen/)
  await expect(drillingRows(page)).toHaveCount(0)
  await page.keyboard.press('Escape')

  await selectBoard(page, 'a', 'boden')
  await page.getByRole('button', { name: /· Regal 1 Seite/ }).click()
  const dialog = page.getByRole('dialog', { name: /Verbindung bearbeiten|Edit Joint/ })
  const directions = dialog.getByTestId('joint-fastener-from')
  // only the driven fastener gets a direction of its own; the bracket has none
  await expect(directions.getByRole('combobox')).toHaveCount(1)
  await directions.getByRole('combobox', { name: 'Richtung von Verbindungsmittel 2' }).selectOption('each')
  await dialog.getByRole('button', { name: /^Speichern$/ }).click()
  await expect(dialog).toBeHidden()

  const screw = await page.evaluate(() => window.__projectStore.getState().project.assemblies[0].joints[0].fasteners[1])
  expect(screw).toMatchObject({ type: 'wood_screw', fastenFrom: 'each', quantity: 8 })

  // eight pilot holes, four into each part, none too short
  await page.evaluate(() => window.__uiStore.getState().setShowBoringPanel(true))
  await unfoldDrillingList(boring)
  await expect(drillingRows(page)).toHaveCount(8)
  await expect(boring).not.toContainText(/zu kurz/)
})
