import { test, expect, type Page } from '@playwright/test'
import { bootWithSample, setView, fitView, projectToCanvas } from './helpers'

/*
 * The numbers on the parts of the shown step in the step view (decision 0350): each part of the shown step carries its
 * part label — the cutting list's — as a small callout with a leader to the part, in the assembly workspace's own hue;
 * the parts of earlier steps carry none. The pointer on a callout says the part's name, a click selects the part. Up
 * to twelve parts all carry one; a step of more shows it under the pointer and on the selected parts, and the band
 * says how many parts the step has. The callouts give way to each other and keep clear of the canvas' overlays. A
 * switch in the band turns them off; that is remembered.
 * Invented data: blocks in a row, "Musterklotz 1" …, in the assembly "Musterreihe" (short word "Reihe").
 */
interface Block { id: string; x: number; z?: number }
const block = (b: Block, i: number) => ({
  id: b.id, name: `Musterklotz ${i + 1}`, partNo: i + 1, width: 100, height: 100, depth: 100,
  position: { x: b.x, y: 0, z: b.z ?? 0 }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'fichte', color: '#eeddcc'
})

async function load(page: Page, blocks: Block[], steps: { id: string; title: string; boardIds: string[] }[]): Promise<void> {
  await bootWithSample(page)
  await page.evaluate(({ boards, steps }) => {
    window.__projectStore.getState().loadProject({
      id: 'musterreihe', name: 'Musterreihe', displayUnit: 'mm', language: 'de', createdAt: '', updatedAt: '',
      assemblies: [{ id: 'a', name: 'Musterreihe', shortName: 'Reihe', visible: true, boards, joints: [] }],
      assemblySteps: steps
    })
    window.__uiStore.getState().setWorkspace('assembly')
    window.__uiStore.getState().setAssemblyLevel(2)
  }, { boards: blocks.map(block), steps })
  await setView(page, '3d')
  await fitView(page)
  await page.waitForTimeout(300)
}

const ROW: Block[] = [{ id: 'u0', x: 0 }, { id: 'u1', x: 200 }, { id: 'u2', x: 400 }, { id: 'u3', x: 600 }, { id: 'frei', x: 800 }]
const STEPS = [
  { id: 'st-1', title: 'Musterschritt 1', boardIds: ['u0'] },
  { id: 'st-2', title: 'Musterschritt 2', boardIds: ['u1', 'u2'] },
  { id: 'st-3', title: 'Musterschritt 3', boardIds: ['u3'] }
]

const callouts = (page: Page) => page.getByTestId('step-callout')
/** The callouts that found a place, by their text */
const shown = (page: Page) => page.evaluate(() => [...document.querySelectorAll<HTMLElement>('[data-testid="step-callout"]')]
  .filter((el) => el.dataset.placed === 'true' && getComputedStyle(el).visibility === 'visible').map((el) => el.textContent ?? '').sort())
const show = (page: Page, index: number) => page.evaluate((i) => window.__uiStore.getState().setAssemblyStep(i), index)
const selected = (page: Page) => page.evaluate(() => [...window.__uiStore.getState().selectedBoardIds].sort())
const box = (page: Page, selector: string) => page.evaluate((s) => [...document.querySelectorAll<HTMLElement>(s)]
  .filter((el) => getComputedStyle(el).visibility !== 'hidden' && el.getBoundingClientRect().width > 0)
  .map((el) => { const r = el.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom } }), selector)
const hit = (a: { l: number; t: number; r: number; b: number }, b: { l: number; t: number; r: number; b: number }): boolean => a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b

