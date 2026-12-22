import { test, expect, type Page } from '@playwright/test'
import { bootWithSample, setView, fitView, projectToCanvas } from './helpers'

/*
 * The way in and the marks of the step view (decision 0350): the 3D view draws for the shown step what the printed
 * step picture draws — an arrow from outside to each part along the way it comes in by, one shared arrow for more than
 * three parts with the same way (decision 0212) —, from the checks worked out in the background and only once they are
 * there. A part with no free way gets no arrow and a mark; a way that may be blocked is dashed, in the unknown state's
 * colour, never drawn as free; a fastener out of the tool's reach is marked where it goes in, in its state's colour
 * (decision 0217). Nothing of it can be picked. A switch in the band turns it off; that is remembered.
 * Invented data: a shelf unit "Musterregal" of boards named "Musterteil …".
 */
type Vec = [number, number, number]
const board = (id: string, size: Vec, at: Vec, rotation: Vec = [0, 0, 0]) => ({
  id, name: `Musterteil ${id}`, width: size[0], height: size[1], depth: size[2],
  position: { x: at[0], y: at[1], z: at[2] }, rotation: { x: rotation[0], y: rotation[1], z: rotation[2] }, materialId: 'multiplex-birke', color: '#ccbb99'
})
const screws = (a: string, b: string) => ({
  id: `${a}~${b}`, type: 'screw', boardA: a, boardB: b, position: { x: 0, y: 0, z: 0 },
  fasteners: [{ id: 'f', type: 'wood_screw', diameter: 4, length: 40, quantity: 3, headType: 'countersunk', material: 'steel' }]
})

async function load(page: Page, boards: ReturnType<typeof board>[], steps: string[][], joints: unknown[] = []): Promise<void> {
  await bootWithSample(page)
  await page.evaluate(({ boards, steps, joints }) => {
    window.__projectStore.getState().loadProject({
      id: 'musterregal', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '', updatedAt: '',
      assemblies: [{ id: 'a', name: 'Musterregal', shortName: 'Regal', visible: true, boards: boards.map((b, i) => ({ ...b, partNo: i + 1 })), joints }],
      assemblySteps: steps.map((ids, i) => ({ id: `st-${i + 1}`, title: `Musterschritt ${i + 1}`, boardIds: ids }))
    })
    window.__uiStore.getState().setWorkspace('assembly')
    window.__uiStore.getState().setAssemblyLevel(2)
  }, { boards, steps, joints })
  await setView(page, '3d')
  await fitView(page)
  await checked(page)
}
/** The checks of the steps as they are now have arrived from the background */
const checked = (page: Page) => expect.poll(() => page.evaluate(() => {
  const now = (window as any).__checkRuns.getState(), steps = window.__projectStore.getState().project.assemblySteps
  return [now.ways, now.steps].every((run) => !!run.done && !run.computing && run.done.input.assemblySteps === steps)
}), { timeout: 30_000 }).toBe(true)
const show = (page: Page, index: number) => page.evaluate((i) => window.__uiStore.getState().setAssemblyStep(i), index)

interface Arrow { way: string; ids: string[]; known: boolean; from: Vec; to: Vec; meshes: number; colours: string[]; picked: number }
/** The arrows in the scene: what each stands for, how it is drawn, and whether a ray through it hits it */
const arrows = (page: Page): Promise<Arrow[]> => page.evaluate(() => {
  const r = window.__r3f as any
  const out: Arrow[] = []
  r.scene.traverse((o: any) => {
    if (o.name !== 'step-arrow') return
    const meshes: any[] = []
    o.traverse((m: any) => { if (m.isMesh) meshes.push(m) })
    const { from, to } = o.userData
    const mid = new r.THREE.Vector3((from[0] + to[0]) / 2, (from[1] + to[1]) / 2, (from[2] + to[2]) / 2).project(r.camera)
    const ray = new r.THREE.Raycaster()
    ray.setFromCamera(new r.THREE.Vector2(mid.x, mid.y), r.camera)
    out.push({
      way: o.userData.way, ids: o.userData.ids, known: o.userData.known, from, to, meshes: meshes.length,
      colours: [...new Set(meshes.map((m) => `#${m.material.color.getHexString()}`))].sort(), picked: ray.intersectObjects([o], true).length
    })
  })
  return out.sort((a, b) => a.way.localeCompare(b.way))
})
const marks = (page: Page) => page.evaluate(() => [...document.querySelectorAll<HTMLElement>('[data-testid="step-mark"]')]
  .filter((el) => getComputedStyle(el).visibility === 'visible')
  .map((el) => { const r = el.getBoundingClientRect(); return { sign: el.textContent, state: el.dataset.state, colour: getComputedStyle(el).backgroundColor, x: r.left + r.width / 2, y: r.top + r.height / 2 } }))

