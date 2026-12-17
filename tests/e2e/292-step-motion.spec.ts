import { test, expect, type Page } from '@playwright/test'
import { bootWithSample, setView, fitView, projectToCanvas, getCameraInfo } from './helpers'

/*
 * The motion of the shown step's parts (decision 0351): when a step is shown after an earlier one, its parts start a
 * little way out along the way the insertion check found for them and move into place, one after the other, the whole
 * within about 2.5 s. A part without a free way does not move: it fades in where it stands. Stepping back plays
 * nothing. The motion is visual only: a click or a key ends it at once with everything in place, what is selected and
 * framed is what the model says, and the switch and the system's reduced-motion setting turn it off; the replay button
 * of the timeline plays the shown step again in any case.
 * Invented data: a shelf unit "Musterregal" of boards named "Musterteil …".
 */
type Vec = [number, number, number]
const board = (id: string, size: Vec, at: Vec, rotation: Vec = [0, 0, 0]) => ({
  id, name: `Musterteil ${id}`, width: size[0], height: size[1], depth: size[2],
  position: { x: at[0], y: at[1], z: at[2] }, rotation: { x: rotation[0], y: rotation[1], z: rotation[2] }, materialId: 'multiplex-birke', color: '#ccbb99'
})
type Board = ReturnType<typeof board>
const home = (b: Board): Vec => [b.position.x + b.width / 2, b.position.y + b.height / 2, b.position.z + b.depth / 2]

async function load(page: Page, boards: Board[], steps: string[][]): Promise<void> {
  await bootWithSample(page)
  await page.evaluate(({ boards, steps }) => {
    window.__projectStore.getState().loadProject({
      id: 'musterregal', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '', updatedAt: '',
      assemblies: [{ id: 'a', name: 'Musterregal', shortName: 'Regal', visible: true, boards: boards.map((b, i) => ({ ...b, partNo: i + 1 })), joints: [] }],
      assemblySteps: steps.map((ids, i) => ({ id: `st-${i + 1}`, title: `Musterschritt ${i + 1}`, boardIds: ids }))
    })
    window.__uiStore.getState().setWorkspace('assembly')
    window.__uiStore.getState().setAssemblyLevel(2)
  }, { boards, steps })
  await setView(page, '3d')
  await fitView(page)
  await checked(page)
}
/** The checks of the steps as they are now have arrived from the background */
const checked = (page: Page) => expect.poll(() => page.evaluate(() => {
  const now = (window as any).__checkRuns.getState(), steps = window.__projectStore.getState().project.assemblySteps
  return [now.ways, now.steps].every((run) => !!run.done && !run.computing && run.done.input.assemblySteps === steps)
}), { timeout: 30_000 }).toBe(true)

interface Seen { running: boolean; at: Record<string, Vec | null>; opacity: Record<string, number | null>; seeThrough: Record<string, boolean | null>; ms: number }
const READ = `(ids) => {
  const r = window.__r3f
  const of = (id) => r.scene.getObjectByName(id)
  return {
    running: document.querySelector('canvas').dataset.stepMotion === 'running',
    at: Object.fromEntries(ids.map((id) => [id, of(id) ? of(id).position.toArray().map((v) => Math.round(v * 100) / 100) : null])),
    opacity: Object.fromEntries(ids.map((id) => [id, of(id) ? Math.round(of(id).material.opacity * 1000) / 1000 : null])),
    seeThrough: Object.fromEntries(ids.map((id) => [id, of(id) ? of(id).material.transparent : null])),
    ms: performance.now()
  }
}`
/** What the view shows of these parts now */
const seen = (page: Page, ids: string[]): Promise<Seen> => page.evaluate(`(${READ})(${JSON.stringify(ids)})`)
/**
 * Does something in the page and reads the view in the first frame that shows it: the canvas has a renderer of its own
 * and may show a step a frame after the store has it, so the frame that counts is the first in which the parts in
 * `ids` are in the scene (and those in `gone` are not).
 */