test('each part of the shown step carries its number; a callout names its part and selects it', async ({ page }) => {
  await load(page, ROW, STEPS)
  // step 1: its one part, and no other — the parts not installed yet are an outline and carry nothing
  await expect.poll(() => shown(page)).toEqual(['Reihe 1'])
  await show(page, 1)
  await expect.poll(() => shown(page)).toEqual(['Reihe 2', 'Reihe 3'])
  // the part of the step before is still there, and carries none
  expect(await page.evaluate(() => !!window.__r3f.scene.getObjectByName('u0'))).toBe(true)
  await expect(callouts(page)).toHaveCount(2)

  // in the workspace's own hue, no state's colour; a leader runs from the callout to the middle of its part
  const second = callouts(page).filter({ hasText: 'Reihe 2' })
  await expect(second).toHaveCSS('color', 'rgb(244, 114, 182)')
  const middle = await projectToCanvas(page, { x: 250, y: 50, z: 50 })
  const leader = await page.evaluate(() => {
    const line = document.querySelector('[data-testid="step-leader"][data-label="part:u1"]')!
    const layer = line.closest('svg')!.getBoundingClientRect()
    return { x: layer.left + Number(line.getAttribute('x2')), y: layer.top + Number(line.getAttribute('y2')), shown: getComputedStyle(line).visibility }
  })
  expect(leader.shown).toBe('visible')
  expect(Math.abs(leader.x - middle.x)).toBeLessThan(2)
  expect(Math.abs(leader.y - middle.y)).toBeLessThan(2)
  // near its part: a short leader, not a label somewhere on the view
  const at = (await second.boundingBox())!
  expect(Math.hypot(at.x + at.width / 2 - middle.x, at.y + at.height / 2 - middle.y)).toBeLessThan(60)

  // the pointer on it says the part's name; a click selects the part, as a click on the part does
  await second.hover()
  await expect(page.getByTestId('step-label-hint')).toHaveText('Reihe 2 Musterklotz 2')
  await second.click()
  await expect.poll(() => selected(page)).toEqual(['u1'])
  await expect(second).toHaveAttribute('data-chosen', 'true')
  await expect(second).toHaveAttribute('aria-pressed', 'true')
  await callouts(page).filter({ hasText: 'Reihe 3' }).click({ modifiers: ['ControlOrMeta'] })
  await expect.poll(() => selected(page)).toEqual(['u1', 'u2'])
  await callouts(page).filter({ hasText: 'Reihe 3' }).click()
  await expect.poll(() => selected(page)).toEqual(['u2'])
  // the keys stay the workspace's after a click on a callout: → shows the next step
  await page.keyboard.press('ArrowRight')
  await expect.poll(() => page.evaluate(() => window.__uiStore.getState().assemblyStep)).toBe(2)
  await expect.poll(() => shown(page)).toEqual(['Reihe 4'])

  // a view of the step view only: none in the design, none in manufacturing
  await page.evaluate(() => window.__uiStore.getState().setWorkspace('design'))
  await expect(callouts(page)).toHaveCount(0)
  await page.evaluate(() => window.__uiStore.getState().setWorkspace('manufacturing'))
  await expect(callouts(page)).toHaveCount(0)
})

test('a switch in the band turns the numbers off, and that is remembered', async ({ page }) => {
  await load(page, ROW, STEPS)
  await show(page, 1)
  await expect.poll(() => shown(page)).toEqual(['Reihe 2', 'Reihe 3'])
  const numbers = page.getByTestId('assembly-step-numbers')
  await expect(numbers).toBeChecked()
  await expect(page.getByTestId('assembly-view-switches')).toContainText('Nummern')
  await numbers.click()
  await expect(callouts(page)).toHaveCount(0)
  expect(await page.evaluate(() => localStorage.getItem('abrichten-step-numbers'))).toBe('0')
  // after the click the keys are the workspace's again
  await page.keyboard.press('ArrowLeft')
  await expect.poll(() => page.evaluate(() => window.__uiStore.getState().assemblyStep)).toBe(0)
  await expect(callouts(page)).toHaveCount(0)
  // a new window starts with what was chosen
  await page.reload()
  await page.waitForFunction(() => !!window.__uiStore)
  expect(await page.evaluate(() => window.__uiStore.getState().showStepNumbers)).toBe(false)
  await page.evaluate(() => window.__uiStore.getState().setShowStepNumbers(true))
  expect(await page.evaluate(() => localStorage.getItem('abrichten-step-numbers'))).toBe('1')
})

