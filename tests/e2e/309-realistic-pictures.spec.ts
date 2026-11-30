import { test, expect, type Page } from '@playwright/test'
import { bootWithSample } from './helpers'
import { kitchenProject } from './realistic-fixture'
import { chooseRealistic, inPicture, lookFrom, openIn3d, region, savePicture, type Picture } from './realistic-helpers'

/**
 * Pictures of the realistic look, judged by what is drawn (spec 12; acceptance 4 and 5 in pixels, and the faults a
 * picture of a piece can have): an invented kitchen run of wood, plywood, stone and steel in the corner of a room, and
 * a row of sample boards. Each picture is saved with "Save picture" — drawn in full, also by a software renderer — and
 * read back as pixels:
 *  - every material as itself: oak warm and wood-coloured, granite a speckled grey, steel grey, paint in the part's
 *    colour, the appliance's front dark; no part black, no part washed out to white;
 *  - shadows that touch what casts them: dark on the floor right beside the run, light further out, and the same
 *    floor lit when the light comes from the other side;
 *  - the grain along the part: on a board whose grain runs along its width the picture changes down the board, not
 *    along it; turned, it is the other way round;
 *  - raw, oiled and painted are three surfaces; a banded edge is even where an edge without a band shows its plies.
 * The pictures stay in the test's output folder, to be looked at.
 */
test.setTimeout(600_000)

const SIZE = { width: 1280, height: 720, band: 32 }

/** How much a picture changes from pixel to pixel across a rectangle: along the rows, and down the columns */
function change(p: Picture, x0: number, y0: number, x1: number, y1: number): { along: number; down: number } {
  const light = (x: number, y: number): number => { const k = (y * p.width + x) * 4; return 0.2126 * p.rgba[k] + 0.7152 * p.rgba[k + 1] + 0.0722 * p.rgba[k + 2] }
  let along = 0, down = 0, n = 0
  for (let y = Math.round(y0); y < Math.round(y1) - 2; y++) {
    for (let x = Math.round(x0); x < Math.round(x1) - 2; x++) {
      // two pixels apart: beyond what smoothing an edge blurs
      along += Math.abs(light(x + 2, y) - light(x, y))
      down += Math.abs(light(x, y + 2) - light(x, y))
      n++
    }
  }
  return { along: along / n, down: down / n }
}

const at = (page: Page, world: [number, number, number]) => inPicture(page, world, SIZE.width, SIZE.height - SIZE.band)
/** The mean colour round a point of the room in a picture */
async function colourAt(page: Page, p: Picture, world: [number, number, number], half = 8) {
  const c = await at(page, world)
  return region(p, c.x - half, c.y - half, c.x + half, c.y + half)
}