const SIDES = [board('links', [18, 720, 300], [0, 0, 0]), board('rechts', [18, 720, 300], [582, 0, 0])]
const SHELVES = Array.from({ length: 5 }, (_, k) => board(`f${k}`, [564, 18, 280], [18, 100 + 100 * k, 0]))
// a shelf boxed in on every side: bottom, top, two sides, front and back go in first
const BOX = [board('u', [600, 18, 300], [0, 0, 0]), board('o', [600, 18, 300], [0, 318, 0]), board('l', [18, 300, 300], [0, 18, 0]), board('r', [18, 300, 300], [582, 18, 0]),
  board('v', [600, 336, 18], [0, 0, 300]), board('h', [600, 336, 18], [0, 0, -18])]
const INNER = board('innen', [500, 18, 250], [50, 150, 25])

test('an arrow from outside to each part along its way; more than three parts with one way share one arrow', async ({ page }) => {
  await load(page, [...SIDES, ...SHELVES], [['links', 'rechts'], SHELVES.map((s) => s.id)])
  // step 1: the two sides are lowered into place, an arrow each
  await expect.poll(async () => (await arrows(page)).map((a) => [a.way, a.ids])).toEqual([['top', ['links']], ['top', ['rechts']]])
  // step 2: the topmost shelf comes from above; the four under it from the front, and share one arrow
  await show(page, 1)
  await expect.poll(async () => (await arrows(page)).map((a) => [a.way, a.ids, a.known])).toEqual([['front', ['f0', 'f1', 'f2', 'f3'], true], ['top', ['f4'], true]])
  const [front, top] = await arrows(page)
  // from outside to the part: the shared arrow ends on the front of the four shelves, in their middle
  expect(front.to).toEqual([300, (100 + 418) / 2, 280])
  expect(front.from[2]).toBeGreaterThan(front.to[2] + 50)
  expect([front.from[0], front.from[1]]).toEqual([front.to[0], front.to[1]])
  expect(top.to).toEqual([300, 518, 140])
  expect(top.from[1]).toBeGreaterThan(top.to[1] + 50)
  // one shaft and one head, each with its ground behind it; light, no state's colour and not the workspace's hue
  expect(front.meshes).toBe(4)
  expect(front.colours).toEqual(['#222226', '#f4f4f5'])
  // a sign over the picture: no ray hits it, so a click goes to what is behind it, as without it
  expect(front.picked).toBe(0)
  expect(top.picked).toBe(0)

  // nothing is drawn that the checks have not found: without a result for the steps as they are, no arrow
  await page.evaluate(() => (window as any).__checkRuns.setState({ ways: { asked: null, done: null, failed: null, computing: false } }))
  await expect.poll(async () => (await arrows(page)).length).toBe(0)
  // the checks asked again (the steps changed): the arrows are back
  await page.evaluate(() => {
    const steps = window.__projectStore.getState().project.assemblySteps
    window.__projectStore.getState().setAssemblySteps(steps.map((s: any) => ({ ...s, boardIds: [...s.boardIds] })))
  })
  await checked(page)
  await expect.poll(async () => (await arrows(page)).length).toBe(2)

  // only in the step view
  await page.evaluate(() => window.__uiStore.getState().setWorkspace('design'))
  await expect.poll(async () => (await arrows(page)).length).toBe(0)
})