const firstFrameAfter = (page: Page, act: string, ids: string[], gone: string[] = []): Promise<Seen> => page.evaluate(`new Promise((done) => {
  ${act}
  let frames = 0
  const look = () => {
    const scene = window.__r3f.scene
    const shown = ${JSON.stringify(ids)}.every((id) => scene.getObjectByName(id)) && ${JSON.stringify(gone)}.every((id) => !scene.getObjectByName(id))
    if (shown || ++frames > 60) done((${READ})(${JSON.stringify(ids)}))
    else requestAnimationFrame(look)
  }
  requestAnimationFrame(look)
})`)
const showStep = (i: number): string => `window.__uiStore.getState().setAssemblyStep(${i});`
const ended = (page: Page) => expect(page.locator('canvas').first()).not.toHaveAttribute('data-step-motion', 'running', { timeout: 6_000 })
const selected = (page: Page) => page.evaluate(() => [...window.__uiStore.getState().selectedBoardIds].sort())
/** The canvas has drawn a step without these parts. It can show a step a frame after the store has it, and a step
 *  taken back and forward again before the canvas drew the one between is no change for it: no motion starts. So a
 *  test that steps back and then forward waits here in between (in the full suite, under load, it did not always). */
const drawnWithout = (page: Page, ids: string[]) => expect.poll(() => page.evaluate((list) =>
  list.every((id) => !(window as unknown as { __r3f: { scene: { getObjectByName(n: string): unknown } } }).__r3f.scene.getObjectByName(id)), ids)).toBe(true)

const SIDES = [board('links', [18, 720, 300], [0, 0, 0]), board('rechts', [18, 720, 300], [582, 0, 0])]
const SHELVES = Array.from({ length: 5 }, (_, k) => board(`f${k}`, [564, 18, 280], [18, 100 + 100 * k, 0]))
const SHELF_IDS = SHELVES.map((s) => s.id)
// a shelf boxed in on every side: bottom, top, two sides, front and back go in first
const BOX = [board('u', [600, 18, 300], [0, 0, 0]), board('o', [600, 18, 300], [0, 318, 0]), board('l', [18, 300, 300], [0, 18, 0]), board('r', [18, 300, 300], [582, 18, 0]),
  board('v', [600, 336, 18], [0, 0, 300]), board('h', [600, 336, 18], [0, 0, -18])]
const INNER = board('innen', [500, 18, 250], [50, 150, 25])

test('stepping forward, the step\'s parts start out along their way and move into place; stepping back plays nothing', async ({ page }) => {
  await load(page, [...SIDES, ...SHELVES], [['links', 'rechts'], SHELF_IDS])
  // entering the workspace shows the step as it stands: nothing moves
  const entered = await seen(page, ['links', 'rechts'])
  expect(entered.running).toBe(false)
  expect(entered.at).toEqual({ links: home(SIDES[0]), rechts: home(SIDES[1]) })

  // step 2: the four lower shelves come from the front, the top one from above, one after the other
  const first = await firstFrameAfter(page, showStep(1), SHELF_IDS)
  expect(first.running).toBe(true)
  const length = await page.evaluate(() => {
    const arrows: any[] = []
    ;(window.__r3f as any).scene.traverse((o: any) => { if (o.name === 'step-arrow') arrows.push(o.userData) })
    return Math.hypot(...arrows[0].from.map((v: number, i: number) => v - arrows[0].to[i]))
  })
  expect(length).toBeGreaterThan(50)
  // the first shelf is on its way along z only, somewhere between the arrow's tail and its place
  const [x0, y0, z0] = home(SHELVES[0])
  expect([first.at.f0![0], first.at.f0![1]]).toEqual([x0, y0])
  expect(first.at.f0![2]).toBeGreaterThan(z0)
  expect(first.at.f0![2]).toBeLessThanOrEqual(z0 + length + 0.01)
  // the last in the order still waits where its arrow starts: the top shelf, above its place by the arrow's length
  const [x4, y4, z4] = home(SHELVES[4])
  expect([first.at.f4![0], first.at.f4![2]]).toEqual([x4, z4])
  expect(first.at.f4![1]).toBeCloseTo(y4 + length, 1)
  // no part is drawn see-through for it: a part with a way moves, it does not fade
  expect(Object.values(first.opacity)).toEqual([1, 1, 1, 1, 1])
  // what the view writes on the step stands at the parts' places from the start
  await expect(page.getByTestId('step-callout')).toHaveCount(5)

  // on the way, a part only comes nearer; in the end every part is where the model has it, within about 2.5 s
  await page.waitForTimeout(250)
  const later = await seen(page, SHELF_IDS)
  expect(later.at.f0![2]).toBeLessThanOrEqual(first.at.f0![2])
  await ended(page)
  const done = await seen(page, SHELF_IDS)
  expect(done.at).toEqual(Object.fromEntries(SHELVES.map((s) => [s.id, home(s)])))
  expect(done.ms - first.ms).toBeLessThan(2500 + 1500)

  // back to step 1 and forward again: back plays nothing, forward plays
  const back = await firstFrameAfter(page, showStep(0), ['links', 'rechts'], SHELF_IDS)
  expect(back.running).toBe(false)
  expect(back.at).toEqual({ links: home(SIDES[0]), rechts: home(SIDES[1]) })
  const again = await firstFrameAfter(page, showStep(1), SHELF_IDS)
  expect(again.running).toBe(true)
  await ended(page)
  // the same step shown again plays nothing
  expect((await firstFrameAfter(page, showStep(1), SHELF_IDS)).running).toBe(false)
})

