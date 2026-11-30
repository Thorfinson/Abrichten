import { test, expect, type Page } from '@playwright/test'
import { bootWithSample } from './helpers'
import { m } from './room-fixture'
import { kitchenProject, KITCHEN_ROOM } from './realistic-fixture'
import { chooseRealistic, decodePng, inPicture, lookFrom, openIn3d, region, savePicture } from './realistic-helpers'

/**
 * The room, the light and the picture of the realistic look (spec 12, decisions 0372 and 0373; acceptance 6 and 7),
 * on an invented kitchen run in the corner of a room:
 *  - with a room its walls and floor are closed, matt surfaces in the realistic look and stay the see-through planning
 *    planes in the working look; a wall seen from behind is not drawn; what is on the wall is a simple body; without a
 *    floor in the model the piece stands on a plain floor; an element with an open value is left out and counted;
 *  - "Save picture" gives a PNG of exactly the chosen size, with the project's name and the line "View only, nothing
 *    checked" under it and in the file, and the draft mark while the project is not released; the desktop app's
 *    export path gets the same bytes;
 *  - the light settings give different pictures: evening light is darker and warmer than daylight;
 *  - lowered quality is said in the view, and a saved picture is still drawn in full.
 */
test.setTimeout(480_000)

/** The room's objects in the scene of the 3D view, by name: the realistic look's meshes, and the working look's
 *  planning planes (a group per element, its fill the first mesh in it) */
const roomOf = (page: Page) => page.evaluate(() => {
  const r = window.__r3f as any
  const out: Record<string, { visible: boolean; transparent: boolean; opacity: number; depthWrite: boolean; geometry: string; closed: boolean; receives: boolean; casts: boolean; box: number[] }> = {}
  r.scene.traverse((o: any) => {
    const realistic = o.isMesh && /^realistic-(room:|floor$)/.test(o.name)
    const working = !o.isMesh && /^room:/.test(o.name)
    if (!realistic && !working) return
    const mesh = realistic ? o : o.children.find((c: any) => c.isMesh)
    if (!mesh) return
    const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material
    const b = new r.THREE.Box3().setFromObject(mesh)
    out[o.name] = {
      visible: mesh.visible, transparent: mat.transparent, opacity: mat.opacity, depthWrite: mat.depthWrite, geometry: mesh.geometry.type,
      closed: mesh.userData.closed === true, receives: mesh.receiveShadow, casts: mesh.castShadow,
      // whole millimetres; a zero is a zero, whatever its sign
      box: [...b.min.toArray(), ...b.max.toArray()].map((v) => Math.round(v) || 0)
    }
  })
  return out
})

test('with a room its walls and floor are closed surfaces in the realistic look, planning planes in the working look', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await bootWithSample(page)
  await openIn3d(page, kitchenProject())
  await lookFrom(page, [3900, 1900, 3600], [1500, 800, 300])

  // the working look: see-through planes that write no depth, to plan against
  const working = await roomOf(page)
  for (const name of ['room:wall-back', 'room:wall-left', 'room:floor']) {
    expect(working[name], name).toBeTruthy()
    expect(working[name].transparent, name).toBe(true)
    expect(working[name].opacity, name).toBeLessThan(0.2)
    expect(working[name].depthWrite, name).toBe(false)
  }

  await chooseRealistic(page)
  const room = await roomOf(page)
  expect(Object.keys(room).sort()).toEqual(KITCHEN_ROOM.map((e) => `realistic-room:${e.id}`).sort())
  for (const id of ['wall-back', 'wall-left', 'floor']) {
    const s = room[`realistic-room:${id}`]
    expect(s.closed && !s.transparent && s.opacity === 1 && s.depthWrite, `${id} is a closed surface`).toBe(true)
    expect(s.receives, `${id} takes the shadows`).toBe(true)
    expect(s.casts, `${id} casts none: the light comes through a window the model does not hold`).toBe(false)
    expect(s.visible).toBe(true)
  }
  // the element's own box, as the model holds it
  expect(room['realistic-room:wall-back'].box).toEqual([-100, 0, -100, 3600, 2500, 0])
  expect(room['realistic-room:floor'].box).toEqual([-100, -60, -100, 3600, 0, 2600])
  // simple bodies: a socket and a skirting board are boxes, a valve and a pipe are round
  expect(room['realistic-room:socket'].geometry).toBe('BoxGeometry')
  expect(room['realistic-room:skirting'].geometry).toBe('BoxGeometry')
  expect(room['realistic-room:valve'].geometry).toBe('CylinderGeometry')
  expect(room['realistic-room:pipe'].geometry).toBe('CylinderGeometry')
  expect(room['realistic-room:pipe'].box).toEqual([3050, 0, 0, 3110, 2500, 60])
  // the model has a floor: no plain one under it
  expect(room['realistic-floor']).toBeUndefined()

  // a wall seen from behind is not drawn (the working look's rule), so the room never hides the piece
  await lookFrom(page, [1500, 1500, -4000], [1500, 800, 300])
  await expect.poll(async () => (await roomOf(page))['realistic-room:wall-back'].visible).toBe(false)
  expect((await roomOf(page))['realistic-room:wall-left'].visible).toBe(true)
  await lookFrom(page, [3900, 1900, 3600], [1500, 800, 300])
  await expect.poll(async () => (await roomOf(page))['realistic-room:wall-back'].visible).toBe(true)

  // back in the working look the planning planes are there again
  await page.getByTestId('look-working').click()
  await expect.poll(async () => Object.keys(await roomOf(page)).filter((n) => n.startsWith('room:')).length).toBeGreaterThan(2)
  expect((await roomOf(page))['room:wall-back'].transparent).toBe(true)
  expect(errors).toEqual([])
})

