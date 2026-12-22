// Guards utils/boardFace.ts: one rule for thickness (smallest dimension) and face
// (the other two, in width/height/depth order), used by cost, edge banding, DXF,
// boring and nesting alike.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

registerHooks({
  resolve(spec, ctx, next) {
    try { return next(spec, ctx) } catch (e) {
      if (spec.startsWith('.') && !/\.\w+$/.test(spec)) return next(spec + '.ts', ctx)
      throw e
    }
  }
})
const { boardFace, faceAreaSqm, edgeBandingLengthMm } = await import('../../src/renderer/src/utils/boardFace.ts')
const { exportDxf } = await import('../../src/renderer/src/utils/dxf.ts')
const { systemBoringRows, inferBoringFromHardware } = await import('../../src/renderer/src/services/boring-calc.ts')
const { nestBoards } = await import('../../src/renderer/src/utils/nesting.ts')
const { HINGE_CUP_EDGE_MM, hingePositionsMm } = await import('../../src/renderer/src/data/hardware.ts')

const board = (w, h, d, extra = {}) => ({
  id: 'b', name: 'b', width: w, height: h, depth: d,
  position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 },
  materialId: 'spanplatte', color: '#fff', ...extra
})

test('thickness is the smallest dimension, the face the other two in axis order', () => {
  assert.deepEqual(boardFace(board(18, 720, 300)), { thicknessAxis: 'width', thickness: 18, uAxis: 'height', u: 720, vAxis: 'depth', v: 300 })
  assert.deepEqual(boardFace(board(564, 18, 300)), { thicknessAxis: 'height', thickness: 18, uAxis: 'width', u: 564, vAxis: 'depth', v: 300 })
  assert.deepEqual(boardFace(board(564, 702, 8)), { thicknessAxis: 'depth', thickness: 8, uAxis: 'width', u: 564, vAxis: 'height', v: 702 })
})

test('the default carcass costs the same area that nesting cuts', () => {
  // KorpusPanel defaults: 600 × 720 × 570, 18 mm, grooved 6 mm back, one shelf
  const parts = [
    board(18, 720, 570), board(18, 720, 570),
    board(564, 18, 570), board(564, 18, 570), board(564, 18, 556),
    board(580, 700, 6)
  ].map((b, i) => ({ ...b, id: `p${i}` }))
  const cost = parts.reduce((s, b) => s + faceAreaSqm(b), 0)
  const nest = nestBoards(parts, 2800, 2070, 3, true)
  const placed = nest.groups.flatMap((g) => g.sheets.flatMap((s) => s.placed)).reduce((s, p) => s + p.w * p.h, 0) / 1e6
  assert.ok(Math.abs(cost - placed) < 1e-9, `cost ${cost} vs nesting ${placed}`)
  assert.ok(cost > 2, 'side panels count with their 720 × 570 face')
})

test('edge banding E1 of a side panel runs along its 720 mm height', () => {
  assert.equal(edgeBandingLengthMm(board(18, 720, 300, { edgeBanding: { e1: true } })), 720)
  // lying boards keep the old meaning: E1/E2 = width, E3/E4 = depth
  assert.equal(edgeBandingLengthMm(board(564, 18, 300, { edgeBanding: { e1: true, e3: true } })), 864)
})

test('DXF outline of a side panel is its 720 × 300 face, standing as the shop drawing shows it', () => {
  // laid as drawn: 300 across, 720 up (it used to lie on its raw face axes, 720 across)
  const dxf = exportDxf([board(18, 720, 300)]).split('\n')
  const xs = [], ys = []
  for (let i = 0; i < dxf.length - 1; i += 2) {
    if (dxf[i] === '8' && dxf[i + 1] === 'OUTLINE' && dxf[i - 1] === 'VERTEX') {
      xs.push(Number(dxf[i + 3])); ys.push(Number(dxf[i + 5]))
    }
  }
  assert.equal(Math.max(...xs) - Math.min(...xs), 300)
  assert.equal(Math.max(...ys) - Math.min(...ys), 720)
})

test('32 mm system rows of a side panel stay on its 300 mm face', () => {
  const holes = systemBoringRows(board(18, 720, 300), { spacing: 32, startOffset: 37, sideInset: 37, diameter: 5, depth: 12 })
  assert.deepEqual([...new Set(holes.map((h) => h.x))].sort((a, b) => a - b), [37, 263])
  assert.ok(holes.every((h) => h.y >= 37 && h.y <= 720 - 37))
})

