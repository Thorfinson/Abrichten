import { test, expect, type Page } from '@playwright/test'
import { bootWithSample, projectToCanvas, undoState } from './helpers'
import { kitchenProject, KITCHEN_BOARDS, KITCHEN_ROOM } from './realistic-fixture'
import { cameraAtRest, cameraOf, chooseRealistic, decodePng, lookFrom, openIn3d } from './realistic-helpers'
import { m } from './room-fixture'

/**
 * The second look of the 3D view (spec 12, decision 0369; acceptance 1, 2, 3 and 10), on an invented kitchen run:
 *  - the switch "Working / Realistic" is in the view bar of the 3D view shown alone, not in a 2D view, the four views
 *    or the assembly workspace; switching keeps the camera and changes no byte of the project;
 *  - the realistic look draws the parts that count and the room, and nothing of the working view: no grid, no gizmo,
 *    no label, no glow of a selection; a click on a part selects it, which goes back to the working look;
 *  - a material without a look is drawn in neutral grey and named in the view;
 *  - a project without any new field looks in the working look after the realistic one exactly as before it.
 */
test.setTimeout(240_000)

const projectJson = (page: Page) => page.evaluate(() => JSON.stringify(window.__projectStore.getState().project))

/** What the scene of the 3D view holds: every visible object's kind, and the meshes by name */
const sceneOf = (page: Page) => page.evaluate(() => {
  const r = window.__r3f as any
  const kinds: Record<string, number> = {}
  const meshes: { name: string; realistic: boolean; emissive: number; opaque: boolean }[] = []
  const walk = (o: any, shown: boolean): void => {
    const visible = shown && o.visible
    if (visible) kinds[o.type] = (kinds[o.type] ?? 0) + 1
    if (visible && o.isMesh) {
      const mats = Array.isArray(o.material) ? o.material : [o.material]
      meshes.push({
        name: o.name, realistic: o.userData?.realistic === true,
        emissive: Math.max(...mats.map((m: any) => (m.emissive ? m.emissive.getHex() * (m.emissiveIntensity ?? 1) : 0))),
        opaque: mats.every((m: any) => !m.transparent)
      })
    }
    for (const c of o.children) walk(c, visible)
  }
  walk(r.scene, true)
  // what lies over the canvas inside the view's own element: the labels of the working view (drei <Html>) and its
  // marquee; not the canvas and what holds it, and not the strip the realistic look lays over the view itself
  const view = r.gl.domElement.closest('.isolate') as HTMLElement
  const strip = view.querySelector('[data-testid="realistic-controls"]')
  const overlays = [...view.querySelectorAll('*')].filter((el) => el !== r.gl.domElement && !el.contains(r.gl.domElement) && !(strip && strip.contains(el))).length
  return { kinds, meshes, overlays, toneMapping: r.gl.toneMapping, shadows: r.gl.shadowMap.enabled, background: r.scene.background ? r.scene.background.getHexString() : null, environment: !!r.scene.environment }
})

