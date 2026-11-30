import { test, expect, type Page } from '@playwright/test'
import { bootWithSample, setView, fitView, projectToCanvas, dragCanvas } from './helpers'

/*
 * The outline of the finished piece in the step view (decision 0327): what the shown step does not show yet — the parts
 * of later steps and the parts in no step — is drawn as faint edges, so an early step is seen where in the piece it
 * works. A view only: it cannot be picked, Ctrl+A and the marquee take what the step shows as before, an empty step
 * still shows the parts in no step to be picked (decision 0186), and framing is the same with and without it. Stepping
 * changes only what is drawn of the one geometry. A checkbox in the band turns it off; that is remembered.
 * Invented data: five blocks in a row, "Musterklotz 1" to "5" — one in step 1, two in step 2, one in step 3, one in no step.
 */
const BOX = 24   // a block's twelve edges, two ends each
const STEPS = [
  { id: 'st-1', title: 'Musterschritt 1', boardIds: ['u0'] },
  { id: 'st-2', title: 'Musterschritt 2', boardIds: ['u1', 'u2'] },
  { id: 'st-3', title: 'Musterschritt 3', boardIds: ['u3'] }
]

async function loadRow(page: Page, view: 'front' | '3d' = '3d'): Promise<void> {
  await bootWithSample(page)
  await page.evaluate((steps) => {
    const ids = ['u0', 'u1', 'u2', 'u3', 'frei']
    const boards = ids.map((id, i) => ({
      id, name: `Musterklotz ${i + 1}`, width: 100, height: 100, depth: 100,
      position: { x: i * 200, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'fichte', color: '#eeddcc'
    }))
    window.__projectStore.getState().loadProject({
      id: 'musterreihe', name: 'Musterreihe', displayUnit: 'mm', language: 'de', createdAt: '', updatedAt: '',
      assemblies: [{ id: 'a', name: 'Musterreihe', shortName: 'Reihe', visible: true, boards, joints: [] }],
      assemblySteps: steps
    })
    window.__uiStore.getState().setWorkspace('assembly')
    window.__uiStore.getState().setAssemblyLevel(2)
  }, STEPS)
  await setView(page, view)
  await fitView(page)
  await page.waitForTimeout(300)
}

interface Outline { lines: boolean; mesh: boolean; start: number; count: number; geometry: string; vertices: number; color: string; depthWrite: boolean; box: number[] }
/** The outline in the scene: what it is, what of it is drawn, and the box round the drawn edges */
const outline = (page: Page): Promise<Outline | null> => page.evaluate(() => {
  const o = window.__r3f.scene.getObjectByName('step-outline') as any
  if (!o) return null
  const { start, count } = o.geometry.drawRange
  const p = o.geometry.attributes.position
  const box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]
  for (let i = start; i < start + count; i++) {
    const v = [p.getX(i), p.getY(i), p.getZ(i)]
    for (let k = 0; k < 3; k++) { box[k] = Math.min(box[k], v[k]); box[k + 3] = Math.max(box[k + 3], v[k]) }
  }
  return {
    lines: !!o.isLineSegments, mesh: !!o.isMesh, start, count, geometry: o.geometry.uuid, vertices: p.count,
    color: `#${o.material.color.getHexString()}`, depthWrite: o.material.depthWrite, box: box.map((v) => Math.round(v))
  }
})
/** The parts drawn as bodies, by id */
const bodies = (page: Page) => page.evaluate(() => {
  const ids = new Set(window.__projectStore.getState().project.assemblies.flatMap((a: any) => a.boards.map((b: any) => b.id)))
  const out: string[] = []
  window.__r3f.scene.traverse((o: any) => { if (o.isMesh && ids.has(o.name)) out.push(o.name) })
  return out.sort()
})
const selected = (page: Page) => page.evaluate(() => [...window.__uiStore.getState().selectedBoardIds].sort())
const show = (page: Page, index: number) => page.evaluate((i) => window.__uiStore.getState().setAssemblyStep(i), index)
const camera = (page: Page) => page.evaluate(() => {
  const r = window.__r3f as any
  return [...r.camera.position.toArray(), ...(r.controls?.target?.toArray() ?? []), r.camera.zoom].map((v: number) => Math.round(v * 100) / 100)
})