test('a spacing of 0 or a huge board cannot hang the row loop', () => {
  for (const spacing of [0, -5, NaN, 0.0001]) {
    const holes = systemBoringRows(board(18, 720, 300), { spacing, startOffset: 37, sideInset: 37, diameter: 5, depth: 12 })
    assert.ok(holes.length <= 2 * 1000, `spacing ${spacing} gave ${holes.length} holes`)
  }
  const tall = systemBoringRows(board(18, 1e9, 300), { spacing: 32, startOffset: 37, sideInset: 37, diameter: 5, depth: 12 })
  assert.ok(tall.length <= 2 * 1000)
})

test('hinge cups sit at the shared edge distance on the door face', () => {
  // the Ø35 cup's radius 17.5 plus a boring distance of 3–6 mm: 20.5–23.5 (this test used to pin 21.5–23.5)
  assert.ok(HINGE_CUP_EDGE_MM >= 17.5 + 3 && HINGE_CUP_EDGE_MM <= 17.5 + 6)
  const door = board(400, 700, 18, { hardware: [{ hardwareId: 'blum-clip-top-110', quantity: 2 }] })
  const bores = inferBoringFromHardware(door)
  assert.deepEqual(bores.map((b) => b.x), [HINGE_CUP_EDGE_MM, HINGE_CUP_EDGE_MM])
  assert.deepEqual(bores.map((b) => b.y), hingePositionsMm(700, 2))
})

test('a runner is not drilled: its height is not known, and the note says the holes from the front edge (decision 0469)', async () => {
  const { hardwareBoring } = await import('../../src/renderer/src/services/boring-calc.ts')
  const side = board(18, 720, 560, { hardware: [{ hardwareId: 'blum-tandem-500', quantity: 2 }] })
  const { bores, notes } = hardwareBoring(side)
  assert.deepEqual(bores, [], 'no hole at a height nobody stated')
  // 500 runner: front hole 37 from the front, rear hole 37 + 14·32 = 485; one note for the pair
  assert.deepEqual(notes.map((n) => [n.reason, n.fromFrontMm]), [['runnerHeightUnknown', [37, 485]]])
})

test('which side of the drawing is the front of a panel, turned too: a runner is said from there', async () => {
  const { frontSideAsDrawn, hardwareBoring } = await import('../../src/renderer/src/services/boring-calc.ts')
  const runner = { hardware: [{ hardwareId: 'blum-tandem-500', quantity: 1 }] }
  // turned by 180°: its own depth now runs to the wall, the room's front is still +z
  const turned = board(18, 720, 560, { ...runner, rotation: { x: 0, y: 180, z: 0 } })
  assert.equal(frontSideAsDrawn(turned), 'right')
  // a side panel of a cabinet turned 90° (its depth runs left–right in the room): the front is
  // the far end of its own depth (+x here, drawn on the right)
  const sideways = board(18, 720, 560, { ...runner, rotation: { x: 0, y: 90, z: 0 } })
  assert.equal(frontSideAsDrawn(sideways), 'right')
  const otherWay = board(18, 720, 560, { ...runner, rotation: { x: 0, y: -90, z: 0 } })
  assert.equal(frontSideAsDrawn(otherWay), 'left')
  for (const b of [turned, sideways, otherWay]) assert.deepEqual(hardwareBoring(b).notes.map((n) => n.reason), ['runnerHeightUnknown'])
  // a lying part has no front edge in the drawing's width: no runner holes guessed
  assert.equal(frontSideAsDrawn(board(564, 18, 500)), null)
  assert.deepEqual(hardwareBoring(board(564, 18, 500, runner)).notes.map((n) => n.reason), ['runnerNoFront'])
})