test('a step of more than twelve parts shows a number under the pointer and on the selected parts; the band says how many', async ({ page }) => {
  // fourteen blocks in two rows, all in step 1; twelve of them again in step 2 of another plan
  const many: Block[] = Array.from({ length: 14 }, (_, i) => ({ id: `m${i}`, x: (i % 7) * 200, z: Math.floor(i / 7) * 300 }))
  await load(page, many, [{ id: 'st-1', title: 'Musterschritt 1', boardIds: many.map((b) => b.id) }])
  await page.waitForTimeout(300)
  await expect(callouts(page)).toHaveCount(0)
  const note = page.getByTestId('assembly-step-many-parts')
  await expect(note).toContainText('14 Teile')

  // the pointer on a part: its number, and only its
  const on = await projectToCanvas(page, { x: 450, y: 100, z: 50 })
  await page.mouse.move(on.x, on.y)
  await expect.poll(() => shown(page)).toEqual(['Reihe 3'])
  // moving onto the callout keeps it (the callout lies over the view, not outside it)
  await callouts(page).first().hover()
  await expect(page.getByTestId('step-label-hint')).toHaveText('Reihe 3 Musterklotz 3')
  await expect.poll(() => shown(page)).toEqual(['Reihe 3'])
  // the selected parts carry theirs as well
  await page.evaluate(() => { window.__uiStore.getState().selectBoard('a', 'm0'); window.__uiStore.getState().toggleBoardSelection('a', 'm8') })
  await expect.poll(() => shown(page)).toEqual(['Reihe 1', 'Reihe 3', 'Reihe 9'])
  // the pointer leaves the view: what it pointed at carries none any more
  const panel = (await page.getByTestId('assembly-panel').boundingBox())!
  await page.mouse.move(panel.x + panel.width / 2, panel.y + panel.height - 20)
  await expect.poll(() => shown(page)).toEqual(['Reihe 1', 'Reihe 9'])

  // twelve parts all carry one, and the band says nothing
  await page.evaluate((ids) => {
    window.__uiStore.getState().deselectAll()
    window.__projectStore.getState().setAssemblySteps([{ id: 'st-1', title: 'Musterschritt 1', boardIds: ids.slice(0, 12) }, { id: 'st-2', title: 'Musterschritt 2', boardIds: ids.slice(12) }])
  }, many.map((b) => b.id))
  await expect(callouts(page)).toHaveCount(12)
  await expect(note).toHaveCount(0)
})

test('the callouts give way to each other and keep clear of what lies over the canvas', async ({ page }) => {
  // twelve small blocks close together: their callouts cannot all stand at their parts
  const close: Block[] = Array.from({ length: 12 }, (_, i) => ({ id: `c${i}`, x: (i % 4) * 30, z: Math.floor(i / 4) * 30 }))
  const blocks = [...close, { id: 'weit', x: 3000 }]
  await load(page, blocks, [{ id: 'st-1', title: 'Musterschritt 1', boardIds: close.map((b) => b.id) }, { id: 'st-2', title: 'Musterschritt 2', boardIds: ['weit'] }])
  await expect(callouts(page)).toHaveCount(12)
  await page.waitForTimeout(400)
  const placed = await box(page, '[data-testid="step-callout"]')
  expect(placed.length).toBeGreaterThan(0)
  // no two of them cover each other
  for (let i = 0; i < placed.length; i++) for (let j = i + 1; j < placed.length; j++) expect(hit(placed[i], placed[j]), `callouts ${i} and ${j}`).toBe(false)
  // a callout that found no place leaves its dot on the part, and the pointer on the dot says what it is
  const gave = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('[data-testid="step-callout"]')].filter((el) => el.dataset.placed === 'false').map((el) => el.dataset.label!))
  expect(placed.length + gave.length).toBe(12)
  if (gave.length) {
    const dot = page.locator(`[data-testid="step-label-dot"][data-label="${gave[0]}"]`)
    await expect(dot).toBeVisible()
    await dot.hover({ force: true })
    await expect(page.getByTestId('step-label-hint')).toContainText('Musterklotz')
  }
  // whole inside the canvas, and never under the timeline, the HUD or the tool strip
  const canvas = (await page.locator('canvas').first().boundingBox())!
  const over = [...await box(page, '[data-testid="assembly-timeline"]'), ...await box(page, '[data-canvas-inset]'), ...await box(page, '[role="toolbar"][aria-orientation="vertical"]')]
  expect(over.length).toBeGreaterThan(1)
  for (const p of placed) {
    expect(p.l).toBeGreaterThanOrEqual(canvas.x)
    expect(p.r).toBeLessThanOrEqual(canvas.x + canvas.width)
    expect(p.t).toBeGreaterThanOrEqual(canvas.y)
    expect(p.b).toBeLessThanOrEqual(canvas.y + canvas.height)
    for (const o of over) expect(hit(p, o), 'a callout under an overlay of the canvas').toBe(false)
  }
  // zoomed far in on the parts, the callouts of parts under the timeline move up out of its band rather than under it
  await page.mouse.move(canvas.x + canvas.width / 2, canvas.y + canvas.height / 2)
  for (let i = 0; i < 6; i++) await page.mouse.wheel(0, -400)
  await page.waitForTimeout(500)
  const zoomed = await box(page, '[data-testid="step-callout"]')
  const overNow = [...await box(page, '[data-testid="assembly-timeline"]'), ...await box(page, '[data-canvas-inset]')]
  for (const p of zoomed) for (const o of overNow) expect(hit(p, o), 'a callout under an overlay after zooming in').toBe(false)
})