test('the step view draws what is not installed yet as a faint outline, and stepping only moves what is drawn', async ({ page }) => {
  await loadRow(page)
  // step 1 shows its one block as a body; the four others are edges only: lines, no body, a chrome grey
  await expect.poll(() => bodies(page)).toEqual(['u0'])
  const first = (await outline(page))!
  expect(first).not.toBeNull()
  expect(first.lines).toBe(true)
  expect(first.mesh).toBe(false)
  expect(first.color).toBe('#6b6b76')
  expect(first.depthWrite, 'the outline never hides a part').toBe(false)
  expect([first.start, first.count]).toEqual([BOX, 4 * BOX])
  expect(first.vertices).toBe(5 * BOX)
  // where the parts not installed yet stand: from the second block to the last
  expect(first.box).toEqual([200, 0, 0, 900, 100, 100])

  // step 2: its two blocks are bodies now, the outline is what is left — the same geometry, another range of it
  await show(page, 1)
  await expect.poll(() => bodies(page)).toEqual(['u0', 'u1', 'u2'])
  await expect.poll(async () => (await outline(page))?.count).toBe(2 * BOX)
  const second = (await outline(page))!
  expect(second.start).toBe(3 * BOX)
  expect(second.geometry, 'the geometry is made once, a step only says from where on it is drawn').toBe(first.geometry)
  expect(second.vertices).toBe(first.vertices)
  expect(second.box).toEqual([600, 0, 0, 900, 100, 100])
  // the last step: the part in no step is still not there, and still outlined
  await show(page, 2)
  await expect.poll(async () => (await outline(page))?.count).toBe(BOX)
  expect((await outline(page))!.geometry).toBe(first.geometry)
  expect((await outline(page))!.box).toEqual([800, 0, 0, 900, 100, 100])
  // back: the same geometry again
  await show(page, 0)
  await expect.poll(async () => (await outline(page))?.count).toBe(4 * BOX)
  expect((await outline(page))!.geometry).toBe(first.geometry)

  // every part in a step: at the last step nothing is left to outline
  await page.evaluate((steps) => window.__projectStore.getState().setAssemblySteps([...steps.slice(0, 2), { ...steps[2], boardIds: ['u3', 'frei'] }]), STEPS)
  await show(page, 2)
  await expect.poll(() => outline(page)).toBeNull()
  await expect.poll(() => bodies(page)).toEqual(['frei', 'u0', 'u1', 'u2', 'u3'])

  // only in the step view: not in the design, not in manufacturing
  await show(page, 0)
  await expect.poll(async () => (await outline(page))?.count).toBe(4 * BOX)
  await page.evaluate(() => window.__uiStore.getState().setWorkspace('design'))
  await expect.poll(() => outline(page)).toBeNull()
  await page.evaluate(() => window.__uiStore.getState().setWorkspace('manufacturing'))
  await expect.poll(() => outline(page)).toBeNull()
})

test('the outline cannot be picked; Ctrl+A and the marquee take what the step shows, as before', async ({ page }) => {
  await loadRow(page, 'front')
  await expect.poll(async () => (await outline(page))?.count).toBe(4 * BOX)

  // a click in the middle of an outlined part, and on one of its edges: nothing is selected
  for (const at of [{ x: 650, y: 50, z: 50 }, { x: 650, y: 100, z: 100 }, { x: 600, y: 50, z: 100 }, { x: 850, y: 50, z: 50 }]) {
    const p = await projectToCanvas(page, at)
    await page.mouse.click(p.x, p.y)
    await page.waitForTimeout(80)
    expect(await selected(page), `a click at ${JSON.stringify(at)} picks nothing`).toEqual([])
  }
  // the step's own part is picked as ever
  const own = await projectToCanvas(page, { x: 50, y: 50, z: 50 })
  await page.mouse.click(own.x, own.y)
  await expect.poll(() => selected(page)).toEqual(['u0'])

  // Ctrl+A: the parts the step shows
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  await page.keyboard.press('Control+a')
  await expect.poll(() => selected(page)).toEqual(['u0'])
  // a marquee over the whole row: the same
  await page.evaluate(() => window.__uiStore.getState().deselectAll())
  const from = await projectToCanvas(page, { x: -60, y: 180, z: 0 })
  const to = await projectToCanvas(page, { x: 960, y: -60, z: 0 })
  await dragCanvas(page, from, to)
  await expect.poll(() => selected(page)).toEqual(['u0'])
  // at step 2 it takes that step's parts too, and still none of the outline
  await show(page, 1)
  await page.evaluate(() => window.__uiStore.getState().deselectAll())
  await dragCanvas(page, from, to)
  await expect.poll(() => selected(page)).toEqual(['u0', 'u1', 'u2'])
})