test('project hardware gives bores like catalogue hardware; what cannot be placed is a note', async () => {
  const { hardwareBoring } = await import('../../src/renderer/src/services/boring-calc.ts')
  const custom = [
    { id: 'my-hinge', name: 'Mein Band', nameEn: 'My hinge', category: 'hinges', drillingDiameter: 35, unitPrice: 2 },
    { id: 'my-flat-hinge', name: 'Flachband', nameEn: 'Flat hinge', category: 'hinges', unitPrice: 2 },
    { id: 'my-runner', name: 'Meine Schiene', nameEn: 'My runner', category: 'slides', unitPrice: 9 },
    { id: 'my-thing', name: 'Ding', nameEn: 'Thing', category: 'other', unitPrice: 1 }
  ]
  const door = board(500, 700, 19, { hardware: [{ hardwareId: 'my-hinge', quantity: 2 }] })
  const own = hardwareBoring(door, custom)
  assert.deepEqual(own.bores.map((b) => [b.x, b.y, b.diameter, b.depth]), [[22, 100, 35, null], [22, 600, 35, null]])
  assert.deepEqual(own.notes.map((n) => n.reason), ['noCupDepth', 'hingeSideMissing'])
  // before, an item that is not in the catalogue was skipped without a word
  const reasons = (hardware, b = board(18, 720, 560)) => hardwareBoring({ ...b, hardware }, custom).notes.map((n) => n.reason)
  assert.deepEqual(reasons([{ hardwareId: 'my-flat-hinge', quantity: 2 }]), ['noDiameter'])
  assert.deepEqual(reasons([{ hardwareId: 'gone', quantity: 1 }]), ['unknownItem'])
  assert.deepEqual(reasons([{ hardwareId: 'my-thing', quantity: 1 }]), ['noDrillingData'])
  assert.deepEqual(reasons([{ hardwareId: 'griff-bar-128', quantity: 1 }]), ['handleNotPlaced'])
  assert.equal(hardwareBoring({ ...board(500, 700, 19), hardware: [{ hardwareId: 'griff-bar-128', quantity: 1 }] }).notes[0].spacingMm, 128)
  assert.deepEqual(reasons([{ hardwareId: 'minifix-15', quantity: 4 }]), ['camLockNotPlaced'])
  assert.deepEqual(reasons([{ hardwareId: 'shelf-pin-5mm', quantity: 4 }]), [], 'shelf pins go into the rows of the side panels')
  // a runner without a length: only the front hole's distance is known, and it says so
  const ownRunner = hardwareBoring({ ...board(18, 720, 560), hardware: [{ hardwareId: 'my-runner', quantity: 1 }] }, custom)
  assert.deepEqual(ownRunner.bores, [])
  assert.deepEqual(ownRunner.notes.map((n) => [n.reason, n.fromFrontMm]), [['runnerLengthMissing', [37]]])
  // a runner on a lying part (a drawer bottom): no front edge to measure from, no guessed holes
  assert.deepEqual(reasons([{ hardwareId: 'blum-tandem-500', quantity: 1 }], board(564, 16, 500)), ['runnerNoFront'])
  // a quantity of 0 drills nothing and needs no note
  assert.deepEqual(hardwareBoring({ ...door, hardware: [{ hardwareId: 'gone', quantity: 0 }] }, custom), { bores: [], notes: [] })
})

test('a project runner is measured to its nominal length, as a catalogue runner to its length (spec 04)', async () => {
  const { hardwareBoring } = await import('../../src/renderer/src/services/boring-calc.ts')
  const { hardwareItems, ownCopyOf } = await import('../../src/renderer/src/data/hardware.ts')
  // a project runner gives its length as nominalLengthMm (the field "length" is the catalogue's)
  const custom = [{ id: 'muster-500', name: 'Musterschiene 500', nameEn: 'Sample runner 500', category: 'slides', unitPrice: 9, nominalLengthMm: 500 }]
  const side = (hardwareId) => ({ ...board(18, 720, 560), hardware: [{ hardwareId, quantity: 1 }] })
  const own = hardwareBoring(side('muster-500'), custom)
  // 500 runner: front hole 37 from the front, rear hole 37 + 14·32 = 485 from the front, as for the catalogue's
  const fromFront = (r) => r.notes.map((n) => [n.reason, n.fromFrontMm])
  assert.deepEqual(fromFront(own), [['runnerHeightUnknown', [37, 485]]], 'no "length missing"')
  assert.deepEqual(fromFront(own), fromFront(hardwareBoring(side('blum-tandem-500'))))
  // a catalogue runner copied as the project's own keeps its holes
  const tandem = hardwareItems.find((h) => h.id === 'blum-tandem-500')
  const copy = [{ ...ownCopyOf(tandem), id: 'copy' }]
  assert.deepEqual(fromFront(hardwareBoring(side('copy'), copy)), [['runnerHeightUnknown', [37, 485]]])
})

