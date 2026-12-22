import { test, expect, type Page } from '@playwright/test'
import { bootWithSample } from './helpers'

/*
 * The suggested order builds bottom-up along what carries what (decision 0140), the steps are edited in the window —
 * split, merged, suggested again from the shown step — with the checks following at once, and a part that can no
 * longer be put in is said at its step and marked in the step list (decision 0141). Invented data: a kitchen run
 * "Musterküche" on a frame and a plinth.
 */
async function loadKitchen(page: Page): Promise<void> {
  await bootWithSample(page)
  await page.evaluate(() => {
    const board = (id: string, w: number, h: number, d: number, [x, y, z]: number[], extra = {}) => ({
      id, name: id, width: w, height: h, depth: d, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'fichte', color: '#eeddcc', ...extra
    })
    const screws = [{ id: 's', type: 'wood_screw', diameter: 5, length: 60, quantity: 2, headType: 'countersunk', material: 'steel' }]
    const joint = (a: string, b: string) => ({ id: `${a}~${b}`, type: 'screw', boardA: a, boardB: b, position: { x: 0, y: 0, z: 0 }, fasteners: screws })
    const xs = [0, 600, 1200, 1800]
    const boards: unknown[] = [], joints: unknown[] = []
    for (const [k, z] of [0, 270, 520].entries()) boards.push(board(`sockel${k}`, 1840, 100, 40, [0, 0, z], { role: 'plinth', name: `Sockel ${k + 1}` }))
    for (const [k, x] of xs.entries()) {
      boards.push(board(`p${k}h`, 40, 680, 40, [x, 100, 0], { role: 'substructure' }))
      boards.push(board(`p${k}v`, 40, 680, 40, [x, 100, 520], { role: 'substructure' }))
    }
    for (let k = 0; k < 3; k++) {
      for (const [s, z] of [['h', 0], ['v', 520]] as const) {
        boards.push(board(`r${k}${s}`, 560, 40, 40, [xs[k] + 40, 740, z], { role: 'substructure' }))
        joints.push(joint(`r${k}${s}`, `p${k}${s}`), joint(`r${k}${s}`, `p${k + 1}${s}`))
      }
      boards.push(board(`boden${k}`, 560, 19, 560, [xs[k] + 40, 100, 0], { role: 'carcass', materialId: 'multiplex-birke' }))
    }
    boards.push(board('rueck', 1840, 640, 8, [0, 100, -8], { role: 'back', materialId: 'hdf' }))
    for (let k = 0; k < 4; k++) joints.push(joint('rueck', `p${k}h`))
    boards.push(board('wangeL', 19, 780, 580, [-19, 0, -8], { role: 'visible', materialId: 'multiplex-birke' }))
    boards.push(board('wangeR', 19, 780, 580, [1840, 0, -8], { role: 'visible', materialId: 'multiplex-birke' }))
    joints.push(joint('wangeL', 'p0h'), joint('wangeL', 'p0v'), joint('wangeR', 'p3h'), joint('wangeR', 'p3v'))
    boards.push(board('platte', 1878, 38, 600, [-19, 780, -8], { role: 'worktop', materialId: 'multiplex-birke', name: 'Arbeitsplatte' }))
    boards.push(board('geraet', 540, 560, 520, [1250, 119, 10], { role: 'appliance', weightKg: 30 }))
    boards.push(board('kasten', 500, 150, 480, [70, 560, 30], { role: 'drawer', materialId: 'multiplex-birke', name: 'Schubkasten' }))
    for (let k = 0; k < 3; k++) boards.push(board(`front${k}`, 596, 676, 19, [xs[k] + 22, 102, 562], { role: 'visible', materialId: 'multiplex-birke' }))
    window.__projectStore.getState().loadProject({
      id: 'kueche', name: 'Musterküche', displayUnit: 'mm', language: 'de', createdAt: '', updatedAt: '',
      assemblies: [{ id: 'a', name: 'Küche', shortName: 'Küche', visible: true, boards, joints }]
    })
    window.__uiStore.getState().setWorkspace('assembly')
  })
}
const steps = (page: Page) => page.evaluate(() => (window.__projectStore.getState().project.assemblySteps ?? []).map((s: any) => ({ id: s.id, title: s.title, boardIds: s.boardIds })))
/** The suggested order is worked out in the background (decision 0260): the steps once it is taken */
async function suggested(page: Page, before: unknown): Promise<Awaited<ReturnType<typeof steps>>> {
  await expect.poll(() => steps(page)).not.toEqual(before)
  return steps(page)
}