test('the 3D view has the two looks; switching keeps the camera and changes no byte of the project', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await bootWithSample(page)
  await openIn3d(page, kitchenProject())
  const ui = (fn: string, ...args: unknown[]) => page.evaluate(({ fn, args }) => (window.__uiStore.getState() as any)[fn](...args), { fn, args })

  // only in the 3D view shown alone, outside the assembly workspace
  const sw = page.getByTestId('look-switch')
  await expect(sw).toBeVisible()
  await expect(sw).toHaveAccessibleName('Darstellung der 3D-Ansicht')
  await expect(page.getByTestId('look-working')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByTestId('look-realistic')).toHaveAttribute('aria-pressed', 'false')
  await expect(page.getByTestId('look-working')).toHaveText('Arbeitsansicht')
  await expect(page.getByTestId('look-realistic')).toHaveText('Realistisch')
  for (const view of ['front', 'side', 'top']) {
    await ui('setActiveView', view)
    await expect(sw, `no switch in the ${view} view`).toHaveCount(0)
  }
  await ui('setActiveView', '3d')
  await ui('setViewLayout', 'quad')
  await expect(sw, 'no switch over the four views').toHaveCount(0)
  await ui('setViewLayout', 'single')
  await ui('setWorkspace', 'assembly')
  await expect(sw, 'no switch in the assembly workspace').toHaveCount(0)
  await ui('setWorkspace', 'manufacturing')
  await expect(sw).toBeVisible()
  await ui('setWorkspace', 'design')

  // a narrow model area (an output docked beside the model): no room for the two words, so one named button with an
  // icon stands for the switch, pressed while the look is realistic
  const barWidth = (px: number | null) => page.evaluate((w) => {
    const bar = document.querySelector('[data-testid="look"]')!.parentElement as HTMLElement
    bar.style.width = w === null ? '' : `${w}px`
  }, px)
  const toggle = page.getByTestId('look-toggle')
  await expect(toggle).toBeHidden()
  await barWidth(520)
  await expect(sw).toBeHidden()
  await expect(toggle).toBeVisible()
  await expect(toggle).toHaveAccessibleName('Realistisch')
  await expect(toggle).toHaveAttribute('aria-pressed', 'false')
  // it needs 28 px of the bar: the room a 360 px wide model area has left beside the tabs
  const room = await page.getByTestId('look').evaluate((el) => { const b = el.querySelector('[data-testid="look-toggle"]')!.getBoundingClientRect(); return b.right - el.getBoundingClientRect().left })
  expect(room).toBeLessThanOrEqual(28)
  await toggle.click()
  await expect(toggle).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByTestId('realistic-controls')).toHaveAttribute('data-ready', 'true', { timeout: 120_000 })
  await toggle.click()
  await expect(toggle).toHaveAttribute('aria-pressed', 'false')
  await expect(page.getByTestId('realistic-controls')).toHaveCount(0)
  await barWidth(null)
  await expect(sw).toBeVisible()
  await expect(toggle).toBeHidden()

  await lookFrom(page, [3900, 1900, 3600], [1500, 800, 300])
  const camera = await cameraOf(page)
  const project = await projectJson(page)
  const undo = await undoState(page)
  const dirty = await page.evaluate(() => { const s = window.__projectStore.getState(); return s.project !== s.savedProject })

  await chooseRealistic(page)
  await expect(page.getByTestId('look-realistic')).toHaveAttribute('aria-pressed', 'true')
  expect(await cameraOf(page), 'the same camera in the realistic look').toEqual(camera)
  expect(await projectJson(page)).toBe(project)
  // it is a look, never a check: the view says so itself
  await expect(page.getByTestId('realistic-view-only')).toHaveText('Nur Ansicht, nichts geprüft')

  // the camera turns in the realistic look as in the working one (a right drag), and the working look takes it over
  const box = (await page.locator('[data-canvas-area] canvas').boundingBox())!
  await page.mouse.move(box.x + box.width * 0.75, box.y + box.height * 0.3)
  await page.mouse.down({ button: 'right' })
  await page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.36, { steps: 6 })
  await page.mouse.up({ button: 'right' })
  const turned = await cameraOf(page)
  expect(turned.position).not.toEqual(camera.position)

  await page.getByTestId('look-working').click()
  await expect(page.getByTestId('realistic-controls')).toHaveCount(0)
  expect(await cameraOf(page), 'the same camera back in the working look').toEqual(turned)
  expect(await projectJson(page), 'not a byte of the project changed').toBe(project)
  expect(await undoState(page)).toEqual(undo)
  expect(await page.evaluate(() => { const s = window.__projectStore.getState(); return s.project !== s.savedProject })).toBe(dirty)

  // the setting holds while another view is shown, and the assembly workspace never draws it
  await page.getByTestId('look-realistic').click()
  await expect(page.getByTestId('realistic-controls')).toBeVisible()
  await ui('setActiveView', 'front')
  await expect(page.getByTestId('realistic-controls')).toHaveCount(0)
  await ui('setActiveView', '3d')
  await expect(page.getByTestId('realistic-controls')).toBeVisible()
  await ui('setWorkspace', 'assembly')
  await expect(page.getByTestId('realistic-controls')).toHaveCount(0)
  expect((await sceneOf(page)).meshes.some((m) => m.realistic)).toBe(false)
  expect(errors).toEqual([])
})