test('32 mm rows go only into the panels a shelf on pins rests in', async () => {
  const { shelfPinPanels } = await import('../../src/renderer/src/services/boring-calc.ts')
  const at = (b, x, y, z) => ({ ...b, position: { x, y, z } })
  const pins = { hardware: [{ hardwareId: 'shelf-pin-5mm', quantity: 4 }] }
  const left = { ...at(board(18, 720, 300), 0, 0, 0), id: 'left' }
  const right = { ...at(board(18, 720, 300), 582, 0, 0), id: 'right' }
  // a second carcass next to it, whose shelf is screwed: before, it got rows as soon as any pin was planned
  const otherLeft = { ...at(board(18, 720, 300), 700, 0, 0), id: 'other-left' }
  const otherRight = { ...at(board(18, 720, 300), 1282, 0, 0), id: 'other-right' }
  const shelf = { ...at(board(562, 18, 288, pins), 19, 340, 10), id: 'shelf' }   // 1 mm play each side
  const screwed = { ...at(board(564, 18, 288), 718, 340, 10), id: 'screwed' }
  const floating = { ...at(board(400, 18, 300, pins), 2000, 300, 0), id: 'floating' }
  // the back behind the shelf and the door in front of it take no pins
  const back = { ...at(board(564, 684, 8), 18, 18, 0), id: 'back' }
  const door = { ...at(board(600, 720, 19, { hardware: [{ hardwareId: 'blum-clip-top-110', quantity: 2 }] }), 0, 0, 300), id: 'door' }
  const r = shelfPinPanels([left, right, otherLeft, otherRight, shelf, screwed, floating, back, door])
  assert.deepEqual([...r.panels].sort(), ['left', 'right'])
  assert.deepEqual(r.lonely, ['floating'])
  // one panel at one end only: no pair, not guessed
  assert.deepEqual(shelfPinPanels([left, shelf]).lonely, ['shelf'])
  // panels at the ends both ways (a thick back and a fixed front without hinges): which pair holds the pins is not known
  const thickBack = { ...at(board(564, 684, 18), 18, 18, -8), id: 'thick-back' }
  const fixedFront = { ...at(board(564, 684, 18), 18, 18, 300), id: 'fixed-front' }
  const both = shelfPinPanels([left, right, shelf, thickBack, fixedFront])
  assert.deepEqual([both.panels.size, both.lonely], [0, ['shelf']])
  // a panel that carries the pins itself gets its rows
  assert.deepEqual([...shelfPinPanels([{ ...otherLeft, ...pins }]).panels], ['other-left'])
  // a cabinet turned 90°: the panels' thickness runs front to back, the shelf rests between them along z
  const turned = [
    { ...at(board(300, 720, 18), 0, 0, 0), id: 'back-panel' },
    { ...at(board(300, 720, 18), 0, 0, 582), id: 'front-panel' },
    { ...at(board(288, 18, 562, pins), 5, 340, 19), id: 'turned-shelf' }
  ]
  assert.deepEqual([...shelfPinPanels(turned).panels].sort(), ['back-panel', 'front-panel'])
})

test('hinge cups follow the hinge side stored with the hinge, also when the door is turned', async () => {
  const { hardwareBoring } = await import('../../src/renderer/src/services/boring-calc.ts')
  const { edgeAtSide, edgeSides } = await import('../../src/renderer/src/utils/faceDrawing.ts')
  const { withHinges, hingeEdgeOf } = await import('../../src/renderer/src/data/hardware.ts')
  const door = board(500, 700, 19)
  // the door is drawn from the front: its right side is E4 (the far end of the width)
  assert.equal(edgeAtSide(door, 'right'), 'e4')
  const hung = (side) => ({ ...door, hardware: withHinges(undefined, 'blum-clip-top-110', 2, edgeAtSide(door, side)) })
  assert.deepEqual(hardwareBoring(hung('right')).bores.map((b) => [b.x, b.y]), [[478, 100], [478, 600]])
  assert.deepEqual(hardwareBoring(hung('left')).bores.map((b) => [b.x, b.y]), [[22, 100], [22, 600]])
  // a flap hinged at the top: the cups run along the width, 22 mm below the top edge
  assert.deepEqual(hardwareBoring(hung('top')).bores.map((b) => [b.x, b.y]), [[75, 678], [425, 678]])
  assert.deepEqual(hardwareBoring(hung('right')).notes, [], 'with a side there is nothing to say')
  assert.equal(hingeEdgeOf(hung('right')), 'e4')
  // without a side (older files) the cups stay on the left, and the list says the side is missing
  const old = { ...door, hardware: [{ hardwareId: 'blum-clip-top-110', quantity: 2 }] }
  assert.deepEqual(hardwareBoring(old).bores.map((b) => b.x), [22, 22])
  assert.deepEqual(hardwareBoring(old).notes.map((n) => n.reason), ['hingeSideMissing'])
  // the side is an edge of the door itself: turned by 180°, the hinge edge is drawn on the other side
  const turned = { ...hung('right'), rotation: { x: 0, y: 180, z: 0 } }
  assert.equal(edgeSides(turned).e4, 'left')
  assert.deepEqual(hardwareBoring(turned).bores.map((b) => b.x), [22, 22])
})