test('a click or a key ends the motion at once with everything in place; what is picked and selected is what the model says', async ({ page }) => {
  await load(page, [...SIDES, ...SHELVES], [['links', 'rechts'], SHELF_IDS])
  const homes = Object.fromEntries(SHELVES.map((s) => [s.id, home(s)]))
  // a click on a shelf's place while it is still out in front: the motion is over before the click picks
  const at = await projectToCanvas(page, { x: 300, y: 109, z: 280 })
  expect((await firstFrameAfter(page, showStep(1), SHELF_IDS)).running).toBe(true)
  await page.mouse.click(at.x, at.y)
  const afterClick = await seen(page, SHELF_IDS)
  expect(afterClick.running).toBe(false)
  expect(afterClick.at).toEqual(homes)
  await expect.poll(() => selected(page)).toEqual(['f0'])

  // a key: Ctrl+A ends it and selects what the step shows, as it does without a motion
  await page.evaluate(() => { window.__uiStore.getState().deselectAll(); window.__uiStore.getState().setAssemblyStep(0) })
  await page.evaluate(() => window.__uiStore.getState().selectBoard('a', 'links'))
  await drawnWithout(page, SHELF_IDS)
  expect((await firstFrameAfter(page, showStep(1), SHELF_IDS)).running).toBe(true)
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  await page.keyboard.press('Control+a')
  const afterKey = await seen(page, SHELF_IDS)
  expect(afterKey.running).toBe(false)
  expect(afterKey.at).toEqual(homes)
  await expect.poll(() => selected(page)).toEqual(['f0', 'f1', 'f2', 'f3', 'f4', 'links', 'rechts'])

  // the stepping key ends a running motion and shows the step before; nothing is left out of place
  await page.evaluate(() => { window.__uiStore.getState().deselectAll(); window.__uiStore.getState().setAssemblyStep(0) })
  await drawnWithout(page, SHELF_IDS)
  expect((await firstFrameAfter(page, showStep(1), SHELF_IDS)).running).toBe(true)
  await page.keyboard.press('ArrowLeft')
  await expect.poll(() => page.evaluate(() => window.__uiStore.getState().assemblyStep)).toBe(0)
  expect((await seen(page, ['links'])).running).toBe(false)
  // leaving the workspace in the middle of a motion leaves every part where the model has it
  await drawnWithout(page, SHELF_IDS)
  expect((await firstFrameAfter(page, showStep(1), SHELF_IDS)).running).toBe(true)
  await page.evaluate(() => window.__uiStore.getState().setWorkspace('design'))
  await ended(page)
  const design = await seen(page, SHELF_IDS)
  expect(design.running).toBe(false)
  expect(design.at).toEqual(homes)
  expect(Object.values(design.opacity)).toEqual([1, 1, 1, 1, 1])
})