test('a checkbox in the band turns the outline off and is remembered; framing is the same with and without it', async ({ page }) => {
  await loadRow(page)
  const box = page.getByTestId('assembly-band').getByTestId('assembly-finished-outline')
  // on until the person chooses
  await expect(box).toBeChecked()
  // on the band's light hue the box is the light scheme's: an empty box when off, not the dark scheme's dark square
  expect(await box.evaluate((el) => getComputedStyle(el).colorScheme)).toBe('light')
  await expect(page.getByTestId('assembly-band').getByLabel(/^(Fertiges Stück andeuten|Outline of the finished piece)$/)).toBeChecked()
  await expect.poll(async () => (await outline(page))?.count).toBe(4 * BOX)
  expect(await page.evaluate(() => localStorage.getItem('abrichten-finished-outline'))).toBe(null)
  const framedOn = await camera(page)

  // off: the outline is gone, the camera has not moved, and the choice is kept
  await box.click()
  await expect(box).not.toBeChecked()
  await expect.poll(() => outline(page)).toBeNull()
  expect(await camera(page)).toEqual(framedOn)
  expect(await page.evaluate(() => localStorage.getItem('abrichten-finished-outline'))).toBe('0')
  // framing (F) frames the same without the outline as it did with it
  await fitView(page)
  const framedOff = await camera(page)
  expect(framedOff).toEqual(framedOn)
  // a click with the pointer on the checkbox leaves the arrow keys to the workspace: → shows the next step
  await page.keyboard.press('ArrowRight')
  expect(await page.evaluate(() => window.__uiStore.getState().assemblyStep)).toBe(1)
  await show(page, 0)

  // remembered: the window opened again still has it off
  await page.reload()
  await page.waitForFunction(() => !!window.__uiStore)
  expect(await page.evaluate(() => window.__uiStore.getState().showFinishedOutline)).toBe(false)

  // on again: the outline is back, and framing with it frames the same once more
  await loadRow(page)
  await expect.poll(() => outline(page)).toBeNull()
  await page.getByTestId('assembly-finished-outline').click()
  await expect(page.getByTestId('assembly-finished-outline')).toBeChecked()
  await expect.poll(async () => (await outline(page))?.count).toBe(4 * BOX)
  expect(await page.evaluate(() => localStorage.getItem('abrichten-finished-outline'))).toBe('1')
  await fitView(page)
  expect(await camera(page)).toEqual(framedOn)
  // the model, the steps and the selection are as they were: a view preference changes none of them
  expect(await page.evaluate(() => window.__projectStore.getState().project.assemblySteps)).toEqual(STEPS)
})

test('an empty step still shows the parts in no step, to be picked; the outline leaves them to it', async ({ page }) => {
  await loadRow(page, 'front')
  // a new, empty step after step 1
  await page.evaluate((steps) => window.__projectStore.getState().setAssemblySteps([steps[0], { id: 'st-neu', title: 'Neuer Schritt', boardIds: [] }, steps[1], steps[2]]), STEPS)
  await show(page, 1)
  // as decision 0186 has it: the step before as a body, and the part in no step, faint, as a body that can be picked
  await expect.poll(() => bodies(page)).toEqual(['frei', 'u0'])
  // the outline is the later steps' parts only: three blocks, from the second to the fourth
  await expect.poll(async () => (await outline(page))?.count).toBe(3 * BOX)
  expect((await outline(page))!.box).toEqual([200, 0, 0, 700, 100, 100])
  const free = await projectToCanvas(page, { x: 850, y: 50, z: 50 })
  await page.mouse.click(free.x, free.y)
  await expect.poll(() => selected(page)).toEqual(['frei'])
  // with the outline off, the empty step shows the same bodies
  await page.getByTestId('assembly-finished-outline').click()
  await expect.poll(() => outline(page)).toBeNull()
  expect(await bodies(page)).toEqual(['frei', 'u0'])
  // a step that holds a part again draws the part in no step as outline, not as a body
  await show(page, 2)
  await page.getByTestId('assembly-finished-outline').click()
  await expect.poll(async () => (await outline(page))?.count).toBe(2 * BOX)
  expect(await bodies(page)).toEqual(['u0', 'u1', 'u2'])
  expect((await outline(page))!.box).toEqual([600, 0, 0, 900, 100, 100])
})
