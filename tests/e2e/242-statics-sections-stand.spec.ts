import { test, expect, type Page } from '@playwright/test'
import { bootWithSample } from './helpers'

/*
 * What the statics summary says of two readings (decisions 0315, 0316), on invented models:
 *  - a batten under a top, screwed to it from above, with a post under one end only is "not known" and says why, where
 *    it read "ok" with its own weight; nothing counts as critical for it;
 *  - two battens glued along their length, the inner fixed to a rail at one end and the outer standing on a post at the
 *    other end, stand together: both are ok, carry the strip that lies on them, and say that they are one section.
 */

type Extra = Record<string, unknown>

const load = async (page: Page, model: 'batten' | 'pair'): Promise<void> => {
  await page.evaluate((which) => {
    const board = (id: string, w: number, h: number, d: number, pos: number[], extra: Record<string, unknown> = {}) => ({ id, name: id, width: w, height: h, depth: d,
      position: { x: pos[0], y: pos[1], z: pos[2] }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'fichte', color: '#f5deb3', role: 'substructure', ...extra })
    const screws = (quantity: number, diameter = 5, length = 80) => [{ id: 's', type: 'wood_screw', diameter, length, quantity, headType: 'countersunk', material: 'steel' }]
    const joint = (a: string, b: string, fasteners: unknown[] = screws(2), type = 'screw') => ({ id: `${a}-${b}`, type, boardA: a, boardB: b, position: { x: 0, y: 0, z: 0 }, fasteners })
    const angle = [{ id: 'w', type: 'angle_bracket', diameter: 60, length: 60, quantity: 1 }, ...screws(8, 4, 35)]
    const post = (id: string, x: number, z: number, h: number, d = 40) => board(id, 40, h, d, [x, 0, z], { grainDirection: 'height' })
    const mpx = { materialId: 'multiplex-birke', role: 'carcass' }
    const models = {
      // two sides, a top with 20 kg on them, a batten on edge under the top, a post under its left end
      batten: {
        boards: [
          board('links', 18, 700, 300, [0, 0, 0], { ...mpx, grainDirection: 'height' }), board('rechts', 18, 700, 300, [582, 0, 0], { ...mpx, grainDirection: 'height' }),
          board('deckel', 600, 18, 300, [0, 700, 0], { ...mpx, grainDirection: 'width', loadKg: 20 }),
          board('leiste', 400, 40, 30, [100, 660, 130], { grainDirection: 'width' }),
          board('pfosten', 30, 660, 30, [100, 0, 130], { grainDirection: 'height' })
        ],
        joints: [joint('deckel', 'links'), joint('deckel', 'rechts'), joint('leiste', 'deckel'), joint('leiste', 'pfosten')]
      },
      // a rail on two posts, two battens glued face to face from its side: the inner fixed to the rail with an angle, the
      // outer on a post under its far end; a strip with 60 kg on the rail and the pair
      pair: {
        boards: [
          board('riegel', 400, 60, 40, [-160, 400, -40], { grainDirection: 'width' }), post('pfostenA', -160, -40, 400), post('pfostenB', 200, -40, 400),
          board('innen', 40, 60, 1000, [0, 400, 0], { grainDirection: 'depth' }), board('aussen', 40, 60, 1000, [40, 400, 0], { grainDirection: 'depth' }),
          post('pfosten', 40, 940, 400, 60),
          board('platte', 80, 18, 1040, [0, 460, -40], { grainDirection: 'depth', loadKg: 60 })
        ],
        joints: [joint('riegel', 'pfostenA'), joint('riegel', 'pfostenB'), joint('innen', 'riegel', angle, 'butt'), joint('aussen', 'pfosten'),
          joint('innen', 'aussen', screws(4, 5, 70), 'glued'), joint('platte', 'innen', screws(4, 4, 35)), joint('platte', 'aussen', screws(4, 4, 35)), joint('platte', 'riegel', screws(2, 4, 35))]
      }
    }
    window.__projectStore.getState().loadProject({
      id: `w11-${which}`, name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '', updatedAt: '',
      assemblies: [{ id: 'a', name: 'Musterregal', visible: true, ...models[which as keyof typeof models] }]
    })
  }, model)
  await page.evaluate(() => window.__uiStore.getState().setShowStaticSummary(true))
}

const result = (page: Page, id: string) => page.evaluate((x) => {
  const r = window.__staticSimulation?.()?.results.get(x) as Extra | undefined
  return r ? { status: r.status, uMax: r.uMax, loadKg: (r.totalLoadN as number) / 9.81, section: (r.section ?? null) as string[] | null,
    reasons: ((r.unsure ?? []) as { reason: string }[]).map((u) => u.reason), notChecked: (r.notChecked as { reason?: string } | undefined)?.reason ?? null } : null
}, id)
const notes = (page: Page, id: string) => page.locator(`[data-testid="static-row-notes"][data-board-id="${id}"]`)

test('a batten under a top with a post under one end only is not known and says why; nothing counts as critical for it', async ({ page }) => {
  await bootWithSample(page)
  await load(page, 'batten')
  await expect.poll(async () => (await result(page, 'leiste'))?.notChecked).toBe('onItsLoad')
  expect((await result(page, 'leiste'))?.status).toBe('notChecked')
  // the top is rated without it, on its two sides
  expect((await result(page, 'deckel'))?.status).toBe('ok')
  expect(await page.evaluate(() => { const s = window.__staticSimulation?.(); return s ? [s.critical, s.unsupported] : null })).toEqual([0, 0])
  await page.getByTestId('static-notes-all').check()
  await expect(notes(page, 'leiste').getByTestId('static-not-checked')).toContainText(/nicht bekannt: es hat nur an einer Stelle ein eigenes Auflager und wird sonst von dem Teil gehalten, das auf ihm liegt|not known: it has a support of its own at one place only, and for the rest it is held by the part that lies on it/)
  await expect(page.getByTestId('static-answer')).not.toHaveAttribute('data-verdict', 'fails')
})

test('two battens glued along their length, held at opposite ends, stand together and carry the strip on them', async ({ page }) => {
  await bootWithSample(page)
  await load(page, 'pair')
  await expect.poll(async () => (await result(page, 'innen'))?.status).toBe('ok')
  for (const [id, mate] of [['innen', 'aussen'], ['aussen', 'innen']]) {
    const r = await result(page, id)
    expect(r?.status).toBe('ok')
    expect(r?.section).toEqual([mate])
    expect(r?.reasons).toEqual([])
    // rated with the strip's load, not with its own weight
    expect(r!.loadKg).toBeGreaterThan(55)
    expect(r!.uMax as number).toBeGreaterThan(0.08)
    expect(r!.uMax as number).toBeLessThan(0.14)
  }
  expect((await result(page, 'platte'))?.status).toBe('ok')
  expect(await page.evaluate(() => { const s = window.__staticSimulation?.(); return s ? [s.critical, s.warning, s.unsupported] : null })).toEqual([0, 0, 0])
  await expect(page.getByTestId('static-answer')).not.toHaveAttribute('data-verdict', 'fails')
})
