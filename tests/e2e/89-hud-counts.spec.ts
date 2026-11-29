import { test, expect } from '@playwright/test'
import { bootWithSample } from './helpers'

/**
 * Small leftovers (E34):
 *  - the statics light counts what fails, also with its overlay off, and in amber what is not known; its tooltip
 *    names the parts with their labels;
 *  - the joints light counts the joints that count, its tooltip by type.
 */

test('the statics light counts what fails with the overlay off, and what is not known apart', async ({ page }) => {
  await bootWithSample(page)
  expect(await page.evaluate(() => window.__uiStore.getState().showStaticOverlay)).toBe(false)
  const light = page.getByTestId('hud-statics')
  // the sample's loose shelf has no support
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
  await expect(page.getByTestId('hud-statics-unknown')).toHaveText(/^\?\d+$/)
  await expect(light).toHaveAttribute('title', /\?\d+: \d+ Teile? nicht geprüft oder unsicher/)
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