test('the kitchen in its room: every material as itself, nothing black or washed out, shadows that touch the piece', async ({ page }, info) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await bootWithSample(page)
  await openIn3d(page, kitchenProject())
  await lookFrom(page, [3900, 1900, 3600], [1500, 800, 300])
  await chooseRealistic(page)
  const day = await savePicture(page, 'small', info.outputPath('kitchen-day-left.png'))

  // oak, oiled: warm, wood-coloured
  const oak = await colourAt(page, day, [500, 480, 600])
  expect(oak.r > oak.g && oak.g > oak.b && oak.r - oak.b > 45, `oak door: ${JSON.stringify(oak)}`).toBe(true)
  expect(oak.light).toBeGreaterThan(70)
  expect(oak.light).toBeLessThan(215)
  // granite: a grey, neither warm nor cold, with its crystals
  const granite = await colourAt(page, day, [1400, 890, 420], 10)
  expect(Math.abs(granite.r - granite.b), `granite: ${JSON.stringify(granite)}`).toBeLessThan(22)
  expect(granite.light).toBeGreaterThan(60)
  expect(granite.light).toBeLessThan(210)
  expect(granite.spread, 'speckled, not a flat grey').toBeGreaterThan(2)
  // paint: the part's own colour, a grey blue
  const paint = await colourAt(page, day, [2450, 480, 599])
  expect(paint.b > paint.r + 12, `painted door: ${JSON.stringify(paint)}`).toBe(true)
  // the appliance's front: dark glass
  const oven = await colourAt(page, day, [1410, 560, 598])
  expect(oven.light, `oven front: ${JSON.stringify(oven)}`).toBeLessThan(70)
  // the wall behind: light and matt, not burnt out
  const wall = await colourAt(page, day, [2000, 2000, 0], 14)
  expect(wall.light).toBeGreaterThan(165)
  expect(wall.light, 'the wall keeps its tone').toBeLessThan(250)
  expect(wall.spread, 'a closed, even surface').toBeLessThan(4)
  // no part is black: the marble slab, the beech board, the plywood side seen from the right, the plinth
  for (const [name, w] of [['marble', [730, 910, 330]], ['beech', [2090, 922, 340]], ['plywood side', [2700, 500, 300]], ['plinth', [1500, 50, 518]], ['oak shelf', [950, 1480, 125]]] as const) {
    const c = await colourAt(page, day, [...w] as [number, number, number], 4)
    expect(c.light, `${name} is not black: ${JSON.stringify(c)}`).toBeGreaterThan(35)
  }
  const marble = await colourAt(page, day, [730, 910, 330], 4)
  expect(marble.light, 'marble is light').toBeGreaterThan(170)

  // the run's shadow lies on the floor right beside it and ends further out; the floor in front is lit
  const beside = await colourAt(page, day, [2790, 0, 250])
  const further = await colourAt(page, day, [3000, 0, 200])
  const lit = await colourAt(page, day, [1500, 0, 1800])
  expect(beside.light, 'the shadow touches the piece').toBeLessThan(lit.light - 25)
  expect(further.light).toBeLessThan(lit.light - 20)
  const out = await colourAt(page, day, [3350, 0, 1500])
  expect(Math.abs(out.light - lit.light), 'and ends: the floor beyond is as light as the floor in front').toBeLessThan(18)

  // from the other side that floor is lit, and the shadow falls to the left
  await page.getByTestId('realistic-light').selectOption('dayRight')
  const other = await savePicture(page, 'small', info.outputPath('kitchen-day-right.png'))
  expect((await colourAt(page, other, [3000, 0, 200])).light).toBeGreaterThan(further.light + 20)
  await page.getByTestId('realistic-light').selectOption('evening')
  const evening = await savePicture(page, 'small', info.outputPath('kitchen-evening.png'))
  const eveningOak = await colourAt(page, evening, [500, 480, 600])
  expect(eveningOak.r > eveningOak.b + 30, 'still oak in evening light').toBe(true)
  expect(errors).toEqual([])
})

test('close up: the worktop, the fronts and the open carcass', async ({ page }, info) => {
  await bootWithSample(page)
  await openIn3d(page, kitchenProject())
  await lookFrom(page, [1250, 800, 1650], [760, 500, 580])
  await chooseRealistic(page)
  const doors = await savePicture(page, 'small', info.outputPath('close-doors.png'))
  // the doors' grain stands upright: the picture changes along the rows, across the grain, more than down it
  const c = await at(page, [500, 480, 600])
  const grain = change(doors, c.x - 60, c.y - 60, c.x + 60, c.y + 60)
  expect(grain.along, `upright grain on the door: ${JSON.stringify(grain)}`).toBeGreaterThan(grain.down * 1.25)

  await lookFrom(page, [2750, 1300, 1150], [2050, 880, 330])
  const top = await savePicture(page, 'small', info.outputPath('close-worktop.png'))
  expect(top.width).toBe(SIZE.width)
  await lookFrom(page, [2050, 560, 1250], [1900, 420, 400])
  await savePicture(page, 'small', info.outputPath('close-carcass.png'))

  // without a room: the piece on a plain floor that takes its shadow
  await page.evaluate((p) => window.__projectStore.getState().loadProject(p), kitchenProject({ room: null }))
  await lookFrom(page, [3600, 1700, 3300], [1500, 700, 300])
  await page.getByTestId('realistic-light').selectOption('dayLeft')
  const alone = await savePicture(page, 'small', info.outputPath('no-room.png'))
  const floor = await colourAt(page, alone, [1500, 0, 1800])
  const shade = await colourAt(page, alone, [2790, 0, 250])
  expect(shade.light).toBeLessThan(floor.light - 25)
})