test('a hinge side in a file is one of E1–E4, or it is dropped and reported', async () => {
  const { validateProject } = await import('../../src/renderer/src/utils/validateProject.ts')
  const { describeLoadChanges } = await import('../../src/renderer/src/utils/loadChanges.ts')
  const raw = { name: 'Musterregal', assemblies: [{ id: 'a', name: 'Regal', boards: [board(500, 700, 19, {
    id: 'door', hardware: [{ hardwareId: 'blum-clip-top-110', quantity: 2, edge: 'e4' }, { hardwareId: 'blum-clip-top-107', quantity: 2, edge: 'links' }]
  })], joints: [] }] }
  const p = validateProject(structuredClone(raw))
  assert.deepEqual(p.assemblies[0].boards[0].hardware, [{ hardwareId: 'blum-clip-top-110', quantity: 2, edge: 'e4' }, { hardwareId: 'blum-clip-top-107', quantity: 2 }])
  const changes = describeLoadChanges(raw, p)
  assert.deepEqual(changes.map((c) => [c.kind, c.field, c.before]), [['removed', 'hardware[1].edge', 'links']])
})

test('hardware data: makers as sold, no unused or unexplained hinge figures', async () => {
  const { hardwareItems } = await import('../../src/renderer/src/data/hardware.ts')
  const { readFile } = await import('node:fs/promises')
  const maker = (id) => hardwareItems.find((h) => h.id === id).manufacturer
  // Minifix and Rafix are Häfele products, not Blum and Hettich ones
  assert.equal(maker('minifix-15'), 'Häfele')
  assert.equal(maker('rafix-20'), 'Häfele')
  const src = await readFile(new URL('../../src/renderer/src/data/hardware.ts', import.meta.url), 'utf8')
  assert.match(src, /20\.5–23\.5 mm/, 'the cup-centre range follows from 17.5 + 3 to 6 mm')
  const calc = await readFile(new URL('../../src/renderer/src/components/panels/HingeCalcPanel.tsx', import.meta.url), 'utf8')
  // a figure that is read but never used looks like it mattered: the plate spacing and the side thickness are gone
  assert.doesNotMatch(calc, /mountingHoleSpacing|cabinetThickness/)
  // the cup size comes from the catalogue item the calculator attaches, not from a second copy
  assert.doesNotMatch(calc, /cupDepth:\s*\d/)
})

test('one margin rule for hinge positions; huge quantities are capped', () => {
  assert.deepEqual(hingePositionsMm(700, 2), [100, 600])
  assert.deepEqual(hingePositionsMm(700, 1), [350])
  assert.equal(hingePositionsMm(700, 0).length, 0)
  const door = board(400, 700, 18, { hardware: [{ hardwareId: 'blum-clip-top-110', quantity: 1e9 }] })
  assert.ok(inferBoringFromHardware(door).length <= 20)
})

