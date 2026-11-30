import { test, expect, type Page } from '@playwright/test'
import { bootWithSample, selectBoard, unfoldDrillingList } from './helpers'

/**
 * A bracket's own screws state their split, and a bracket reaches over a gap (decision 0200): in the joint dialog a
 * fastener fixed into each part says how many of its pieces go into the first part; the drilling list drills a bracket
 * across a gap where its leg lies on each part and says the gap is bridged. Invented shelf unit "Regal": the bottom
 * stands 10 mm off the side.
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
          { id: 's', type: 'wood_screw', diameter: 4, length: 16, quantity: 6, headType: 'countersunk', material: 'steel', fastenFrom: 'each' }
        ] }] }]
    })
  }, [part('seite', 'Seite', 0, 0, 0, 18, 720, 300), part('boden', 'Boden', 28, 0, 0, 564, 18, 300)])
}

const drillingRows = (page: Page) => page.getByRole('dialog', { name: /Bohrliste|Drilling list/ }).locator('tbody tr[data-source="joint"]')
const intoA = (page: Page) => page.evaluate(() => window.__projectStore.getState().project.assemblies[0].joints[0].fasteners[1].intoA)
/** How many of the joint's drillings each part of the list has, by the part's label (its holes stand under it, decision 0332) */
const rowsOf = async (page: Page, label: string): Promise<number> =>
  page.getByRole('dialog', { name: /Bohrliste|Drilling list/ }).locator(`tbody[data-part="${label}"] tr[data-source="joint"]`).count()

test('a bracket across a gap is drilled, and its screws are split as stated', async ({ page }) => {
  await bootWithSample(page)
  await loadRegal(page)

  // the parts are 10 mm apart: the bracket bridges the gap, three screws into each part, and the list says so
  await page.evaluate(() => window.__uiStore.getState().setShowBoringPanel(true))
  const boring = page.getByRole('dialog', { name: /Bohrliste|Drilling list/ })
  // the list starts folded (decision 0332): its holes and notes are under its parts
  await unfoldDrillingList(boring)
  await expect(boring).toContainText(/10 mm auseinander: der Winkel überbrückt den Spalt/)
  await expect(boring).not.toContainText(/berühren sich nicht/)
  await expect(drillingRows(page)).toHaveCount(6)
  await page.keyboard.press('Escape')

  // two of the six into the bottom, the rest into the side
  await selectBoard(page, 'a', 'boden')
  await page.getByRole('button', { name: /· Regal 1 Seite/ }).click()
  const dialog = page.getByRole('dialog', { name: /Verbindung bearbeiten|Edit Joint/ })
  const into = dialog.getByRole('spinbutton', { name: 'Stück von Verbindungsmittel 2 ins erste Teil' })
  await expect(into).toHaveValue('')
  await into.fill('2')
  await dialog.getByRole('button', { name: /^Speichern$/ }).click()
  await expect(dialog).toBeHidden()
  expect(await intoA(page)).toBe(2)

  await page.evaluate(() => window.__uiStore.getState().setShowBoringPanel(true))
  await unfoldDrillingList(boring)
  await expect(drillingRows(page)).toHaveCount(6)
  expect(await rowsOf(page, 'Regal 2')).toBe(2)   // the bottom
  expect(await rowsOf(page, 'Regal 1')).toBe(4)   // the side

  // a direction other than "into each part" has no split: the field goes, and the saved fastener drops it
  await page.keyboard.press('Escape')
  await selectBoard(page, 'a', 'boden')
  await page.getByRole('button', { name: /· Regal 1 Seite/ }).click()
  await dialog.getByTestId('joint-fastener-from').getByRole('combobox', { name: 'Richtung von Verbindungsmittel 2' }).selectOption('')
  await expect(dialog.getByRole('spinbutton', { name: 'Stück von Verbindungsmittel 2 ins erste Teil' })).toHaveCount(0)
  await dialog.getByRole('button', { name: /^Speichern$/ }).click()
  await expect(dialog).toBeHidden()
  expect(await intoA(page)).toBeUndefined()
})
