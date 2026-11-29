import { test, expect, type Page } from '@playwright/test'
import { bootWithSample, selectBoard, showAllCardFields } from './helpers'

/*
 * A finish per face and the cut edges that must be closed (decision 0228), and the joints an appliance's fixing sides
 * ask for (decision 0229), through the window. Invented tall unit "Hochschrank": two sides, a bottom glued to the left
 * side, a shelf, a back panel and an oven as a placeholder part.
 */

async function loadCabinet(page: Page, extra: Record<string, unknown> = {}): Promise<void> {
  await page.evaluate((more) => {
    const p = (id: string, name: string, x: number, y: number, z: number, width: number, height: number, depth: number, extra = {}) =>
      ({ id, name, width, height, depth, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex-birke', color: '#d2b48c', ...extra })
    window.__projectStore.getState().loadProject({
      id: 'p-tall', name: 'Musterschrank', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
      assemblies: [{ id: 'a', name: 'Hochschrank', visible: true, boards: [
        p('links', 'Seite links', 0, 0, 0, 18, 2000, 580), p('rechts', 'Seite rechts', 578, 0, 0, 18, 2000, 580),
        p('unten', 'Boden', 18, 400, 8, 560, 18, 572), p('oben', 'Fachboden', 18, 1018, 8, 560, 18, 572), p('rueck', 'Rückwand', 18, 0, 0, 560, 2000, 8),
        p('ofen', 'Backofen', 19, 418, 10, 558, 595, 550, { role: 'appliance', materialId: 'stahl' })
      ], joints: [{ id: 'j', type: 'glued', boardA: 'unten', boardB: 'links', position: { x: 0, y: 0, z: 0 }, fasteners: [] }] }],
      ...more
    } as never)
  }, extra)
}

test('a film-faced side with its glued face raw is no glue problem; its cut edges are open until sealed', async ({ page }) => {
  await bootWithSample(page)
  await loadCabinet(page)
  await selectBoard(page, 'a', 'links')
  // no finish of its own yet: the field waits under "+ N more" (decision 0251)
  await showAllCardFields(page)
  const finish = page.getByTestId('part-finish')
  await finish.getByRole('combobox', { name: 'Oberfläche', exact: true }).selectOption('filmFaced')
  await expect(finish.getByTestId('glue-problem')).toHaveCount(1)
  // the bottom is glued onto the side's right face: raw there, the film stays outside
  await finish.getByRole('combobox', { name: 'Oberfläche der Fläche rechts' }).selectOption('raw')
  await expect(finish.getByTestId('glue-problem')).toHaveCount(0)
  expect(await page.evaluate(() => window.__projectStore.getState().project.assemblies[0].boards[0].finish)).toEqual({ kind: 'filmFaced', faces: { max: 'raw' } })
  await expect(finish.getByTestId('part-finish-shown')).toHaveText('filmbeschichtet, rechts roh (geschliffen)')
  // the film is cut through at every edge: said until the edges are banded or sealed
  await expect(finish.getByTestId('open-cut-edges')).toHaveText(/^Schnittkanten offen \(filmbeschichtet\): E1, E2, E3, E4 – /)
  await finish.getByRole('checkbox', { name: 'Kanten versiegelt' }).check()
  await expect(finish.getByTestId('open-cut-edges')).toHaveCount(0)
  // the left face raw instead is no help: the glue lies on the film again
  await finish.getByRole('combobox', { name: 'Oberfläche der Fläche rechts' }).selectOption('')
  await finish.getByRole('combobox', { name: 'Oberfläche der Fläche links' }).selectOption('raw')
  await expect(finish.getByTestId('glue-problem')).toHaveCount(1)
})

test('an oven fixed to both sides: the card says the joints are missing and adds them in one step', async ({ page }) => {
  await bootWithSample(page)
  await loadCabinet(page)
  await page.evaluate(() => window.__projectStore.getState().updateBoard('a', 'ofen', { installation: { source: 'Einbauanleitung S. 3', fixings: [{ side: '-x' }, { side: '+x' }] } }))
  await selectBoard(page, 'a', 'ofen')
  const checks = page.getByTestId('appliance-installation').getByTestId('install-checks')
  await expect(checks).toContainText('Seite links ist zum Befestigen da, aber noch keine Verbindung')
  const jointsOfOven = () => page.evaluate(() => window.__projectStore.getState().project.assemblies[0].joints.filter((j) => j.boardA === 'ofen').map((j) => [j.type, j.boardB, j.fasteners.length, j.note]))
  expect(await jointsOfOven()).toEqual([])
  await checks.getByTestId('install-add-joints').click()
  // screwed joints to both sides, no screws invented: they are entered at the joint, from the manual
  expect(await jointsOfOven()).toEqual([['screw', 'links', 0, 'Einbauanleitung S. 3'], ['screw', 'rechts', 0, 'Einbauanleitung S. 3']])
  await expect(checks).toContainText('Seite links, mit Verbindung')
  await expect(checks.getByTestId('install-add-joints')).toHaveCount(0)
  // one undo step takes both away again
  await page.evaluate(() => window.__projectStore.temporal.getState().undo())
  expect(await jointsOfOven()).toEqual([])
  await expect(checks.getByTestId('install-add-joints')).toBeVisible()
})
