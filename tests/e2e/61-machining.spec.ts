import { test, expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { bootWithSample } from './helpers'

/**
 * Spec 08, the acceptance test: a 35 mm worktop with a groove 4 × 3 mm, 10 mm behind the front edge on the
 * underside, and two profiles joined by a miter. Groove and miter appear in 3D, in the cut list and in the DXF;
 * moving the front edge keeps the groove 10 mm behind it.
 */

const addPart = (page: Page, part: Record<string, unknown>) =>
  page.evaluate((p) => window.__projectStore.getState().addBoard('asm-1', {
    position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex-birke', color: '#E8D5B7', ...p
  } as any), part)

/** The world position of the first 3D object with this name, or null. */
const worldOf = (page: Page, name: string) => page.evaluate((n) => {
  let found: any = null
  window.__r3f.scene.traverse((o: any) => { if (!found && o.name === n) found = o })
  if (!found) return null
  const v = new (window.__r3f.THREE as any).Vector3()
  found.getWorldPosition(v)
  return { x: v.x, y: v.y, z: v.z }
}, name)

test.describe('Machining on parts', () => {
  test('a drip groove under the worktop and a mitered frame corner: in 3D, in the cut list and in the DXF', async ({ page }) => {
    await bootWithSample(page)
    const top = await addPart(page, { name: 'Arbeitsplatte', width: 1200, height: 35, depth: 600, position: { x: 1000, y: 900, z: 0 } })
    await page.evaluate((id) => window.__uiStore.getState().selectBoard('asm-1', id), top)

    // the card's machining section: a groove on the front edge (E2), on the underside, 10 from the edge, 4 × 3
    const section = page.getByRole('button', { name: /^Bearbeitung/ })
    await section.click()
    await page.getByRole('button', { name: /^\+ Bearbeitung$/ }).click()
    const row = page.getByTestId('machining-row')
    await expect(row).toHaveCount(1)
    await row.getByLabel('Kante').selectOption('e2')
    await row.getByLabel('Fläche').selectOption('min')
    for (const [label, value] of [['Abstand Nut', '10'], ['Breite Nut', '4'], ['Tiefe Nut', '3']]) {
      const field = row.getByLabel(label)
      await field.fill(value)
      await field.press('Enter')
    }
    await expect(row.getByLabel('Kante')).toHaveValue('e2')
    const stored = await page.evaluate((id) => window.__projectStore.getState().project.assemblies[0].boards.find((b: any) => b.id === id).machining, top)
    expect(stored).toMatchObject([{ kind: 'groove', edge: 'e2', face: 'min', offset: 10, width: 4, depth: 3 }])
    await expect(row.getByTestId('machining-problem')).toHaveCount(0)

    // in 3D: an inlay 10–14 mm behind the front edge (z = 600), under the top
    await expect.poll(async () => (await worldOf(page, 'machining-groove'))?.z).toBeCloseTo(588, 1)
    expect((await worldOf(page, 'machining-groove'))!.y).toBeLessThan(902)

    // moving the front edge: the groove stays 10 mm behind it
    await page.evaluate((id) => window.__projectStore.getState().updateBoard('asm-1', id, { depth: 650 }), top)
    await expect.poll(async () => (await worldOf(page, 'machining-groove'))?.z).toBeCloseTo(638, 1)

    // two profiles at a frame corner, joined by a miter
    const a = await addPart(page, { name: 'Rahmen lang', width: 600, height: 20, depth: 40, position: { x: 1000, y: 0, z: 800 } })
    const b = await addPart(page, { name: 'Rahmen quer', width: 40, height: 20, depth: 360, position: { x: 1000, y: 0, z: 840 } })
    await page.evaluate(({ a, b }) => window.__projectStore.getState().addJoint('asm-1', { type: 'miter', boardA: a, boardB: b, position: { x: 1020, y: 10, z: 820 }, fasteners: [] }), { a, b })
    await page.evaluate(() => window.__uiStore.getState().deselectAll())

    // the cut list lists both per part
    await page.evaluate(() => window.__uiStore.getState().setShowCuttingList(true))
    const list = page.getByRole('dialog', { name: /Zuschnitt|Cutting/ })
    const cell = (name: string) => list.locator('tbody tr').filter({ has: page.locator('td:nth-child(3)', { hasText: new RegExp(`^${name}$`) }) }).getByTestId('cut-machining')
    await expect(cell('Arbeitsplatte')).toHaveText('Nut 4 × 3 · 10 von E2 vorn · Fläche unten · durchgehend')
    await expect(cell('Rahmen lang')).toContainText('Gehrung 45° an E3 links · Spitzmaß 600, kurze Seite 560 · über die Fläche')
    // the second profile stops at the first: sawn to the long point, and said
    await expect(cell('Rahmen quer')).toContainText('Spitzmaß 400, kurze Seite 360')
    await expect(cell('Rahmen quer')).toContainText('das Modell endet 40 vor der Ecke')
    // the cut size and the outer size do not change: a groove takes nothing off
    const lengths = await list.locator('tbody tr').filter({ has: page.locator('td:nth-child(3)', { hasText: /^Arbeitsplatte$/ }) }).locator('td').allInnerTexts()
    expect(lengths.slice(4, 7).map((s) => s.trim())).toEqual(['1200', '650', '35'])

    // the DXF draws the groove on the reverse face (the DXF shows the top), the miters on their layer
    const download = page.waitForEvent('download')
    await list.getByRole('button', { name: /DXF/ }).click()
    const dxf = (await readFile((await (await download).path())!, 'utf8')).split('\n')
    const on = (type: string, layer: string) => dxf.filter((l, i) => l === type && dxf[i + 2] === layer).length
    expect(on('POLYLINE', 'MACHINING_REVERSE')).toBe(1)
    expect(on('POLYLINE', 'MACHINING_FACE')).toBe(0)
    expect(on('LINE', 'MITER')).toBe(2)
    expect(dxf.join('\n')).toMatch(/M1 Nut 4 × 3 · 10 von E2 vorn · Fläche unten · durchgehend/)
  })

  test('a step that does not fit its part is said under it', async ({ page }) => {
    await bootWithSample(page)
    await page.evaluate(() => window.__projectStore.getState().updateBoard('asm-1', 'b-boden', {
      machining: [{ id: 'm', kind: 'groove', edge: 'e1', face: 'max', offset: 10, width: 8, depth: 20 }]
    }))
    await page.evaluate(() => window.__uiStore.getState().selectBoard('asm-1', 'b-boden'))
    await page.getByRole('button', { name: /^Bearbeitung/ }).click()
    await expect(page.getByTestId('machining-problem')).toHaveText(/so tief wie das Teil dick ist oder tiefer – nicht ausgeführt/)
    await page.evaluate(() => window.__uiStore.getState().setShowCuttingList(true))
    await expect(page.getByRole('dialog', { name: /Zuschnitt|Cutting/ }).getByTestId('cut-machining').filter({ hasText: 'Nut 8 × 20' })).toContainText('nicht ausgeführt')
  })
})