test('without a floor in the model the piece stands on a plain floor; an element with an open value is left out and counted', async ({ page }) => {
  await bootWithSample(page)
  // no room at all
  await openIn3d(page, kitchenProject({ room: null }))
  await lookFrom(page, [3600, 1700, 3300], [1500, 700, 300])
  await chooseRealistic(page)
  let room = await roomOf(page)
  expect(Object.keys(room)).toEqual(['realistic-floor'])
  expect(room['realistic-floor'].closed && !room['realistic-floor'].transparent && room['realistic-floor'].receives).toBe(true)
  expect(room['realistic-floor'].box[4], 'the plain floor lies where the piece stands').toBe(0)
  await expect(page.getByTestId('realistic-note-room')).toHaveCount(0)

  // walls without a floor: the walls of the model, and the plain floor
  const walls = KITCHEN_ROOM.filter((e) => e.kind === 'wall')
  // a valve whose place on the wall is not measured yet: nothing to draw, and the view says how many are left out
  const open = { id: 'valve-open', kind: 'valve', name: 'Ventil', facing: '+z', position: { x: { status: 'open' }, y: m(500), z: m(0) }, width: m(40), height: m(40), depth: m(60) }
  await page.evaluate((p) => window.__projectStore.getState().loadProject(p), kitchenProject({ room: [...walls, open] }))
  await expect.poll(async () => Object.keys(await roomOf(page)).sort()).toEqual(['realistic-floor', 'realistic-room:wall-back', 'realistic-room:wall-left'])
  await expect(page.getByTestId('realistic-note-room')).toHaveText('1 Raumelement mit offenem Wert ist nicht gezeichnet')

  // the room switched off (its light in the HUD): the piece alone on the plain floor
  await page.evaluate(() => window.__uiStore.getState().toggleRoom())
  await expect.poll(async () => Object.keys(await roomOf(page))).toEqual(['realistic-floor'])
  room = await roomOf(page)
  expect(room['realistic-floor'].visible).toBe(true)
  await page.evaluate(() => window.__uiStore.getState().toggleRoom())
})

