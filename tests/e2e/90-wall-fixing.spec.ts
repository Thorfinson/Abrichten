import { test, expect, type Page } from '@playwright/test'
import { bootWithSample, selectBoard } from './helpers'

/*
 * A wall fixing (decision 0091), entered in the joint dialog with "the wall" as Board B: it is stored on the part, the
 * statics then holds the wall cabinet at the wall and compares what the fixing carries with its capacity, and the
 * summary shows the stability block (decision 0092). Invented "Musterregal".
 */

const loadWallCabinet = async (page: Page): Promise<void> => {
  await page.evaluate(() => {
    const board = (id: string, w: number, h: number, d: number, x: number, y: number, extra = {}) => ({ id, name: id, width: w, height: h, depth: d,
      position: { x, y, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex-birke', color: '#eeddcc', ...extra })
    const screws = [{ id: 's', type: 'wood_screw', diameter: 4, length: 40, quantity: 4, headType: 'countersunk', material: 'steel' }]
    const joint = (a: string, b: string) => ({ id: `${a}-${b}`, type: 'screw', boardA: a, boardB: b, position: { x: 0, y: 0, z: 0 }, fasteners: screws })
    window.__projectStore.getState().loadProject({
      id: 'wall', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '', updatedAt: '',
      assemblies: [{ id: 'h', name: 'Hängeschrank', visible: true, boards: [
        board('links', 18, 720, 320, 0, 1400, { grainDirection: 'height' }),
        board('rechts', 18, 720, 320, 582, 1400, { grainDirection: 'height' }),
        board('boden', 564, 18, 320, 18, 1400, { grainDirection: 'width' })
      ], joints: [joint('boden', 'links'), joint('boden', 'rechts')] }]
    })
  })
}

test('the joint dialog enters a wall fixing on the part; the wall cabinet is then held at the wall', async ({ page }) => {
  await bootWithSample(page)
  await loadWallCabinet(page)
  const status = (id: string) => page.evaluate((x) => window.__staticSimulation?.()?.results.get(x)?.status, id)
  await page.evaluate(() => window.__uiStore.getState().setShowStaticSummary(true))
  await expect.poll(() => status('links')).toBe('unsupported')
  await page.evaluate(() => window.__uiStore.getState().setShowStaticSummary(false))

  await selectBoard(page, 'h', 'links')
  await page.evaluate(() => window.__uiStore.getState().setShowJointDialog(true))
  const dialog = page.getByRole('dialog', { name: /Verbindung hinzufügen|Add Joint/ })
  await dialog.getByRole('combobox', { name: /Bauteil B|Board B/ }).selectOption('__wall')
  const fixings = dialog.getByTestId('wall-fixings')
  await expect(fixings).toContainText(/Noch keine Wandbefestigung|No wall fixing yet/)
  await fixings.getByTestId('wall-fixing-add').click()
  await fixings.getByTestId('wall-fixing-capacity').fill('40')
  await expect(fixings).toContainText(/Trägt das Gewicht des Teils|Carries the part's weight/)
  await dialog.getByRole('button', { name: /Wandbefestigungen speichern|Save wall fixings/ }).click()
  await expect(dialog).toBeHidden()

  const saved = await page.evaluate(() => window.__projectStore.getState().project.assemblies[0].boards.find((b: any) => b.id === 'links').wallFixings)
  expect(saved).toEqual([expect.objectContaining({ kind: 'hanger', quantity: 2, capacityKg: 40 })])
  // no joint was made: the wall is no part
  expect(await page.evaluate(() => window.__projectStore.getState().project.assemblies[0].joints.length)).toBe(2)

  await page.evaluate(() => window.__uiStore.getState().setShowStaticSummary(true))
  await expect.poll(() => status('links')).not.toBe('unsupported')
  // the notes under each part, opened (decision 0293)
  await page.getByTestId('static-notes-all').check()
  await expect(page.getByTestId('static-wall-load').first()).toContainText(/Wandbefestigung: 2 Stück tragen .* kg, zusammen halten sie 80 kg|wall fixing: 2 piece\(s\) carry .* kg, together they hold 80 kg/)
  // hung on the wall alone: no free-standing piece
  await expect(page.getByTestId('static-stability')).toContainText(/hängt allein an der Wand|hangs on the wall alone/)
})

/*
 * The stability data in the three-level statics view (decisions 0082, 0091, 0092): where a wall fixing holds a part the
 * 3D view draws it apart from the joints, level 2 hands the load to the wall fixing, level 3 lists the fixings and what
 * they carry; the outside load sits beside the payload in the legend and changes what level 1 says of a tall shelf.
 */
test('the statics view shows the wall fixings at their levels and the outside load beside the payload', async ({ page }) => {
  await bootWithSample(page)
  await loadWallCabinet(page)
  await page.evaluate(() => {
    const s = window.__projectStore.getState()
    for (const id of ['links', 'rechts']) s.updateBoard('h', id, { wallFixings: [{ id: `w-${id}`, kind: 'hanger', quantity: 1 }] })
    const ui = window.__uiStore.getState()
    if (!ui.showStaticOverlay) ui.toggleStaticOverlay()
    // the legend's outside load is in its body: it starts folded to its head (decision 0285)
    ui.setStaticLegendCollapsed(false)
  })
  await selectBoard(page, 'h', 'links')
  const markers = () => page.evaluate(() => {
    const out: Record<string, number> = {}
    window.__r3f.scene.traverse((o: any) => { if (o.userData?.staticSupports === 'links') out[o.userData.kind] = o.userData.count })
    return out
  })
  // diamonds at the wall, no joint squares there
  await expect.poll(async () => (await markers()).wall ?? 0).toBeGreaterThan(0)
  expect((await markers()).joint ?? 0).toBe(0)

  // level 2: the load goes into the wall fixing; level 3: the fixings, what they carry, and to enter their capacity
  await page.evaluate(() => { const ui = window.__uiStore.getState(); ui.setShowStaticSummary(true); ui.setStaticFocus(2, 'boden') })
  await expect(page.getByTestId('static-path-answer')).toContainText(/Wandbefestigung an|arrives in the wall fixing/)
  await expect(page.getByTestId('static-chain').locator('[data-to="wall"]').first()).toBeVisible()
  await page.evaluate(() => window.__uiStore.getState().setStaticFocus(3, 'links'))
  const fixings = page.getByTestId('static-wall-fixings')
  await expect(fixings).toContainText(/Schrankaufhänger|Cabinet hanger/)
  await expect(page.getByTestId('static-wall-fixings-load')).toContainText(/nicht eingetragen|not entered/)
  await expect(page.getByTestId('static-advice').locator('[data-code="wallUnknown"]')).toBeVisible()
  await page.evaluate(() => window.__uiStore.getState().setShowStaticSummary(false))

  // a tall narrow shelf: pushed at worktop height it tips; nobody leaning on it, it stands
  await page.evaluate(() => {
    const board = (id: string, w: number, h: number, d: number, x: number, y: number) => ({ id, name: id, width: w, height: h, depth: d,
      position: { x, y, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex-birke', color: '#eeddcc' })
    const screws = [{ id: 's', type: 'wood_screw', diameter: 4, length: 40, quantity: 4, headType: 'countersunk', material: 'steel' }]
    const joint = (a: string, b: string) => ({ id: `${a}-${b}`, type: 'screw', boardA: a, boardB: b, position: { x: 0, y: 0, z: 0 }, fasteners: screws })
    window.__projectStore.getState().loadProject({
      id: 'tall', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '', updatedAt: '',
      assemblies: [{ id: 'r', name: 'Regal', visible: true, boards: [
        board('links', 18, 1800, 250, 0, 0), board('rechts', 18, 1800, 250, 582, 0), board('fach', 564, 19, 250, 18, 900)
      ], joints: [joint('fach', 'links'), joint('fach', 'rechts')] }]
    })
  })
  // beside the payload: a button with the values, the fields above it
  await expect(page.getByTestId('static-outside-load-open')).toContainText(/27[,.]2 \/ 4[,.]5 kg/)
  const outside = page.getByTestId('static-outside-load')
  await expect(outside).toHaveCount(0)
  await page.evaluate(() => window.__uiStore.getState().setShowStaticSummary(true))
  await expect(page.getByTestId('static-answer')).toContainText(/Standsicherheit: 1 Stück kippt|Stability: 1 piece tips/)
  await expect(page.getByTestId('static-stability')).toHaveAttribute('data-state', 'tips')
  await page.evaluate(() => window.__uiStore.getState().setShowStaticSummary(false))
  await page.getByTestId('static-outside-load-open').click()
  for (const name of [/waagerechter Schub|horizontal push/, /senkrechte Last|vertical load/]) await outside.getByRole('spinbutton', { name }).fill('0')
  await expect.poll(() => page.evaluate(() => window.__uiStore.getState().staticOutsideLoad.horizontalKg)).toBe(0)
  await page.evaluate(() => window.__uiStore.getState().setShowStaticSummary(true))
  await expect(page.getByTestId('static-stability')).toHaveAttribute('data-state', 'stands')
  await expect(page.getByTestId('static-answer')).not.toContainText(/Standsicherheit|Stability/)
})