test('the suggestion builds bottom-up; split, merge and suggest from here, the checks follow at once', async ({ page }) => {
  await loadKitchen(page)
  const panel = page.getByTestId('assembly-panel')
  await panel.getByRole('button', { name: /^(Reihenfolge vorschlagen|Suggest an order)$/ }).click()
  const titles = (await suggested(page, [])).map((s) => s.title)
  expect(titles[0]).toMatch(/^(Sockel|Plinth)$/)
  expect(titles.slice(1, 4)).toEqual(titles.slice(1, 4).map((_, i) => expect.stringMatching(new RegExp(`(Feld|bay) ${i + 1}( – .+)?$`))))
  expect(titles).toHaveLength(11)
  // what stands after the plinth is carried and does not tip
  await expect(panel.getByTestId('assembly-step-state')).toContainText(/kippt nicht|does not tip/)
  await expect(panel.getByTestId('assembly-step-insert')).toContainText(/Jedes Teil dieses Schritts lässt sich|Every part of this step can be put in/)
  // the step list marks nothing: no step needs a support, every part goes in
  const list = page.getByTestId('assembly-step-list')
  await page.waitForTimeout(800)
  await expect(list.getByTestId('assembly-step-mark')).toHaveCount(0)

  // split the plinth step: two rails into a step of their own, right after it (the planning tools are behind "Edit")
  await panel.getByTestId('assembly-edit').click()
  await page.evaluate(() => { const ui = window.__uiStore.getState(); ui.selectBoard('a', 'sockel1'); window.__uiStore.getState().toggleBoardSelection('a', 'sockel2') })
  await panel.getByTestId('assembly-split').click()
  let now = await steps(page)
  expect(now).toHaveLength(12)
  expect(now[0].boardIds).toEqual(['sockel0'])
  expect(now[1].boardIds).toEqual(['sockel1', 'sockel2'])
  expect(now[1].title).toMatch(/^(Sockel|Plinth) \(2\)$/)
  // merged again: one step, the parts in order
  await panel.getByTestId('assembly-merge').click()
  now = await steps(page)
  expect(now).toHaveLength(11)
  expect(now[0].boardIds).toEqual(['sockel0', 'sockel1', 'sockel2'])

  // the plinth one step later: the first bay of the frame stands on nothing; the step panel and the step list say so
  await panel.getByRole('button', { name: /^(Schritt später|Move later)$/ }).click()
  await page.evaluate(() => window.__uiStore.getState().setAssemblyStep(0))
  await expect(panel.getByTestId('assembly-step-state')).toContainText(/Hilfsstütze|temporary support/)
  await expect.poll(() => list.getByTestId('assembly-step-mark').count()).toBeGreaterThan(0)
  await expect(list.getByTestId('assembly-step-mark').first()).toHaveAttribute('data-marks', /support/)

  // suggest from the second step: the first is kept as it is, the plinth comes next
  await page.evaluate(() => window.__uiStore.getState().setAssemblyStep(1))
  const before = await steps(page)
  await panel.getByTestId('assembly-suggest-here').click()
  now = await suggested(page, before)
  expect(now[0]).toEqual(before[0])
  expect(now[1].title).toMatch(/^(Sockel|Plinth)$/)
  expect(now.slice(1).map((s) => s.id)).not.toEqual(before.slice(1).map((s) => s.id))
  // one undo step: the steps as they were before
  await page.evaluate(() => window.__projectStore.temporal.getState().undo())
  expect(await steps(page)).toEqual(before)
})

test('a drawer box put in after the fronts can no longer be put in: said at its step and marked in the list', async ({ page }) => {
  await loadKitchen(page)
  const panel = page.getByTestId('assembly-panel')
  await panel.getByRole('button', { name: /^(Reihenfolge vorschlagen|Suggest an order)$/ }).click()
  const all = await suggested(page, [])
  const drawer = all.findIndex((s) => s.boardIds.includes('kasten'))
  expect(all[drawer + 1].boardIds).toContain('front0')
  await page.evaluate((i) => window.__uiStore.getState().setAssemblyStep(i), drawer)
  await panel.getByTestId('assembly-edit').click()
  await panel.getByRole('button', { name: /^(Schritt später|Move later)$/ }).click()
  const insert = panel.getByTestId('assembly-step-insert')
  // the line names its part by a chip (its name is the chip's), with the lead in the state's colour
  await expect(insert.locator('[data-kind="blocked"]')).toContainText(/Kein gerader Weg mehr hinein: .*vor Schritt 10 .*Kippen ist nicht geprüft|No straight way in any more: .*Before step 10 .*Tilting it in is not checked/i)
  await expect(insert.locator('[data-kind="blocked"]').getByRole('button', { name: /Schubkasten$/ })).toBeVisible()
  await expect(insert.locator('[data-warn]')).toHaveCount(1)
  const list = page.getByTestId('assembly-step-list')
  await expect.poll(() => list.getByTestId('assembly-step-mark').count()).toBe(1)
  await expect(list.getByTestId('assembly-step-mark')).toHaveAttribute('data-marks', 'insert')
})
