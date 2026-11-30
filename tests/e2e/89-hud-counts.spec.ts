import { test, expect } from '@playwright/test'
import { bootWithSample } from './helpers'

/**
 * Small leftovers (E34, backlog "Missing in the cost list says what to do"):
 *  - the statics light counts what fails, also with its overlay off, and in amber what is not known; its tooltip
 *    names the parts with their labels;
 *  - the joints light counts the joints that count, its tooltip by type;
 *  - a missing hardware item in the cost list says what is missing, on which parts, and how to fix it.
 */

test('the statics light counts what fails with the overlay off, and what is not known apart', async ({ page }) => {
  await bootWithSample(page)
  expect(await page.evaluate(() => window.__uiStore.getState().showStaticOverlay)).toBe(false)
  const light = page.getByTestId('hud-statics')
  // the sample's loose shelf rests on four catalogue shelf pins (S7): nothing fails
  await expect(light).not.toHaveAttribute('data-warn', 'true')
  await expect(page.getByTestId('hud-statics-count')).toHaveCount(0)
  // laid in without them it has no support
  await page.evaluate(() => window.__projectStore.getState().updateBoard('asm-1', 'b-einlegeboden', { hardware: [] }))
  await expect(light).toHaveAttribute('data-warn', 'true')
  await expect(page.getByTestId('hud-statics-count')).toHaveText('1')
  await expect(light).toHaveAttribute('title', /1 Teil hält nicht:\nWandschrank \d+ Einlegeboden: ohne Auflager/)
  // the shelf on shelf pins of the project (their capacity not given): carried, nothing fails
  await page.evaluate(() => {
    const s = window.__projectStore.getState()
    const pin = s.addCustomHardware({ name: 'Bodenträger Probe', nameEn: 'Sample pin', category: 'shelfPins', unitPrice: 0.2 } as any)
    window.__projectStore.getState().updateBoard('asm-1', 'b-einlegeboden', { hardware: [{ hardwareId: pin, quantity: 4 }] })
  })
  await expect(light).not.toHaveAttribute('data-warn', 'true')
  await expect(page.getByTestId('hud-statics-count')).toHaveCount(0)
  // a part whose material is not known is not checked: amber, never a clean light (the bottom on the floor:
  // nothing else carries it, so no other part turns unsure for its unknown weight)
  await page.evaluate(() => window.__projectStore.getState().updateBoard('asm-1', 'b-boden', { materialId: 'gibt-es-nicht' }))
  // worded, in the unknown colour: "N offen", never a bare "?N" (decision 0284)
  await expect(page.getByTestId('hud-statics-unknown')).toHaveText(/^\d+ offen$/)
  await expect(light).toHaveAttribute('title', /\d+ offen: \d+ Teile? nicht geprüft oder unsicher/)
  await expect(light).not.toHaveAttribute('data-warn', 'true')
})

test('the joints light counts the joints that count, by type in its tooltip', async ({ page }) => {
  await bootWithSample(page)
  const n = await page.evaluate(() => window.__projectStore.getState().project.assemblies.reduce((s: number, a: any) => s + a.joints.length, 0))
  expect(n).toBeGreaterThan(0)
  await expect(page.getByTestId('hud-joints-count')).toHaveText(String(n))
  await expect(page.getByTestId('hud-joints')).toHaveAttribute('title', new RegExp(`^${n} Verbindungen \\(Klick: Marker ein/aus\\)\\n.*: \\d+`))
  // its name stays the switch's name
  await expect(page.getByRole('switch', { name: /^Verbindungen$/ })).toHaveAttribute('aria-checked', 'false')
})

test('a missing hardware item in the cost list says what is missing, on which parts, and how to fix it', async ({ page }) => {
  await bootWithSample(page)
  const id = await page.evaluate(() => {
    const s = window.__projectStore.getState()
    const hw = s.addCustomHardware({ name: 'Prüfgriff', nameEn: 'Test handle', category: 'handles', unitPrice: 2.5 } as any)
    window.__projectStore.getState().updateBoard('asm-1', 'b-links', { hardware: [{ hardwareId: hw, quantity: 2 }] })
    window.__projectStore.getState().updateBoard('asm-1', 'b-rechts', { hardware: [{ hardwareId: hw, quantity: 2 }] })
    window.__projectStore.getState().removeCustomHardware(hw)
    return hw
  })
  await page.evaluate(() => window.__uiStore.getState().setShowCostPanel(true))
  const what = page.getByTestId('cost-hw-missing-what')
  await expect(what).toContainText(`Den Beschlag „${id}“ gibt es weder im Katalog noch im Projekt`)
  await expect(what).toContainText(/2 Teile tragen ihn: Wandschrank \d+ Seitenwand Links, Wandschrank \d+ Seitenwand Rechts/)
  await expect(what).toContainText('Abhilfe: ihn unter Beschläge › Eigene wieder anlegen')
  await expect(page.getByTestId('cost-hw-missing-note')).toContainText('Abhilfe')
})
