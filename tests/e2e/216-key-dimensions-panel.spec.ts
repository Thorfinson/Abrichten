import { test, expect, type Page } from '@playwright/test'
import { bootWithSample } from './helpers'

/**
 * The key dimensions panel in the palette's colours (decision 0181): within its limits the ok grey (it was green),
 * not known violet (it was amber, while the 3D label was violet), outside critical; its chain folded to one word that
 * opens to the links; the "checked in step" column only when a key dimension names a step; removing in two steps, as in
 * the room's list; the footer on one row. Invented data: a shelf unit "Musterregal".
 */
async function loadShelf(page: Page): Promise<void> {
  await page.evaluate(() => {
    const p = (id: string, name: string, x0: number, x1: number, y0: number, y1: number) => ({ id, name, width: x1 - x0, height: y1 - y0, depth: 400,
      position: { x: x0, y: y0, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex-birke', color: '#eeddcc' })
    window.__projectStore.getState().loadProject({
      id: 'kd', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '', updatedAt: '',
      keyDimensions: [
        { id: 'k1', name: 'Lichte Breite', a: { boardId: 'links', face: '+x' }, b: { boardId: 'rechts', face: '-x' }, target: 562, minus: 0.5, plus: 0.5 },
        { id: 'k2', name: 'Lichte Höhe', a: { boardId: 'boden', face: '+y' }, b: { boardId: 'fach', face: '-y' }, target: 281 },
        { id: 'k3', name: 'Fachabstand', a: { boardId: 'boden', face: '+y' }, b: { boardId: 'fach', face: '-y' }, target: 250, minus: 1, plus: 1 }
      ],
      assemblies: [{ id: 'r', name: 'Regal', visible: true, joints: [], boards: [
        p('links', 'Seite links', 0, 19, 0, 720), p('rechts', 'Seite rechts', 581, 600, 0, 720),
        p('boden', 'Boden', 19, 581, 0, 19), p('fach', 'Fachboden', 19, 581, 300, 319)
      ] }]
    } as any)
  })
}

test('state colours of the palette, the chain folded, no empty step column, two-step remove, one footer row', async ({ page }) => {
  await bootWithSample(page)
  await loadShelf(page)
  await page.evaluate(() => window.__uiStore.getState().setShowKeyDimensionsPanel(true))
  const panel = page.getByRole('dialog', { name: 'Schlüsselmaße' })
  const rows = panel.getByTestId('key-dimension-table').locator('tbody tr')
  await expect(rows).toHaveCount(3)

  // within its limits: the ok grey, never green; no limits: not known, violet; outside: critical
  const state = (i: number) => rows.nth(i).getByTestId('key-dimension-state')
  await expect(state(0)).toHaveText('✓ 562 im Modell')
  await expect(state(0)).toHaveClass(/text-state-ok/)
  await expect(state(0)).not.toHaveClass(/success|green/)
  await expect(state(1)).toHaveText(/^nicht geprüft: /)
  await expect(state(1)).toHaveClass(/text-state-unknown-soft/)
  await expect(state(2)).toHaveClass(/text-state-critical-soft/)

  // the chain: one word, the links when it is opened
  const chain = rows.nth(0).getByTestId('key-dimension-chain')
  await expect(chain.getByTestId('key-dimension-chain-word')).toHaveText('Kette ohne Toleranzen')
  await expect(chain.getByTestId('key-dimension-chain-word')).toHaveAttribute('data-state', 'unknown')
  await expect(chain.getByText(/Maßkette: Regal 3 Boden/)).toBeHidden()
  await chain.getByTestId('key-dimension-chain-word').click()
  await expect(chain.getByText(/Maßkette: Regal 3 Boden/)).toBeVisible()

  // no key dimension names a step: no column for it
  await expect(panel.getByRole('columnheader', { name: 'Geprüft in Schritt' })).toHaveCount(0)

  // removing asks first
  await rows.nth(2).getByTestId('key-dimension-remove').click()
  expect(await page.evaluate(() => window.__projectStore.getState().project.keyDimensions!.length)).toBe(3)
  await rows.nth(2).getByTestId('key-dimension-remove-confirm').click()
  await expect(rows).toHaveCount(2)
  expect(await page.evaluate(() => window.__projectStore.getState().project.keyDimensions!.map((k: any) => k.id))).toEqual(['k1', 'k2'])

  // the footer is one row: the hint gives way to the buttons
  const hint = await panel.getByTestId('key-dimension-hint').boundingBox()
  const add = await panel.getByTestId('key-dimension-add').boundingBox()
  const close = await panel.getByRole('button', { name: 'Schließen', exact: true }).last().boundingBox()
  expect(Math.abs(hint!.y + hint!.height / 2 - (add!.y + add!.height / 2))).toBeLessThan(4)
  expect(Math.abs(close!.y - add!.y)).toBeLessThan(4)
})