test('framing frames the final state and does not follow the motion', async ({ page }) => {
  await load(page, [...SIDES, ...SHELVES], [['links', 'rechts'], SHELF_IDS])
  // framed with every part in place
  await page.evaluate(() => window.__uiStore.getState().setAssemblyStep(1))
  await ended(page)
  await page.evaluate(() => window.__uiStore.getState().triggerFitView())
  await page.waitForTimeout(300)
  const still = await getCameraInfo(page)
  // framed while the parts are on their way: the same view
  await page.evaluate(() => window.__uiStore.getState().setAssemblyStep(0))
  const moving = await firstFrameAfter(page, `${showStep(1)} window.__uiStore.getState().triggerFitView();`, SHELF_IDS)
  expect(moving.running).toBe(true)
  await page.waitForTimeout(300)
  expect(await getCameraInfo(page)).toEqual(still)
  await ended(page)
})

test('a part without a free way does not move: it fades in where it stands; while the checks are not there nothing plays', async ({ page }) => {
  await load(page, [...BOX, INNER], [BOX.map((b) => b.id), ['innen']])
  const first = await firstFrameAfter(page, showStep(1), ['innen'])
  expect(first.running).toBe(true)
  // in its place from the first frame, and see-through: no way was found for it, so none is shown
  expect(first.at.innen).toEqual(home(INNER))
  expect(first.seeThrough.innen).toBe(true)
  expect(first.opacity.innen).toBeLessThan(1)
  await expect(page.getByTestId('step-mark')).toHaveCount(1)
  await page.waitForTimeout(250)
  const later = await seen(page, ['innen'])
  expect(later.at.innen).toEqual(home(INNER))
  expect(later.opacity.innen).toBeGreaterThanOrEqual(first.opacity.innen!)
  await ended(page)
  const done = await seen(page, ['innen'])
  expect([done.at.innen, done.opacity.innen, done.seeThrough.innen]).toEqual([home(INNER), 1, false])

  // without the checks' result for the steps as they are, no way is known: the shelves of another plan are shown as
  // they stand, at once and solid — neither on a way nobody found, nor fading as if they had none
  await page.evaluate(({ boards, steps }) => {
    window.__projectStore.getState().loadProject({
      id: 'musterregal-2', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '', updatedAt: '',
      assemblies: [{ id: 'a', name: 'Musterregal', shortName: 'Regal', visible: true, boards: boards.map((b: any, i: number) => ({ ...b, partNo: i + 1 })), joints: [] }],
      assemblySteps: steps.map((ids: string[], i: number) => ({ id: `st-${i + 1}`, title: `Musterschritt ${i + 1}`, boardIds: ids }))
    })
    window.__uiStore.getState().setAssemblyStep(0)
  }, { boards: [...SIDES, ...SHELVES], steps: [['links', 'rechts'], SHELF_IDS] })
  await checked(page)
  await page.evaluate(() => { (window as any).__ways = (window as any).__checkRuns.getState().ways; (window as any).__checkRuns.setState({ ways: { asked: null, done: null, failed: null, computing: false } }) })
  const unknown = await firstFrameAfter(page, showStep(1), SHELF_IDS)
  expect(unknown.running).toBe(false)
  expect(unknown.at).toEqual(Object.fromEntries(SHELVES.map((s) => [s.id, home(s)])))
  expect(Object.values(unknown.opacity)).toEqual([1, 1, 1, 1, 1])
  expect(Object.values(unknown.seeThrough)).toEqual([false, false, false, false, false])
  // nor does the replay button play what is not known
  await page.getByTestId('assembly-step-replay').click()
  await page.waitForTimeout(200)
  expect((await seen(page, SHELF_IDS)).running).toBe(false)
  // but it was asked for: once the ways are there it plays, without another press, and once only (decision 0465)
  await page.evaluate('window.__checkRuns.setState({ ways: window.__ways })')
  await expect(page.locator('canvas').first()).toHaveAttribute('data-step-motion', 'running')
  await ended(page)
  await page.waitForTimeout(200)
  expect((await seen(page, SHELF_IDS)).running).toBe(false)
  // forward and back again before they are there: back plays nothing
  await page.evaluate("window.__checkRuns.setState({ ways: { asked: null, done: null, failed: null, computing: false } }); window.__uiStore.getState().setAssemblyStep(0)")
  await drawnWithout(page, SHELF_IDS)
  await firstFrameAfter(page, showStep(1), SHELF_IDS)
  await firstFrameAfter(page, showStep(0), ['links', 'rechts'], SHELF_IDS)
  await page.evaluate('window.__checkRuns.setState({ ways: window.__ways })')
  // the arrows are there: the ways have arrived in the view, and nothing plays
  await expect.poll(() => page.evaluate(() => { let n = 0; (window.__r3f as any).scene.traverse((o: any) => { if (o.name === 'step-arrow') n++ }); return n })).toBeGreaterThan(0)
  expect((await seen(page, ['links', 'rechts'])).running).toBe(false)
})

