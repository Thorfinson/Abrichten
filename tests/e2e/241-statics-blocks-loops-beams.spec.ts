import { test, expect, type Page } from '@playwright/test'
import { bootWithSample } from './helpers'

/*
 * What the statics summary says of three readings (decisions 0311, 0313, 0314), on invented models:
 *  - a seat block screwed to a post under the end of a rail is ok and says what its screws hold, which are not checked;
 *  - a part the two orders of a loop rate differently is "not known", with both ratings, and is not counted as critical;
 *  - a plinth batten under a post over the edge of a pad reads its bearing, not a peak at the edge: ok.
 */

type Extra = Record<string, unknown>

const load = async (page: Page, model: 'block' | 'loop' | 'plinth'): Promise<void> => {
  await page.evaluate((which) => {
    const board = (id: string, w: number, h: number, d: number, pos: number[], extra: Record<string, unknown> = {}) => ({ id, name: id, width: w, height: h, depth: d,
      position: { x: pos[0], y: pos[1], z: pos[2] }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'fichte', color: '#f5deb3', role: 'substructure', ...extra })
    const screws = (quantity: number) => [{ id: 's', type: 'wood_screw', diameter: 5, length: 90, quantity, headType: 'countersunk', material: 'steel' }]
    const joint = (a: string, b: string, quantity = 2) => ({ id: `${a}-${b}`, type: 'screw', boardA: a, boardB: b, position: { x: 0, y: 0, z: 0 }, fasteners: screws(quantity) })
    const models = {
      // two posts, a seat block on the side of the first, a rail lying on the block and screwed to it and to the second post
      block: {
        boards: [
          board('post1', 40, 800, 60, [0, 0, 0], { grainDirection: 'height' }), board('post2', 40, 800, 60, [0, 0, 1060], { grainDirection: 'height' }),
          board('block', 40, 120, 50, [0, 400, 60], { grainDirection: 'height' }),
          board('rail', 40, 60, 1000, [0, 520, 60], { grainDirection: 'depth', loadKg: 60 })
        ],
        joints: [joint('block', 'post1'), joint('rail', 'post2'), joint('rail', 'block', 1)]
      },
      // a ring of battens on shims, a sill, a cross batten lying on the sill with one end, a post on that end and a heavy
      // panel on 60 mm of the sill, screwed to both: the three carry each other in a loop
      loop: {
        boards: [
          board('ringFront', 2000, 60, 40, [40, 10, 500], { grainDirection: 'width' }), board('ringSide', 40, 60, 460, [2000, 10, 40], { grainDirection: 'depth' }),
          board('ringBack', 2040, 60, 40, [0, 10, 0], { grainDirection: 'width' }), board('ringLeft', 40, 60, 2000, [0, 10, 40], { grainDirection: 'depth' }),
          ...[['shimF', 60, 40, 1980, 500], ['shimL1', 40, 60, 0, 100], ['shimL2', 40, 60, 0, 1900], ['shimF2', 60, 40, 1100, 500], ['shimF3', 60, 40, 40, 500]]
            .map(([id, w, d, x, z]) => board(id as string, w as number, 10, d as number, [x as number, 0, z as number], { materialId: 'hdf', role: 'plinth' })),
          board('sill', 1980, 40, 60, [60, 70, 480], { grainDirection: 'width' }), board('cross', 60, 40, 600, [1100, 110, 0], { grainDirection: 'depth' }),
          board('post', 60, 700, 40, [1100, 150, 560], { grainDirection: 'height' }),
          board('panel', 18, 740, 520, [1160, 110, 60], { materialId: 'multiplex-birke', grainDirection: 'height', role: 'carcass', weightKg: 120 }),
          board('strip', 1400, 110, 12, [600, 0, 540], { materialId: 'mdf', role: 'plinth', carriesNothing: true })
        ],
        joints: [joint('ringBack', 'ringSide'), joint('ringBack', 'ringLeft'), joint('ringFront', 'ringSide'), joint('ringFront', 'ringLeft'), joint('ringFront', 'sill'),
          joint('ringSide', 'sill'), joint('sill', 'cross'), joint('cross', 'post'), joint('cross', 'panel'), joint('post', 'panel'), joint('strip', 'sill'), joint('strip', 'ringFront')]
      },
      // a plinth batten on two pads, a post with 330 kg standing on it over the inner edge of one pad
      plinth: {
        boards: [
          board('pad1', 40, 10, 60, [0, 0, 300], { materialId: 'hdf', role: 'plinth' }), board('pad2', 40, 10, 60, [0, 0, 1200], { materialId: 'hdf', role: 'plinth' }),
          board('batten', 40, 60, 1500, [0, 10, 0], { grainDirection: 'depth' }),
          board('post', 40, 700, 60, [0, 70, 1190], { grainDirection: 'height', loadKg: 330 })
        ],
        joints: [joint('post', 'batten')]
      }
    }
    window.__projectStore.getState().loadProject({
      id: `w11-${which}`, name: 'Mustersockel', displayUnit: 'mm', language: 'de', createdAt: '', updatedAt: '',
      assemblies: [{ id: 'a', name: 'Mustersockel', visible: true, ...models[which as keyof typeof models] }]
    })
  }, model)
  await page.evaluate(() => window.__uiStore.getState().setShowStaticSummary(true))
}