test('"Save picture" gives a PNG of the chosen size with the line that it is a view only, and the draft mark until released', async ({ page }, info) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await bootWithSample(page)
  await openIn3d(page, kitchenProject())
  await lookFrom(page, [3900, 1900, 3600], [1500, 800, 300])
  await chooseRealistic(page)
  const camera = await page.evaluate(() => (window.__r3f.camera as any).aspect)

  // the sizes offered, the first chosen
  await expect(page.getByTestId('picture-size').locator('option')).toHaveText(['1920 × 1080 px', '2560 × 1440 px', '3840 × 2160 px', '2000 × 2000 px', '1280 × 720 px'])
  const draft = await savePicture(page, 'small', info.outputPath('draft.png'))
  expect(draft.fileName).toBe('Musterküche_Ansicht_Entwurf.png')
  expect([draft.width, draft.height]).toEqual([1280, 720])
  // the file says what it is
  expect(draft.words.Title).toBe('Musterküche')
  expect(draft.words.Description).toBe('Nur Ansicht, nichts geprüft · Entwurf – nicht freigegeben')
  // under the picture: a white band with the name and the line in dark at the left, the draft mark in its red at the right
  const band = 32
  const count = (p: typeof draft, x0: number, x1: number, is: (r: number, g: number, b: number) => boolean): number => {
    let n = 0
    for (let y = p.height - band; y < p.height; y++) for (let x = x0; x < x1; x++) { const k = (y * p.width + x) * 4; if (is(p.rgba[k], p.rgba[k + 1], p.rgba[k + 2])) n++ }
    return n
  }
  const white = (r: number, g: number, b: number) => r > 245 && g > 245 && b > 245
  const dark = (r: number, g: number, b: number) => r < 110 && g < 110 && b < 120
  const red = (r: number, g: number, b: number) => r > 150 && g < 90 && b < 90
  expect(count(draft, 0, draft.width, white) / (draft.width * band), 'the band is white').toBeGreaterThan(0.85)
  expect(count(draft, 0, draft.width / 2, dark), 'the name and the line, at the left').toBeGreaterThan(150)
  expect(count(draft, draft.width / 2, draft.width, red), 'the draft mark, at the right').toBeGreaterThan(60)
  expect(count(draft, 0, draft.width / 2, red)).toBe(0)
  // above it the picture: the room and the piece, not an empty sheet — an oak door where the door is
  const at = await inPicture(page, [500, 480, 600], 1280, 720 - band)
  const oak = region(draft, at.x - 12, at.y - 30, at.x + 12, at.y + 30)
  expect(oak.r > oak.g && oak.g > oak.b && oak.r - oak.b > 40, `wood where the door is: ${JSON.stringify(oak)}`).toBe(true)
  expect(region(draft, 0, 0, 1280, 720 - band).spread).toBeGreaterThan(20)
  // the camera of the view is as it was
  expect(await page.evaluate(() => (window.__r3f.camera as any).aspect)).toBe(camera)
  await expect(page.getByTestId('save-picture')).toBeEnabled()

  // released: another size, no draft mark, the line stays
  await page.evaluate(() => window.__projectStore.getState().setReleased(true))
  const released = await savePicture(page, 'square', info.outputPath('released.png'))
  expect(released.fileName).toBe('Musterküche_Ansicht.png')
  expect([released.width, released.height]).toEqual([2000, 2000])
  expect(released.words.Description).toBe('Nur Ansicht, nichts geprüft')
  const band2 = 90
  let reds = 0, darks = 0
  for (let y = released.height - band2; y < released.height; y++) for (let x = 0; x < released.width; x++) {
    const k = (y * released.width + x) * 4
    if (red(released.rgba[k], released.rgba[k + 1], released.rgba[k + 2])) reds++
    if (x < released.width / 2 && dark(released.rgba[k], released.rgba[k + 1], released.rgba[k + 2])) darks++
  }
  expect(reds, 'no draft mark once released').toBe(0)
  expect(darks).toBeGreaterThan(600)

  // the desktop app: the same bytes go to its export path, with the file's name (services/exportFile.ts)
  await page.evaluate(() => {
    (window as any).electronAPI = { fileExport: async (content: unknown, name: string) => { (window as any).__exported = { name, bytes: content instanceof Uint8Array ? Array.from(content.subarray(0, 8)) : null, length: (content as Uint8Array).length }; return `C:/x/${name}` } }
  })
  await page.getByTestId('picture-size').selectOption('small')
  await page.getByTestId('save-picture').click()
  await expect.poll(() => page.evaluate(() => (window as any).__exported?.name)).toBe('Musterküche_Ansicht.png')
  const exported = await page.evaluate(() => (window as any).__exported)
  expect(exported.bytes, 'a PNG as bytes').toEqual([137, 80, 78, 71, 13, 10, 26, 10])
  expect(exported.length).toBeGreaterThan(10_000)
  expect(errors).toEqual([])
})