test('the motion waits for the ways only, not for the build states of every step', async ({ page }) => {
  await load(page, [...SIDES, ...SHELVES], [['links', 'rechts'], SHELF_IDS])
  // the long run is still going on: nothing of it is there (decision 0465)
  await page.evaluate(() => { const runs = (window as any).__checkRuns; runs.setState({ steps: { ...runs.getState().steps, done: null, computing: true } }) })
  expect((await firstFrameAfter(page, showStep(1), SHELF_IDS)).running).toBe(true)
  await ended(page)
})

test('the band\'s switch turns the motion off and is remembered; the replay button plays the shown step in any case', async ({ page }) => {
  await load(page, [...SIDES, ...SHELVES], [['links', 'rechts'], SHELF_IDS])
  const motion = page.getByTestId('assembly-step-motion')
  await expect(motion).toBeChecked()
  await expect(page.getByTestId('assembly-view-switches')).toContainText('Einbau zeigen')
  await motion.click()
  expect(await page.evaluate(() => localStorage.getItem('abrichten-step-motion'))).toBe('0')
  // off: a step forward shows its parts in place at once
  const off = await firstFrameAfter(page, showStep(1), SHELF_IDS)
  expect(off.running).toBe(false)
  expect(off.at).toEqual(Object.fromEntries(SHELVES.map((s) => [s.id, home(s)])))

  // the replay button on the timeline: the shown step once more, although the switch is off
  const replay = page.getByTestId('assembly-step-replay')
  await expect(replay).toBeEnabled()
  await replay.click()
  await expect(page.locator('canvas').first()).toHaveAttribute('data-step-motion', 'running')
  // the top shelf, last in the order, waits above its place
  await expect.poll(async () => (await seen(page, ['f4'])).at.f4![1]).toBeGreaterThan(home(SHELVES[4])[1])
  // the keys are the workspace's after the click: ← shows the step before, and ends what was playing
  await page.keyboard.press('ArrowLeft')
  await expect.poll(() => page.evaluate(() => window.__uiStore.getState().assemblyStep)).toBe(0)
  expect((await seen(page, ['links'])).running).toBe(false)
  // from the keyboard too: the button has the focus, Enter plays
  await replay.focus()
  await page.keyboard.press('Enter')
  await expect(page.locator('canvas').first()).toHaveAttribute('data-step-motion', 'running')
  await ended(page)
  expect((await seen(page, ['links', 'rechts'])).at).toEqual({ links: home(SIDES[0]), rechts: home(SIDES[1]) })

  // a new window starts with what was chosen
  await page.reload()
  await page.waitForFunction(() => !!window.__uiStore)
  expect(await page.evaluate(() => window.__uiStore.getState().showStepMotion)).toBe(false)
})