test('the realistic look draws the parts that count and nothing of the working view; a click on a part goes back', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await bootWithSample(page)
  // a second assembly that does not count (unticked), and a part the eye hides
  // and a wall known only by its surface: the working look labels its open values
  const open = { status: 'open' }
  const wallRight = { id: 'wall-right', kind: 'wall', name: 'Wand rechts', facing: '-x', position: { x: m(3600), y: m(0), z: m(0) }, width: open, height: open, depth: open }
  const project = kitchenProject({ room: [...KITCHEN_ROOM, wallRight] })
  project.assemblies.push({ id: 'variante', name: 'Variante', visible: false, joints: [], boards: [{ ...KITCHEN_BOARDS[0], id: 'variant-plinth', name: 'Sockel Variante' }] } as any)
  await openIn3d(page, project)
  await lookFrom(page, [3900, 1900, 3600], [1500, 800, 300])
  await page.evaluate(() => {
    const ui = window.__uiStore.getState()
    ui.setPartsHidden(['glass-shelf'], true)
    ui.selectBoard('zeile', 'door-1')
    if (!ui.showJointMarkers) ui.toggleJointMarkers()
    if (!ui.showAssemblyDims) ui.toggleAssemblyDims()
  })

  // the working look: grid, gizmo, lines, labels, the glow of the selected part, the room as planning planes
  await expect.poll(async () => (await sceneOf(page)).kinds.TransformControlsGizmo ?? 0).toBeGreaterThan(0)
  const working = await sceneOf(page)
  expect(working.kinds.LineSegments).toBeGreaterThan(0)
  expect(working.overlays, 'labels over the working view').toBeGreaterThan(0)
  await expect(page.getByTestId('room-open-label')).toHaveCount(1)
  expect(working.meshes.find((m) => m.name === 'door-1')!.emissive).toBeGreaterThan(0)
  expect(working.meshes.filter((m) => !m.opaque).length, 'see-through planes of the room').toBeGreaterThan(0)
  expect(working.toneMapping).toBe(0)
  expect(working.shadows).toBe(false)

  await chooseRealistic(page)
  const real = await sceneOf(page)
  // only meshes, groups and the main light: no line, no grid, no gizmo, no sprite
  expect(Object.keys(real.kinds).sort()).toEqual(['DirectionalLight', 'Group', 'Mesh', 'Object3D', 'Scene'])
  expect(real.overlays, 'no label over the realistic look').toBe(0)
  await expect(page.getByTestId('room-open-label')).toHaveCount(0)
  // every mesh is a part or a piece of the room; the parts are exactly those that count and the eye does not hide
  const parts = real.meshes.filter((m) => m.realistic).map((m) => m.name).sort()
  expect(parts).toEqual(KITCHEN_BOARDS.map((b) => b.id).filter((id) => id !== 'glass-shelf').sort())
  expect(real.meshes.filter((m) => !m.realistic).every((m) => /^realistic-(room:|floor$)/.test(m.name))).toBe(true)
  // no glow, no state colour: nothing shines by itself, and the selection is let go
  expect(Math.max(...real.meshes.map((m) => m.emissive))).toBe(0)
  expect(await page.evaluate(() => window.__uiStore.getState().selectedBoardIds)).toEqual([])
  // lit as a room: tone mapping, shadows, light from all round
  expect(real.toneMapping).not.toBe(0)
  expect(real.environment).toBe(true)
  // shadows, unless this machine draws so slowly that the look gave them up (it says so then: spec 307)
  if (Number(await page.getByTestId('realistic-controls').getAttribute('data-tier')) < 5) expect((await sceneOf(page)).shadows).toBe(true)

  // for looking: a click on a part selects it, and selecting goes back to the working look
  const at = await projectToCanvas(page, { x: 2450, y: 480, z: 599 })
  await page.mouse.click(at.x, at.y)
  await expect(page.getByTestId('look-working')).toHaveAttribute('aria-pressed', 'true')
  expect(await page.evaluate(() => window.__uiStore.getState().selectedBoardIds)).toEqual(['door-3'])
  await expect(page.getByTestId('realistic-controls')).toHaveCount(0)
  await expect.poll(async () => (await sceneOf(page)).meshes.find((m) => m.name === 'door-3')?.emissive ?? 0).toBeGreaterThan(0)
  expect(errors).toEqual([])
})