/** A row of sample boards standing upright, their faces to the front, and two lying plywood boards seen on their front edge */
function sampleBoards() {
  const upright = (id: string, x: number, extra: Record<string, unknown>) => ({
    id, name: id, width: 400, height: 400, depth: 20, position: { x, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'eiche', color: '#3b6ea5', ...extra
  })
  const lying = (id: string, y: number, extra: Record<string, unknown>) => ({
    id, name: id, width: 400, height: 40, depth: 300, position: { x: 1900, y, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex-birke', color: '#d2b48c', ...extra
  })
  return kitchenProject({
    name: 'Musterbretter', room: null,
    boards: [
      upright('along', 0, { grainDirection: 'width' }),
      upright('upright', 450, { grainDirection: 'height' }),
      upright('oiled', 900, { grainDirection: 'height', finish: { kind: 'oiled' } }),
      upright('painted', 1350, { grainDirection: 'height', finish: { kind: 'painted' } }),
      // E2 of a lying part is its front edge
      lying('banded', 0, { edgeBanding: { e2: true, thickness: 1 } }),
      lying('open', 100, {})
    ]
  })
}

test('the grain follows the part, the finish changes the surface, a banded edge differs from an open one', async ({ page }, info) => {
  await bootWithSample(page)
  await openIn3d(page, sampleBoards())
  await chooseRealistic(page)
  await page.getByTestId('realistic-light').selectOption('dayFront')

  // two oak boards, the grain along the width and turned upright
  await lookFrom(page, [425, 200, 780], [425, 200, 20])
  const grain = await savePicture(page, 'small', info.outputPath('sample-grain.png'))
  const a = await at(page, [200, 200, 20]), b = await at(page, [650, 200, 20])
  const along = change(grain, a.x - 90, a.y - 90, a.x + 90, a.y + 90)
  const upright = change(grain, b.x - 90, b.y - 90, b.x + 90, b.y + 90)
  expect(along.down, `grain along the width: the rings lie across the picture — ${JSON.stringify(along)}`).toBeGreaterThan(along.along * 1.3)
  expect(upright.along, `turned upright: the rings stand — ${JSON.stringify(upright)}`).toBeGreaterThan(upright.down * 1.3)

  // raw, oiled, painted: three surfaces
  await lookFrom(page, [1100, 200, 1350], [1100, 200, 20])
  const finish = await savePicture(page, 'small', info.outputPath('sample-finish.png'))
  const raw = await colourAt(page, finish, [650, 200, 20], 30)
  const oiled = await colourAt(page, finish, [1100, 200, 20], 30)
  const painted = await colourAt(page, finish, [1550, 200, 20], 30)
  expect(oiled.light, `oil deepens the colour: raw ${raw.light.toFixed(0)}, oiled ${oiled.light.toFixed(0)}`).toBeLessThan(raw.light - 8)
  expect(oiled.r > oiled.b + 30, 'oiled oak is still wood').toBe(true)
  expect(painted.b > painted.r + 40, `paint takes the part's colour: ${JSON.stringify(painted)}`).toBe(true)
  expect(painted.spread, 'and hides the grain').toBeLessThan(raw.spread)

  // the front edges of two plywood boards: the band is even, the open edge shows its plies as lines along the edge
  await lookFrom(page, [2100, 70, 760], [2100, 70, 300])
  const edges = await savePicture(page, 'small', info.outputPath('sample-edges.png'))
  const banded = await at(page, [2100, 20, 300]), open = await at(page, [2100, 120, 300])
  const band = change(edges, banded.x - 150, banded.y - 22, banded.x + 150, banded.y + 22)
  const plies = change(edges, open.x - 150, open.y - 22, open.x + 150, open.y + 22)
  expect(plies.down, `plies on the open edge: ${JSON.stringify(plies)} against the band's ${JSON.stringify(band)}`).toBeGreaterThan(band.down * 2.5)
  expect(plies.down, 'the plies lie along the edge').toBeGreaterThan(plies.along * 2)
})