test('with the system\'s reduced-motion setting the motion is off until the person turns it on', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await load(page, [...SIDES, ...SHELVES], [['links', 'rechts'], SHELF_IDS])
  expect(await page.evaluate(() => window.__uiStore.getState().showStepMotion)).toBe(false)
  expect(await page.evaluate(() => localStorage.getItem('abrichten-step-motion'))).toBeNull()
  const motion = page.getByTestId('assembly-step-motion')
  await expect(motion).not.toBeChecked()
  // stepping forward: every part in place at once — and the arrows still say how the parts come in
  const quiet = await firstFrameAfter(page, showStep(1), SHELF_IDS)
  expect(quiet.running).toBe(false)
  expect(quiet.at).toEqual(Object.fromEntries(SHELVES.map((s) => [s.id, home(s)])))
  expect(await page.evaluate(() => { let n = 0; (window.__r3f as any).scene.traverse((o: any) => { if (o.name === 'step-arrow') n++ }); return n })).toBe(2)
  // asked for, it plays: by the replay button once, by the switch from then on
  await page.getByTestId('assembly-step-replay').click()
  await expect(page.locator('canvas').first()).toHaveAttribute('data-step-motion', 'running')
  await ended(page)
  await motion.click()
  expect(await page.evaluate(() => localStorage.getItem('abrichten-step-motion'))).toBe('1')
  await page.evaluate(() => window.__uiStore.getState().setAssemblyStep(0))
  expect((await firstFrameAfter(page, showStep(1), SHELF_IDS)).running).toBe(true)
  await ended(page)
})

test('a bench step without a part shows the glued pieces of the later steps being put together and says where they go in', async ({ page }) => {
  const at = { x: 0, y: 0, z: 0 }
  const battens = [board('unten', [1000, 60, 60], [0, 0, 0]), board('oben', [900, 60, 60], [0, 60, 0]), board('allein', [60, 60, 400], [1100, 0, 0])]
  await load(page, battens, [[], ['allein'], ['unten', 'oben']])
  await page.evaluate(({ at }) => {
    const store = window.__projectStore.getState(), p = JSON.parse(JSON.stringify(store.project))
    p.assemblies[0].joints = [{ id: 'leim', type: 'glued', boardA: 'unten', boardB: 'oben', position: at, fasteners: [] }]
    store.loadProject(p)
    window.__projectStore.getState().setAssemblyStepBench('st-1', true)
    window.__uiStore.getState().setWorkspace('assembly')
    window.__uiStore.getState().setAssemblyLevel(2)
    window.__uiStore.getState().setAssemblyStep(1)
  }, { at })
  await checked(page)
  await expect(page.getByTestId('assembly-step-title-text')).toHaveText('Musterschritt 2')
  await page.evaluate(showStep(0))
  await drawnWithout(page, ['allein'])
  expect((await seen(page, ['unten', 'oben'])).at).toEqual({ unten: home(battens[0]), oben: home(battens[1]) })
  // the panel names the piece by its parts and the step it goes in at, and the planning tools do not open by themselves
  const list = page.getByTestId('assembly-step-glued')
  await expect(list.locator('li')).toHaveCount(1)
  await expect(list.locator('li')).toContainText(/(Schritt|step) 3/)
  await expect(page.getByTestId('assembly-edit-row')).toHaveCount(0)
  await expect(page.getByTestId('assembly-step-map')).toBeVisible()
  // a glued batten picked here is not offered to be moved into this step: it goes in at its later one
  await page.evaluate(() => window.__uiStore.getState().selectBoard('a', 'oben'))
  expect(await selected(page)).toEqual(['oben'])
  await expect(page.getByTestId('assembly-step-parts-section').getByRole('button', { name: /hinzufügen|add/i })).toHaveCount(0)
  // played: one batten comes onto the other, then both are in their place
  await page.getByTestId('assembly-step-replay').click()
  await expect.poll(async () => { const s = await seen(page, ['oben']); return s.running && s.at.oben !== null && s.at.oben.join() !== home(battens[1]).join() }).toBe(true)
  await ended(page)
  expect((await seen(page, ['unten', 'oben'])).at).toEqual({ unten: home(battens[0]), oben: home(battens[1]) })
  // the step after it does not show the piece yet
  await page.evaluate(showStep(1))
  await drawnWithout(page, ['unten', 'oben'])
})