const result = (page: Page, id: string) => page.evaluate((x) => {
  const r = window.__staticSimulation?.()?.results.get(x) as Extra | undefined
  return r ? { status: r.status, uMax: r.uMax, reasons: ((r.unsure ?? []) as { reason: string }[]).map((u) => u.reason), notChecked: (r.notChecked as { reason?: string } | undefined)?.reason ?? null } : null
}, id)
const notes = (page: Page, id: string) => page.locator(`[data-testid="static-row-notes"][data-board-id="${id}"]`)

test('a seat block on two screws is ok and says what its screws hold; the rail lies on it and on its post', async ({ page }) => {
  await bootWithSample(page)
  await load(page, 'block')
  await expect.poll(async () => (await result(page, 'block'))?.status).toBe('ok')
  expect((await result(page, 'block'))?.reasons).toEqual(['konsole'])
  expect((await result(page, 'rail'))?.status).toBe('ok')
  // the post has the block's lever in its own calculation: nothing in doubt there
  expect((await result(page, 'post1'))?.reasons).toEqual([])
  await page.getByTestId('static-notes-all').check()
  const note = notes(page, 'block').locator('[data-testid="static-unsure"][data-reason="konsole"]')
  await expect(note).toContainText(/sitzt als Klotz seitlich an .*post1.* auf Abscheren getragen, nicht als Kragarm gebogen: .* kg auf 2 Schrauben \(je .* kg\), \d+ mm vor der Fläche\. Die Festigkeit der Schrauben wird nicht geprüft|fixed to the side of .*post1.* carried in shear by that joint, not bent as a cantilever: .* kg on 2 screws \(.* kg each\), acting \d+ mm off the face\. The strength of the screws is not checked/)
  // nothing fails in this frame
  await expect(page.getByTestId('static-answer')).not.toHaveAttribute('data-verdict', 'fails')
})

test('a part the two orders of a loop rate differently is not known, with both ratings, and nothing counts as critical for it', async ({ page }) => {
  await bootWithSample(page)
  await load(page, 'loop')
  await expect.poll(async () => (await result(page, 'cross'))?.notChecked, { timeout: 15_000 }).toBe('loop')
  for (const id of ['cross', 'sill', 'ringSide']) expect((await result(page, id))?.status).toBe('notChecked')
  expect(await page.evaluate(() => window.__staticSimulation?.()?.critical)).toBe(0)
  await page.getByTestId('static-notes-all').check()
  await expect(notes(page, 'ringSide').getByTestId('static-not-checked')).toContainText(/nicht bekannt: es trägt und wird getragen in einem Kreis von Teilen, und seine Bewertung hängt davon ab, wo der Kreis aufgebrochen wird \(kritisch bei \d+ %; ok bei \d+ %\)|not known: it carries and is carried in a loop of parts, and its rating depends on where the loop is broken \(critical at \d+ %; ok at \d+ %\)/)
  await expect(page.getByTestId('static-answer')).not.toHaveAttribute('data-verdict', 'fails')
})

test('a plinth batten under a post over the edge of a pad reads its bearing: ok, at less than half its strength', async ({ page }) => {
  await bootWithSample(page)
  await load(page, 'plinth')
  await expect.poll(async () => (await result(page, 'batten'))?.status).toBe('ok')
  const batten = await result(page, 'batten')
  expect(batten!.uMax as number).toBeGreaterThan(0.4)
  expect(batten!.uMax as number).toBeLessThan(0.5)
  await expect(page.getByTestId('static-answer')).not.toHaveAttribute('data-verdict', 'fails')
})
