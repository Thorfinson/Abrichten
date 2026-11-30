import { test, expect } from '@playwright/test'
import { bootWithSample, selectBoard, setView } from './helpers'
import { chooseRealistic, openIn3d } from './realistic-helpers'
import { FRAME, STRUT_CUTS, drawn, loadFrame, strut } from './end-cuts-fixture'

/**
 * A part's ends sawn at an angle are part of the model (decision 0378): the 3D view draws the real body in both
 * looks, with its outline and its selection, the 2D views with it; and the collision check takes that body, so an end
 * that is cut to fit is no collision while a real overlap still is. Invented frame "Mustergestell"
 * (end-cuts-fixture.ts): two posts, two rails, and a strut whose head sits in a corner and whose foot stands on a rail.
 */

test('a strut cut to fit is drawn as its body, with its outline and its selection, in 3D and in the front view', async ({ page }) => {
  await bootWithSample(page)

  // with square ends: a box of twelve triangles, whose corners reach past the post (x 700), the top rail (y 740) and
  // into the bottom rail (its top at y 60)
  await loadFrame(page, strut())
  await expect.poll(async () => (await drawn(page, 'strebe'))?.triangles).toBe(12)
  const square = (await drawn(page, 'strebe'))!
  expect(square.max[0]).toBeGreaterThan(710)
  expect(square.max[1]).toBeGreaterThan(750)
  expect(square.min[1]).toBeLessThan(50)
  expect(square.outline?.lines).toBe(12)

  // cut: the head ends in the corner, the foot on the bottom rail; two five-cornered sides and five faces between them
  await loadFrame(page, strut(STRUT_CUTS))
  await expect.poll(async () => (await drawn(page, 'strebe'))?.triangles).toBe(16)
  const cut = (await drawn(page, 'strebe'))!
  expect([cut.max[0], cut.max[1], cut.min[1]]).toEqual([700, 740, 60])
  expect([cut.min[2], cut.max[2]]).toEqual([0, 40])
  // its outline is the body's: fifteen edges, none past the cut
  expect(cut.outline).toMatchObject({ lines: 15, min: cut.min, max: cut.max })

  // selected: the selection's lines are the same edges, in the selection's colour
  await selectBoard(page, 'a', 'strebe')
  await expect.poll(async () => (await drawn(page, 'strebe'))?.outline?.color).toBe('#60a5fa')
  expect((await drawn(page, 'strebe'))!.outline).toMatchObject({ lines: 15, min: cut.min, max: cut.max })

  // the front view draws the same body
  await setView(page, 'front')
  await expect.poll(async () => (await drawn(page, 'strebe'))?.triangles).toBe(16)
  expect((await drawn(page, 'strebe'))!.max.slice(0, 2)).toEqual([700, 740])
  await setView(page, '3d')

  // the cut is the workpiece's: turned and moved, the part keeps it (the body turns with it)
  await page.evaluate(() => window.__projectStore.getState().updateBoard('a', 'strebe', { rotation: { x: 0, y: 0, z: 0 }, position: { x: 0, y: 1000, z: 0 } }))
  await expect.poll(async () => (await drawn(page, 'strebe'))?.max[1]).toBe(1060)
  const lying = (await drawn(page, 'strebe'))!
  expect(lying.triangles).toBe(16)
  expect([lying.min[0], lying.max[0]]).toEqual([0, 851.1])
})

test('the collision check accepts the fitted end and still reports a real overlap', async ({ page }) => {
  await bootWithSample(page)
  const light = page.getByTestId('hud-collision')

  // square ends: the strut's box reaches into the right post and both rails
  await loadFrame(page, strut())
  await expect(page.getByTestId('hud-collision-count')).toHaveText('3')
  for (const pair of ['Gestell 3 × Gestell 5: 17,2 mm', 'Gestell 4 × Gestell 5: 34,4 mm', 'Gestell 5 × Gestell 2: 24,6 mm']) await expect(light).toHaveAttribute('title', new RegExp(pair))

  // cut to fit: its faces lie on the post and the rails, and nothing collides
  await page.evaluate((cuts) => window.__projectStore.getState().updateBoard('a', 'strebe', { endCuts: cuts }), STRUT_CUTS)
  await expect(light).not.toHaveAttribute('data-warn', 'true')
  await expect(page.getByTestId('hud-collision-count')).toHaveCount(0)

  // pushed 10 mm into the post: that is a collision, with the post alone
  const at = strut(STRUT_CUTS).position
  await page.evaluate((p) => window.__projectStore.getState().updateBoard('a', 'strebe', { position: p }), { ...at, x: at.x + 10 })
  await expect(page.getByTestId('hud-collision-count')).toHaveText('1')
  await expect(light).toHaveAttribute('title', /Gestell 5 × Gestell 2: 10 mm/)
  await light.click()
  await expect(page.getByTestId('collision-label')).toHaveText(['Gestell 5 × Gestell 2: 10 mm'])

  // back in place: clear again
  await page.evaluate((p) => window.__projectStore.getState().updateBoard('a', 'strebe', { position: p }), at)
  await expect(page.getByTestId('collision-label')).toHaveCount(0)
  await expect(light).not.toHaveAttribute('data-warn', 'true')
})

test('the realistic look draws the cut body too', async ({ page }) => {
  test.setTimeout(180_000)
  await bootWithSample(page)
  const board = (b: Record<string, unknown>) => b
  await openIn3d(page, {
    id: 'p-gestell', name: 'Mustergestell', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
    assemblies: [{ id: 'a', name: 'Gestell', visible: true, boards: [...FRAME, strut(STRUT_CUTS)].map(board), joints: [] }]
  })
  await chooseRealistic(page)
  await expect.poll(async () => (await drawn(page, 'strebe'))?.realistic).toBe(true)
  const real = (await drawn(page, 'strebe'))!
  expect(real.triangles).toBe(16)
  expect([real.max[0], real.max[1], real.min[1]]).toEqual([700, 740, 60])
  // a post beside it is its box
  expect((await drawn(page, 'pr'))!.triangles).toBe(12)
})