// ── The fastener counts (the same switch: "Nummern") ────────────────────────────────────────────────────────────────

type Vec = [number, number, number]
const part = (id: string, size: Vec, at: Vec, no: number) => ({
  id, name: `Musterteil ${id}`, partNo: no, width: size[0], height: size[1], depth: size[2],
  position: { x: at[0], y: at[1], z: at[2] }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex-birke', color: '#ccbb99'
})
const fixing = (a: string, b: string, type: string, diameter: number, length: number, quantity: number, headType = 'countersunk') => ({
  id: `${a}~${b}`, type: type === 'dowel_pin' ? 'dowel' : 'screw', boardA: a, boardB: b, position: { x: 0, y: 0, z: 0 },
  fasteners: [{ id: 'f', type, diameter, length, quantity, headType, material: 'steel' }]
})
// two sides, then a bottom, a top and a shelf between them
const UNIT = [
  part('links', [18, 720, 300], [0, 0, 0], 1), part('rechts', [18, 720, 300], [582, 0, 0], 2),
  part('boden', [564, 18, 300], [18, 0, 0], 3), part('deckel', [564, 18, 300], [18, 702, 0], 4), part('fach', [564, 18, 280], [18, 350, 0], 5)
]

async function loadUnit(page: Page, joints: unknown[]): Promise<void> {
  await bootWithSample(page)
  await page.evaluate(({ boards, joints }) => {
    window.__projectStore.getState().loadProject({
      id: 'musterregal', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '', updatedAt: '',
      assemblies: [{ id: 'a', name: 'Musterregal', shortName: 'Regal', visible: true, boards, joints }],
      assemblySteps: [{ id: 'st-1', title: 'Musterschritt 1', boardIds: ['links', 'rechts'] }, { id: 'st-2', title: 'Musterschritt 2', boardIds: ['boden', 'deckel', 'fach'] }]
    })
    window.__uiStore.getState().setWorkspace('assembly')
    window.__uiStore.getState().setAssemblyLevel(2)
  }, { boards: UNIT, joints })
  await setView(page, '3d')
  await fitView(page)
  await page.waitForTimeout(300)
}
const tags = (page: Page) => page.evaluate(() => [...document.querySelectorAll<HTMLElement>('[data-testid="step-tag"]')]
  .filter((el) => getComputedStyle(el).visibility === 'visible').map((el) => el.textContent ?? '').sort())
const lights = (page: Page) => page.evaluate(() => {
  const out: string[] = []
  window.__r3f.scene.traverse((o: any) => { if (o.name === 'step-joint-light') out.push(o.userData.jointId) })
  return out.sort()
})
const hovered = (page: Page) => page.evaluate(() => window.__uiStore.getState().hoveredFasteners)

