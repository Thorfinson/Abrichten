import { test, expect, type Page } from '@playwright/test'
import { bootWithSample, selectBoard, showAllCardFields } from './helpers'

/**
 * Surface finish (decision 0136) and an appliance's installation requirements (decision 0137) in the properties card:
 * a film-faced side glued to a bottom is reported; an oven's niche and gap are entered from its manual and checked
 * against the cabinet around it. Invented tall unit "Hochschrank".
 */

async function loadCabinet(page: Page): Promise<void> {
  await page.evaluate(() => {
    const p = (id: string, name: string, x: number, y: number, z: number, width: number, height: number, depth: number, extra = {}) =>
      ({ id, name, width, height, depth, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex-birke', color: '#d2b48c', ...extra })
    window.__projectStore.getState().loadProject({
      id: 'p-tall', name: 'Musterschrank', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
      assemblies: [{ id: 'a', name: 'Hochschrank', visible: true, boards: [
        p('links', 'Seite links', 0, 0, 0, 18, 2000, 580), p('rechts', 'Seite rechts', 578, 0, 0, 18, 2000, 580),
        p('unten', 'Boden', 18, 400, 8, 560, 18, 572), p('oben', 'Fachboden', 18, 1018, 8, 560, 18, 572), p('rueck', 'Rückwand', 18, 0, 0, 560, 2000, 8),
        p('ofen', 'Backofen', 19, 418, 10, 558, 595, 550, { role: 'appliance', materialId: 'stahl' })
      ], joints: [{ id: 'j', type: 'glued', boardA: 'unten', boardB: 'links', position: { x: 0, y: 0, z: 0 }, fasteners: [] }] }]
    })
  })
}

test('a film-faced side glued to the bottom is reported; raw again it is not', async ({ page }) => {
  await bootWithSample(page)
  await loadCabinet(page)
  await selectBoard(page, 'a', 'links')
  // no finish of its own yet: the field waits under "+ N more" (decision 0251)
  await showAllCardFields(page)
  const finish = page.getByTestId('part-finish')
  await finish.getByRole('combobox', { name: 'Oberfläche', exact: true }).selectOption('filmFaced')
  await expect(finish.getByTestId('glue-problem')).toHaveText(/^Verleimt mit Hochschrank \d+ Boden: Leim auf einer Fläche „filmbeschichtet“ hält nicht/)
  expect(await page.evaluate(() => window.__projectStore.getState().project.assemblies[0].boards[0].finish)).toEqual({ kind: 'filmFaced' })
  await finish.getByRole('combobox', { name: 'Oberfläche', exact: true }).selectOption('raw')
  await expect(finish.getByTestId('glue-problem')).toHaveCount(0)
})

test('the oven states its niche and a gap above; the cabinet around it is checked', async ({ page }) => {
  await bootWithSample(page)
  await loadCabinet(page)
  await selectBoard(page, 'a', 'ofen')
  const fields = page.getByTestId('appliance-installation')
  await expect(fields).toBeVisible()
  await fields.getByRole('spinbutton', { name: 'Nische Breite mindestens (mm)' }).fill('560')
  await fields.getByRole('spinbutton', { name: 'Nische Breite höchstens (mm)' }).fill('568')
  await fields.getByRole('spinbutton', { name: 'Nische Höhe mindestens (mm)' }).fill('610')
  await fields.getByTestId('install-add-gap').click()
  await fields.getByRole('spinbutton', { name: 'Abstand 1 in mm' }).fill('5')

  const checks = fields.getByTestId('install-checks')
  await expect(checks.locator('[data-state="ok"]').filter({ hasText: 'Nische Breite 560 mm' })).toHaveCount(1)
  await expect(checks.locator('[data-state="out"]').filter({ hasText: 'Nische Höhe 600 mm – verlangt ≥ 610 mm' })).toHaveCount(1)
  await expect(checks.locator('[data-state="ok"]').filter({ hasText: /oben: 5 mm bis Hochschrank \d+ Fachboden/ })).toHaveCount(1)
  const req = await page.evaluate(() => window.__projectStore.getState().project.assemblies[0].boards.find((b: any) => b.id === 'ofen').installation)
  expect(req).toEqual({ niche: { width: { min: 560, max: 568 }, height: { min: 610 } }, gaps: [{ side: '+y', mm: 5 }] })
})