test('the light settings give different pictures, and lowered quality is said while a saved picture stays full', async ({ page }, info) => {
  await bootWithSample(page)
  await openIn3d(page, kitchenProject())
  await lookFrom(page, [3900, 1900, 3600], [1500, 800, 300])
  await chooseRealistic(page)
  const light = page.getByTestId('realistic-light')
  await expect(light.locator('option')).toHaveText(['Tageslicht von links', 'Tageslicht von rechts', 'Tageslicht von vorn', 'Abendlicht'])
  await expect(light).toHaveValue('dayLeft')
  /** A small picture of the scene as it is now, drawn in full */
  const shot = (name: string) => savePicture(page, 'small', info.outputPath(`${name}.png`))
  const band = 32
  // the floor right of the run, where its shadow falls with the light from the left; the floor in front, lit either way
  const right = await inPicture(page, [3000, 0, 200], 1280, 720 - band)
  const front = await inPicture(page, [1500, 0, 1800], 1280, 720 - band)
  const wall = await inPicture(page, [2000, 2000, 0], 1280, 720 - band)

  const dayLeft = await shot('light-day-left')
  await light.selectOption('dayRight')
  const dayRight = await shot('light-day-right')
  await light.selectOption('evening')
  const evening = await shot('light-evening')
  const floorAt = (p: typeof dayLeft, at: { x: number; y: number }) => region(p, at.x - 10, at.y - 6, at.x + 10, at.y + 6)
  // light from the left throws the run's shadow to the right of it; from the right that floor is lit
  expect(floorAt(dayLeft, right).light, 'in the shadow with the light from the left').toBeLessThan(floorAt(dayRight, right).light - 15)
  // the floor in front is lit either way, about alike
  expect(Math.abs(floorAt(dayLeft, front).light - floorAt(dayRight, front).light)).toBeLessThan(25)
  // evening: darker, and warmer on the wall
  const dayWall = region(dayLeft, wall.x - 15, wall.y - 15, wall.x + 15, wall.y + 15)
  const eveWall = region(evening, wall.x - 15, wall.y - 15, wall.x + 15, wall.y + 15)
  expect(region(evening, 0, 0, 1280, 720 - band).light).toBeLessThan(region(dayLeft, 0, 0, 1280, 720 - band).light - 10)
  expect(eveWall.r / eveWall.b, 'warmer').toBeGreaterThan(dayWall.r / dayWall.b + 0.05)
  await light.selectOption('dayLeft')

  // lowered quality is said, in the order it is given up; a picture is still drawn in full
  const controls = page.getByTestId('realistic-controls')
  const tier = Number(await controls.getAttribute('data-tier'))
  const note = page.getByTestId('realistic-note-quality')
  if (tier === 0) await expect(note, 'the full look says nothing').toHaveCount(0)
  else await expect(note).toBeVisible()
  const sun = () => page.evaluate(() => {
    const r = window.__r3f as any
    let s: any = null
    r.scene.traverse((o: any) => { if (o.isDirectionalLight) s = o })
    return { casts: s.castShadow, map: s.shadow.mapSize.x, enabled: r.gl.shadowMap.enabled }
  })
  // the first step, as a machine a little too slow takes it (one that is slower still has passed it by itself)
  if (tier <= 1) {
    await page.evaluate(() => (window as any).__realistic.lower(1))
    await expect(controls).toHaveAttribute('data-tier', '1')
    await expect(note).toHaveText('Einfacher gezeichnet, damit die Ansicht auf diesem Rechner flüssig bleibt: gröbere Schatten. Ein gespeichertes Bild wird vollständig gezeichnet.')
    await expect.poll(async () => (await sun()).map).toBe(2048)
  }
  await page.evaluate(() => (window as any).__realistic.lower(99))
  await expect(note).toContainText('keine Schatten, keine Abdunklung, wo Teile aufeinandertreffen, geringere Auflösung')
  await expect.poll(async () => (await sun()).casts).toBe(false)
  // the view without shadows; the saved picture with them, as the first one
  const screen = decodePng(new Uint8Array(await page.locator('[data-canvas-area] canvas').screenshot()))
  expect(screen.width).toBeGreaterThan(0)
  const full = await shot('lowest-tier-picture')
  expect(floorAt(full, right).light, 'the picture has its shadows').toBeLessThan(floorAt(dayRight, right).light - 15)
  expect(Math.abs(floorAt(full, right).light - floorAt(dayLeft, right).light)).toBeLessThan(6)
  // and the view is back at its own quality afterwards
  expect((await sun()).casts).toBe(false)
  // it does not rise again by itself, and choosing the look again starts where this machine stood
  await page.getByTestId('look-working').click()
  await chooseRealistic(page)
  await expect(controls).toHaveAttribute('data-tier', '5')
})