test('each kind and size of fastener the step drives has its count at its joints; the pointer on it lights them', async ({ page }) => {
  const joints = [
    fixing('boden', 'links', 'wood_screw', 4, 40, 3), fixing('boden', 'rechts', 'wood_screw', 4, 40, 3),
    fixing('deckel', 'links', 'wood_screw', 4, 40, 3), fixing('deckel', 'rechts', 'wood_screw', 4, 40, 3),
    fixing('fach', 'links', 'dowel_pin', 8, 35, 2), fixing('fach', 'rechts', 'dowel_pin', 8, 35, 2)
  ]
  await loadUnit(page, joints)
  // the sides are joined to nothing in their own step: a joint is made when its second part goes in
  await expect(page.getByTestId('step-tag')).toHaveCount(0)
  await show(page, 1)
  await expect.poll(() => tags(page)).toEqual(['12× 4 × 40', '4× 8 × 35'])
  // no state's colour and not the workspace's hue: a count is neither
  const screws = page.getByTestId('step-tag').filter({ hasText: '12× 4 × 40' })
  await expect(screws).toHaveCSS('color', 'rgb(244, 244, 245)')
  // it stands at one of its joints: its leader ends where two of its parts meet
  const ends = await Promise.all([[18, 9, 150], [582, 9, 150], [18, 711, 150], [582, 711, 150]].map(([x, y, z]) => projectToCanvas(page, { x, y, z })))
  const leader = await page.evaluate(() => {
    const line = document.querySelector('[data-testid="step-leader"][data-label="fasteners:wood_screw|4|40|countersunk"]')!
    const layer = line.closest('svg')!.getBoundingClientRect()
    return { x: layer.left + Number(line.getAttribute('x2')), y: layer.top + Number(line.getAttribute('y2')) }
  })
  expect(Math.min(...ends.map((e) => Math.hypot(e.x - leader.x, e.y - leader.y)))).toBeLessThan(2)

  // the pointer on it: what it counts, its joints lit in the view, and the group in the UI store for whoever lists it
  expect(await lights(page)).toEqual([])
  await screws.hover()
  await expect(page.getByTestId('step-label-hint')).toHaveText('12 × Holzschraube 4 × 40 an 4 Verbindungen dieses Schritts')
  await expect.poll(() => lights(page)).toEqual(['boden~links', 'boden~rechts', 'deckel~links', 'deckel~rechts'])
  expect(await hovered(page)).toEqual({ key: 'wood_screw|4|40|countersunk', jointIds: ['boden~links', 'boden~rechts', 'deckel~links', 'deckel~rechts'] })
  await page.getByTestId('step-tag').filter({ hasText: '4× 8 × 35' }).hover()
  await expect.poll(() => lights(page)).toEqual(['fach~links', 'fach~rechts'])
  const panel = (await page.getByTestId('assembly-panel').boundingBox())!
  await page.mouse.move(panel.x + panel.width / 2, panel.y + panel.height - 20)
  await expect.poll(() => lights(page)).toEqual([])
  expect(await hovered(page)).toBeNull()

  // set from elsewhere — a list of the step's fasteners — the same joints light up; another step takes it away
  await page.evaluate(() => window.__uiStore.getState().setHoveredFasteners({ key: 'dowel_pin|8|35|countersunk', jointIds: ['fach~links'] }))
  await expect.poll(() => lights(page)).toEqual(['fach~links'])
  await show(page, 0)
  await expect.poll(() => lights(page)).toEqual([])
  expect(await hovered(page)).toBeNull()

  // the numbers' switch is the counts' switch
  await show(page, 1)
  await expect.poll(() => tags(page)).toHaveLength(2)
  await page.getByTestId('assembly-step-numbers').click()
  await expect(page.getByTestId('step-tag')).toHaveCount(0)
  await expect(page.getByTestId('step-callout')).toHaveCount(0)
})

test('a step with more than four kinds of fastener shows no count in the view', async ({ page }) => {
  // four kinds: a tag each
  const four = [
    fixing('boden', 'links', 'wood_screw', 4, 40, 2), fixing('boden', 'rechts', 'wood_screw', 4, 50, 2),
    fixing('deckel', 'links', 'wood_screw', 5, 60, 2), fixing('deckel', 'rechts', 'dowel_pin', 8, 35, 2)
  ]
  await loadUnit(page, four)
  await show(page, 1)
  await expect.poll(() => tags(page)).toEqual(['2× 4 × 40', '2× 4 × 50', '2× 5 × 60', '2× 8 × 35'])
  // a fifth kind: none — the step panel lists them
  await page.evaluate((joints) => {
    const project = window.__projectStore.getState().project
    window.__projectStore.getState().loadProject({ ...project, id: 'musterregal-5', assemblies: [{ ...project.assemblies[0], joints }] })
    window.__uiStore.getState().setAssemblyStep(1)
  }, [...four, fixing('fach', 'links', 'confirmat', 7, 50, 2)])
  await expect(page.getByTestId('step-callout')).toHaveCount(3)
  await page.waitForTimeout(300)
  await expect(page.getByTestId('step-tag')).toHaveCount(0)
})
