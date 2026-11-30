import { test, expect, type Page } from '@playwright/test'
import { bootWithSample, selectBoard } from './helpers'

/**
 * Consumables in the order list, compensation on the part and at its step, and design variants side by side, in the
 * window (decisions 0155, 0153, 0157). Invented base cabinet "Musterunterschrank" on an adjustable foot, with a glued
 * shelf, screws, and two variants of its top kept as two assemblies.
 */

async function loadCabinet(page: Page): Promise<void> {
  await page.evaluate(() => {
    const p = (id: string, name: string, x: number, y: number, z: number, width: number, height: number, depth: number, extra = {}) =>
      ({ id, name, width, height, depth, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', color: '#d2b48c', ...extra })
    window.__projectStore.getState().loadProject({
      id: 'p-base', name: 'Musterunterschrank', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
      assemblies: [
        { id: 'u', name: 'Unterschrank', visible: true, boards: [
          p('fuss', 'Stellfuß', 0, 0, 0, 40, 100, 40), p('boden', 'Boden', 0, 100, 0, 600, 19, 560),
          p('seite', 'Seite', 0, 119, 0, 19, 700, 560), p('fach', 'Fachboden', 19, 400, 0, 562, 19, 540)
        ], joints: [
          { id: 'jg', type: 'glued', boardA: 'fach', boardB: 'seite', position: { x: 0, y: 0, z: 0 }, fasteners: [] },
          { id: 'js', type: 'screw', boardA: 'boden', boardB: 'seite', position: { x: 0, y: 0, z: 0 },
            fasteners: [{ id: 'f', type: 'wood_screw', diameter: 4, length: 40, quantity: 150, headType: 'countersunk', material: 'steel' }] }
        ] },
        { id: 'pa', name: 'Platte Spanplatte', visible: true, joints: [], boards: [p('pa1', 'Platte', 0, 819, 0, 600, 30, 600)] },
        { id: 'pb', name: 'Platte Eiche', visible: false, joints: [], boards: [p('pb1', 'Platte', 0, 819, 0, 600, 30, 600, { materialId: 'eiche' })] }
      ],
      assemblySteps: [{ id: 's1', title: 'Füße', boardIds: ['fuss'] }, { id: 's2', title: 'Korpus', boardIds: ['boden', 'seite', 'fach', 'pa1'] }],
      keyDimensions: [{ id: 'k1', name: 'Arbeitshöhe', a: { boardId: 'fuss', face: '-y' }, b: { boardId: 'pa1', face: '+y' }, target: 851, minus: 0, plus: 1, compensatedBy: 'fuss' }]
    })
  })
}

test('the order list estimates glue and boxes of screws, said as guide values; the project can set its own', async ({ page }) => {
  await bootWithSample(page)
  await loadCabinet(page)
  await page.evaluate(() => window.__uiStore.getState().setShowOrderListPanel(true))
  const order = page.getByRole('dialog', { name: 'Bestellliste' })
  await expect(order.getByTestId('order-section-consumable')).toContainText('Holzleim für')
  await expect(order.getByTestId('order-section-consumable')).toContainText('(Richtwert)')
  await expect(order.getByTestId('order-line-fastener')).toContainText('1 Paket à 200 Stück')
  // the rates fold behind one "ändern" with the stock on hand (decision 0267)
  await order.getByTestId('order-more').getByRole('button').click()
  await order.getByTestId('consumable-edit').click()
  await order.getByTestId('consumable-piecesPerBox').fill('100')
  await order.getByTestId('consumable-save').click()
  await expect(order.getByTestId('order-line-fastener')).toContainText('2 Pakete à 100 Stück')
  expect(await page.evaluate(() => window.__projectStore.getState().project.consumables)).toEqual({ piecesPerBox: 100 })
})

test('a foot marked as compensating: the card names the key dimension, the step says where compensation is planned', async ({ page }) => {
  await bootWithSample(page)
  await loadCabinet(page)
  await selectBoard(page, 'u', 'fuss')
  const card = page.getByTestId('part-modelling')
  await expect(card.getByTestId('comp-note')).toContainText('nicht als Ausgleichsteil markiert')
  await card.getByTestId('comp-kind').selectOption('foot')
  await expect(card.getByTestId('comp-axis')).toHaveValue('y')
  await card.getByTestId('comp-plus').fill('15')
  await card.getByTestId('comp-plus').press('Enter')
  expect(await page.evaluate(() => window.__projectStore.getState().project.assemblies[0].boards[0].compensation)).toEqual({ kind: 'foot', axis: 'y', plusMm: 15 })
  // the model gives 849 against 851: 2 mm too low, the foot can give 15 more
  await expect(card.getByTestId('comp-note')).toContainText('kann sie aufnehmen')
  await page.evaluate(() => window.__uiStore.getState().setWorkspace('assembly'))
  // one line per range with the count of its parts, each a chip (decision 0322)
  const comp = page.getByTestId('assembly-step-compensation')
  await expect(comp).toContainText(/1 Teil gleicht aus: .* – Stellfuß, Höhe \+15 mm/)
  await expect(comp.getByRole('button', { name: /Stellfuß$/ })).toBeVisible()
})

test('two variants of the top side by side; "Use B" ticks exactly B', async ({ page }) => {
  await bootWithSample(page)
  await loadCabinet(page)
  await page.evaluate(() => window.__modellingStore.getState().open('variants'))
  const dialog = page.getByRole('dialog', { name: 'Varianten vergleichen' })
  // A as ticked now (the cabinet and the chipboard top); B starts with what is unticked (the oak top), the cabinet added
  await dialog.getByTestId('variant-b-u').check()
  await dialog.getByTestId('variants-compare').click()
  await expect(dialog.getByTestId('variants-row-parts')).toContainText('5')
  await expect(dialog.getByTestId('variants-row-materials')).toContainText('Eiche 30 mm')
  await expect(dialog.getByTestId('variants-parts')).toContainText('Werkstoff anders')
  await dialog.getByTestId('variants-use-b').click()
  expect(await page.evaluate(() => window.__projectStore.getState().project.assemblies.map((a: { id: string; visible: boolean }) => [a.id, a.visible]))).toEqual([['u', true], ['pa', false], ['pb', true]])
})