test('a part with no free way gets no arrow and a mark; a way that may be blocked is dashed and never drawn as free', async ({ page }) => {
  await load(page, [...BOX, INNER], [BOX.map((b) => b.id), ['innen']])
  await show(page, 1)
  // every way is blocked: no arrow, and a mark in the critical colour on the part
  await expect.poll(() => marks(page)).toHaveLength(1)
  expect(await arrows(page)).toEqual([])
  const [blocked] = await marks(page)
  expect([blocked.sign, blocked.state, blocked.colour]).toEqual(['✕', 'critical', 'rgb(239, 68, 68)'])
  const middle = await projectToCanvas(page, { x: 300, y: 159, z: 150 })
  expect(Math.hypot(blocked.x - middle.x, blocked.y - middle.y)).toBeLessThan(3)
  await page.getByTestId('step-mark').hover()
  await expect(page.getByTestId('step-label-hint')).toHaveText(/Regal 7 Musterteil innen: kein gerader Weg mehr hinein, .*Kippen ist nicht geprüft/)
  // the mark has the right of way: the part's number stands beside it, not on it
  const number = (await page.getByTestId('step-callout').boundingBox())!
  expect(blocked.x < number.x || blocked.x > number.x + number.width || blocked.y < number.y || blocked.y > number.y + number.height).toBe(true)

  // the box without its top, and over the opening a brace turned at an angle: from above it may be blocked
  const open = BOX.filter((b) => b.id !== 'o')
  const brace = board('strebe', [500, 18, 60], [50, 400, 120], [0, 0, 20])
  await page.evaluate(({ boards, steps }) => {
    window.__projectStore.getState().loadProject({
      id: 'musterregal-2', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '', updatedAt: '',
      assemblies: [{ id: 'a', name: 'Musterregal', shortName: 'Regal', visible: true, boards: boards.map((b: any, i: number) => ({ ...b, partNo: i + 1 })), joints: [] }],
      assemblySteps: steps.map((ids: string[], i: number) => ({ id: `st-${i + 1}`, title: `Musterschritt ${i + 1}`, boardIds: ids }))
    })
  }, { boards: [...open, brace, INNER], steps: [[...open.map((b) => b.id), 'strebe'], ['innen']] })
  await checked(page)
  await show(page, 1)
  await expect.poll(async () => (await arrows(page)).map((a) => [a.way, a.ids, a.known])).toEqual([['top', ['innen'], false]])
  const [dashed] = await arrows(page)
  // dashed: four pieces of shaft in place of one, and in the unknown state's colour — not the light of a free way
  expect(dashed.meshes).toBe(10)
  expect(dashed.colours).toEqual(['#222226', '#a78bfa'])
  expect(dashed.picked).toBe(0)
  const [open1] = await marks(page)
  expect([open1.sign, open1.state, open1.colour]).toEqual(['?', 'unknown', 'rgb(167, 139, 250)'])
  await page.getByTestId('step-mark').hover()
  await expect(page.getByTestId('step-label-hint')).toHaveText(/Musterteil innen: ob es sich einsetzen lässt, ist nicht bekannt/)
})

test('a fastener out of the tool\'s reach is marked where it goes in, in its state\'s colour', async ({ page }) => {
  // the right unit's bottom is screwed through its side from outside; the left unit's side stands 100 mm beside it
  const boards = [board('nachbar', [18, 720, 300], [-118, 0, 0]), board('seite', [18, 720, 300], [0, 0, 0]), board('boden', [564, 18, 300], [18, 0, 0])]
  await load(page, boards, [['nachbar'], ['seite', 'boden']], [screws('boden', 'seite')])
  expect(await marks(page)).toEqual([])
  await show(page, 1)
  await expect.poll(() => marks(page)).toHaveLength(1)
  const [mark] = await marks(page)
  expect([mark.sign, mark.state, mark.colour]).toEqual(['!', 'critical', 'rgb(239, 68, 68)'])
  // where the first of the screws goes in: the place the reach check names
  const at = await page.evaluate(() => (window as any).__checkRuns.getState().steps.done.result.steps.reach[0].at as [number, number, number])
  const point = await projectToCanvas(page, { x: at[0], y: at[1], z: at[2] })
  expect(Math.hypot(mark.x - point.x, mark.y - point.y)).toBeLessThan(3)
  await page.getByTestId('step-mark').hover()
  await expect(page.getByTestId('step-label-hint')).toHaveText('Hier kommt das Werkzeug nicht hin: ein Teil eines früheren Schritts ist im Weg.')

  // all three parts in one step: the order within the step decides — a warning, amber
  await page.evaluate(() => window.__projectStore.getState().setAssemblySteps([{ id: 'st-1', title: 'Musterschritt 1', boardIds: ['nachbar', 'seite', 'boden'] }]))
  await checked(page)
  await show(page, 0)
  await expect.poll(async () => (await marks(page)).map((m) => [m.sign, m.state, m.colour])).toEqual([['!', 'warning', 'rgb(245, 158, 11)']])
})

test('a switch in the band turns arrows and marks off, and that is remembered; the numbers stay', async ({ page }) => {
  await load(page, [...BOX, INNER], [BOX.map((b) => b.id), ['innen']])
  await expect.poll(async () => (await arrows(page)).length).toBeGreaterThan(0)
  const ways = page.getByTestId('assembly-step-ways')
  await expect(ways).toBeChecked()
  await expect(page.getByTestId('assembly-view-switches')).toContainText('Wege')
  await ways.click()
  await expect.poll(async () => (await arrows(page)).length).toBe(0)
  expect(await page.evaluate(() => localStorage.getItem('abrichten-step-ways'))).toBe('0')
  // the keys are the workspace's after the click: → shows the step whose part cannot be put in — no mark either
  await page.keyboard.press('ArrowRight')
  await expect.poll(() => page.evaluate(() => window.__uiStore.getState().assemblyStep)).toBe(1)
  await expect(page.getByTestId('step-callout')).toHaveCount(1)
  await page.waitForTimeout(300)
  expect(await marks(page)).toEqual([])
  await ways.click()
  await expect.poll(() => marks(page)).toHaveLength(1)
  expect(await page.evaluate(() => localStorage.getItem('abrichten-step-ways'))).toBe('1')
})