test('whether shelf pins are planned is decided in one place (hasShelfPins) — statics and boring list alike', async () => {
  const { readdir, readFile } = await import('node:fs/promises')
  const { join } = await import('node:path')
  const { srcPath, relative } = await import('./src-paths.mjs')
  const { hasShelfPins } = await import('../../src/renderer/src/data/hardware.ts')
  assert.equal(hasShelfPins({ hardware: [{ hardwareId: 'shelf-pin-5mm', quantity: 4 }] }), true)
  assert.equal(hasShelfPins({ hardware: [{ hardwareId: 'shelf-pin-5mm', quantity: 0 }] }), false)
  assert.equal(hasShelfPins({ hardware: [{ hardwareId: 'vollauszug-450', quantity: 1 }] }), false)
  assert.equal(hasShelfPins({ hardware: [{ hardwareId: 'eigen', quantity: 2 }] }, [{ id: 'eigen', category: 'shelfPins' }]), true)
  const SRC = srcPath('../../src/renderer/src/', import.meta.url)
  const files = async (d) => (await Promise.all((await readdir(d, { withFileTypes: true })).map((e) => e.isDirectory() ? files(join(d, e.name)) : /\.(ts|tsx)$/.test(e.name) ? [join(d, e.name)] : []))).flat()
  const offenders = []
  // any mention of the category outside the hardware module (and the panel's list of categories)
  const allowed = ['data/hardware.ts', 'components/panels/HardwarePanel.tsx']
  for (const f of await files(SRC)) if (!allowed.includes(relative(SRC, f)) && /['"`]shelfPins['"`]/.test(await readFile(f, 'utf8'))) offenders.push(relative(SRC, f))
  assert.deepEqual(offenders, [])
})

test('a part may name its thickness; without one the smallest dimension stays the thickness', async () => {
  const { cuttingDims } = await import('../../src/renderer/src/utils/cuttingDims.ts')
  const { worldAligned } = await import('../../src/renderer/src/utils/projection.ts')
  const { validateProject } = await import('../../src/renderer/src/utils/validateProject.ts')
  const { describeLoadChanges } = await import('../../src/renderer/src/utils/loadChanges.ts')
  // an apron 600 wide and 15 high, cut from 18 mm sheet (depth 18): before, it was listed 15 mm thick
  const apron = board(600, 15, 18)
  assert.equal(boardFace(apron).thickness, 15, 'unchanged without a named axis')
  const named = { ...apron, thicknessAxis: 'depth' }
  assert.deepEqual(boardFace(named), { thicknessAxis: 'depth', thickness: 18, uAxis: 'width', u: 600, vAxis: 'height', v: 15 })
  assert.deepEqual([cuttingDims(named).length, cuttingDims(named).width, cuttingDims(named).thickness], [600, 15, 18])
  const nest = nestBoards([named, board(564, 18, 300, { id: 'shelf' })], 2800, 2070, 3)
  assert.deepEqual(nest.groups.map((g) => g.thickness), [18], 'nested with the 18 mm sheet')
  // the named axis turns with the part
  const turned = worldAligned({ ...named, rotation: { x: 90, y: 0, z: 0 } })
  assert.equal(boardFace(turned).thickness, 18)
  // a file: a valid axis is kept, anything else dropped and reported
  const raw = { name: 'Musterregal', assemblies: [{ id: 'a', name: 'Regal', boards: [{ ...named, id: 'z1' }, { ...apron, id: 'z2', thicknessAxis: 'dicke' }], joints: [] }] }
  const p = validateProject(structuredClone(raw))
  assert.deepEqual(p.assemblies[0].boards.map((b) => b.thicknessAxis), ['depth', undefined])
  assert.deepEqual(describeLoadChanges(raw, p).map((c) => [c.kind, c.field, c.before]), [['removed', 'thicknessAxis', 'dicke']])
})

test('a runner entered on a part of the drawer says the holes in the cabinet\'s wall, and how many runners it is for', async () => {
  const { hardwareBoring } = await import('../../src/renderer/src/services/boring-calc.ts')
  // the drawer's side is 450 long, the runner 500: its rear hole sits in the wall, not at the end of the drawer
  const drawer = board(16, 120, 450, { role: 'drawer', hardware: [{ hardwareId: 'blum-tandem-500', quantity: 1 }] })
  assert.deepEqual(hardwareBoring(drawer).notes.map((n) => [n.reason, n.fromFrontMm, n.count]), [['runnerOnDrawer', [37, 485], undefined]])
  // a drawer's bottom has no front edge in its drawing, and needs none: the wall is measured
  assert.deepEqual(hardwareBoring(board(500, 16, 450, { role: 'drawer', hardware: [{ hardwareId: 'blum-tandem-500', quantity: 1 }] })).notes.map((n) => n.reason), ['runnerOnDrawer'])
  assert.deepEqual(hardwareBoring(board(18, 720, 560, { hardware: [{ hardwareId: 'blum-tandem-500', quantity: 3 }] })).notes.map((n) => [n.reason, n.count]), [['runnerHeightUnknown', 3]])
})