test('a material without a look is drawn in neutral grey and named in the view', async ({ page }) => {
  await bootWithSample(page)
  const boards = [
    ...KITCHEN_BOARDS.filter((b) => b.id !== 'door-1' && b.id !== 'door-2'),
    { ...KITCHEN_BOARDS.find((b) => b.id === 'door-1')!, materialId: 'terrazzo-platte' },
    { ...KITCHEN_BOARDS.find((b) => b.id === 'door-2')!, materialId: 'gibt-es-nicht' }
  ]
  await openIn3d(page, kitchenProject({
    boards,
    customMaterials: [
      // names a look this build does not know (a newer build's): kept, and no look here
      { id: 'terrazzo-platte', name: 'Terrazzoplatte', nameEn: 'Terrazzo slab', category: 'stone', density: 2400, eModul: 30000, bendingStrength: 10, defaultThickness: [20], color: '#aa3322', grain: false, look: 'terrazzo' },
      // names one this build knows: drawn with it, in its own colour
      { id: 'nuss', name: 'Nussbaum furniert', nameEn: 'Walnut veneer', category: 'panel', density: 650, eModul: 9000, bendingStrength: 30, defaultThickness: [19], color: '#6b4a32', grain: true, look: 'oakVeneer' }
    ]
  }))
  await page.evaluate(() => window.__projectStore.getState().updateBoard('zeile', 'drawer-front', { materialId: 'nuss' }))
  await lookFrom(page, [1800, 1100, 2600], [900, 500, 500])
  await chooseRealistic(page)
  const note = page.getByTestId('realistic-note-no-look')
  await expect(note).toHaveText('Ohne Aussehen, grau gezeichnet: Terrazzoplatte, Werkstoff „gibt-es-nicht“ (nicht im Projekt)')
  const looks = await page.evaluate(() => {
    const r = window.__r3f as any
    const of = (name: string) => r.scene.getObjectByName(name).material.map((m: any) => ({ look: m.userData.look, color: m.userData.color, pattern: m.userData.pattern }))
    return { terrazzo: of('door-1'), missing: of('door-2'), named: of('drawer-front') }
  })
  for (const m of [...looks.terrazzo, ...looks.missing]) expect(m).toEqual({ look: null, color: '#9a9a9a', pattern: 'plain' })
  expect(looks.named.some((m: any) => m.look === 'oakVeneer' && m.color === '#6b4a32' && m.pattern === 'wood')).toBe(true)
  // the picture shows it: grey where the doors are, neither the material's red nor wood
  const png = decodePng(new Uint8Array(await page.screenshot()))
  const door = await projectToCanvas(page, { x: 500, y: 480, z: 600 })
  const k = (Math.round(door.y) * png.width + Math.round(door.x)) * 4
  const [r, g, b] = [png.rgba[k], png.rgba[k + 1], png.rgba[k + 2]]
  expect(Math.max(r, g, b) - Math.min(r, g, b), `grey at the door: ${r}, ${g}, ${b}`).toBeLessThan(24)
  expect(r).toBeGreaterThan(60)

  // every material has a look again: the note goes
  await page.evaluate(() => {
    const s = window.__projectStore.getState()
    s.updateBoard('zeile', 'door-1', { materialId: 'eiche' })
    s.updateBoard('zeile', 'door-2', { materialId: 'eiche' })
  })
  await expect(note).toHaveCount(0)
})

test('a project without any new field looks in the working look after the realistic one exactly as before', async ({ page }) => {
  await bootWithSample(page)
  // the sample project of the welcome screen: an old file in every sense, no look, no finish
  await page.evaluate(() => { window.__uiStore.getState().setActiveView('3d'); window.__uiStore.getState().triggerFitView() })
  await page.waitForFunction(() => (window.__r3f.camera as any).isPerspectiveCamera)
  await cameraAtRest(page)
  const signature = () => page.evaluate(() => {
    const r = window.__r3f as any
    const out: string[] = []
    r.scene.traverse((o: any) => {
      const mats = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : []
      out.push([o.type, o.name, o.visible, o.castShadow, o.receiveShadow, ...mats.map((m: any) => `${m.type}:${m.color?.getHexString?.() ?? ''}:${m.opacity}:${m.transparent}`)].join('|'))
    })
    return { objects: out, toneMapping: r.gl.toneMapping, exposure: r.gl.toneMappingExposure, shadows: r.gl.shadowMap.enabled, background: r.scene.background, environment: r.scene.environment, fog: r.scene.fog }
  })
  const project = await projectJson(page)
  const before = await signature()
  const canvas = page.locator('[data-canvas-area] canvas')
  const shotBefore = decodePng(new Uint8Array(await canvas.screenshot()))

  await chooseRealistic(page)
  const shotRealistic = decodePng(new Uint8Array(await canvas.screenshot()))
  await page.getByTestId('look-working').click()
  await expect(page.getByTestId('realistic-controls')).toHaveCount(0)
  await page.waitForTimeout(400)

  expect(await signature(), 'the working scene and the renderer as before').toEqual(before)
  expect(await projectJson(page)).toBe(project)
  const shotAfter = decodePng(new Uint8Array(await canvas.screenshot()))
  const differ = (a: typeof shotBefore, b: typeof shotBefore): number => {
    let n = 0
    for (let i = 0; i < a.rgba.length; i += 4) if (Math.abs(a.rgba[i] - b.rgba[i]) + Math.abs(a.rgba[i + 1] - b.rgba[i + 1]) + Math.abs(a.rgba[i + 2] - b.rgba[i + 2]) > 12) n++
    return n / (a.rgba.length / 4)
  }
  expect(shotAfter.width).toBe(shotBefore.width)
  expect(differ(shotBefore, shotAfter), 'the working view is drawn as before, pixel for pixel').toBeLessThan(0.001)
  expect(differ(shotBefore, shotRealistic), 'and the realistic look is another picture').toBeGreaterThan(0.2)
})
