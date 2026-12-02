// Guards cutout rendering (utils/boardGeometry.ts + utils/geometry.ts): notches at the
// edge cut the outline, and cutout z is measured from the board's min-z face.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

// the app imports siblings without extension (Vite style); let Node try "<spec>.ts"
registerHooks({
  resolve(spec, ctx, next) {
    try { return next(spec, ctx) } catch (e) {
      if (spec.startsWith('.') && !/\.\w+$/.test(spec)) return next(spec + '.ts', ctx)
      throw e
    }
  }
})
const { notchedOutline, faceCutout, clampCutouts, cutoutProblem, numberedCutouts } = await import('../../src/renderer/src/utils/geometry.ts')
const { insideCutout, faceAxesInRoom, cutoutInRoom, placementOf, cutoutKind, storedPlacement, switchEdge } = await import('../../src/renderer/src/utils/cutoutPlace.ts')
const { buildBoardGeometry } = await import('../../src/renderer/src/utils/boardGeometry.ts')

const board = (cutouts) => ({
  id: 'b', name: 'b', width: 1000, height: 18, depth: 600,
  position: { x: 100, y: 0, z: 200 }, rotation: { x: 0, y: 0, z: 0 },
  materialId: 'spanplatte', color: '#fff', cutouts
})

/** Area and area-weighted centre of the upward-facing triangles (the top face). */
function topFace(geo) {
  const p = geo.toNonIndexed().attributes.position
  let area = 0, cx = 0, cz = 0
  for (let i = 0; i < p.count; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => [p.getX(i + k), p.getY(i + k), p.getZ(i + k)])
    if (Math.min(a[1], b[1], c[1]) < 8.99) continue   // keep only triangles on y = +9
    const A = Math.abs((b[0] - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (b[2] - a[2])) / 2
    area += A
    cx += A * (a[0] + b[0] + c[0]) / 3
    cz += A * (a[2] + b[2] + c[2]) / 3
  }
  return { area, cx: cx / area, cz: cz / area }
}

test('two corner notches at the far end shape the outline', () => {
  const out = notchedOutline(1000, 600, [
    { id: 'n1', x: 940, z: 0, width: 60, depth: 40 },
    { id: 'n2', x: 940, z: 560, width: 60, depth: 40 }
  ])
  assert.equal(out.length, 8)
  const area = out.reduce((s, [x, z], i) => { const [x2, z2] = out[(i + 1) % out.length]; return s + x * z2 - x2 * z }, 0) / 2
  assert.equal(Math.abs(area), 1000 * 600 - 2 * 60 * 40)
})

test('notched board mesh leaves the notch empty and keeps cutout z on the min-z side', () => {
  const top = topFace(buildBoardGeometry(board([{ id: 'n', x: 0, z: 0, width: 200, depth: 300 }])))
  assert.ok(Math.abs(top.area - (1000 * 600 - 200 * 300)) < 1e-6)
  // the notch sits at min-x / min-z, so the remaining area's centre moves to +x and +z
  assert.ok(top.cx > 0 && top.cz > 0, `centre ${top.cx}/${top.cz}`)
})

test('an overlap inside a notch is not a collision', () => {
  const b = board([{ id: 'n', x: 940, z: 0, width: 60, depth: 40 }])
  assert.equal(insideCutout(b, { minX: 1040, maxX: 1100, minY: 0, maxY: 18, minZ: 200, maxZ: 240 }), true)
  assert.equal(insideCutout(b, { minX: 1040, maxX: 1100, minY: 0, maxY: 18, minZ: 200, maxZ: 260 }), false)
})

// ── cutouts on standing boards, round holes, one reference system (utils/cutoutPlace) ──
// A right side wall (19 thick, 710 high, 540 deep, from 40 to 580 off the
// back wall, standing on 80) gets a notch 60 deep × 40 high at its top back corner.
const sideWall = (cutouts = []) => ({
  id: 'w', name: 'Seitenwand', width: 19, height: 710, depth: 540,
  position: { x: 1500, y: 80, z: 40 }, rotation: { x: 0, y: 0, z: 0 },
  materialId: 'birke', color: '#fff', cutouts
})

test('a standing board: its face is height × depth, its edges are named in the room', () => {
  const { u, v } = faceAxesInRoom(sideWall())
  assert.deepEqual([u.dim, u.room, u.minEdge, u.maxEdge, u.length], ['height', 'y', 'bottom', 'top', 710])
  assert.deepEqual([v.dim, v.room, v.minEdge, v.maxEdge, v.length], ['depth', 'z', 'back', 'front', 540])
})

test('a notch 0 from the top, 0 from the back, 60 deep, 40 high — the room says height 750–790, 40–100 off the wall', () => {
  const w = sideWall()
  const stored = { id: 'notch', width: 40, depth: 60, ...storedPlacement({ width: 40 }, { uFrom: 'max', uDist: 0, vFrom: 'min', vDist: 0 }) }
  assert.deepEqual([stored.x, stored.z, stored.uFrom, stored.vFrom], [0, 0, 'max', 'min'], 'kept as measured: 0 from the top, 0 from the back')
  const cut = faceCutout(w, stored)
  assert.deepEqual([cut.x, cut.z], [670, 0], 'on the face from its min corner')
  const room = cutoutInRoom(w, cut)
  assert.deepEqual(room.y, [750, 790])
  assert.deepEqual(room.z, [40, 100])
  assert.deepEqual(room.x, [1500, 1519], 'through the whole thickness')
  assert.equal(cutoutKind(w, cut), 'notch')
  assert.deepEqual(placementOf(w, cut), { uFrom: 'max', uDist: 0, vFrom: 'min', vDist: 0 })
})

test('the mesh of a standing board shows its notch and keeps its size', () => {
  const geo = buildBoardGeometry(sideWall([{ id: 'notch', x: 670, z: 0, width: 40, depth: 60 }]))
  geo.computeBoundingBox()
  const size = geo.boundingBox.getSize(new (geo.boundingBox.min.constructor)())
  assert.deepEqual([size.x, size.y, size.z].map((n) => Math.round(n)), [19, 710, 540])
  const pos = geo.getAttribute('position')
  let corner = false   // the inner corner of the notch: 40 below the top, 60 in from the back
  for (let i = 0; i < pos.count; i++) if (Math.abs(pos.getY(i) - (355 - 40)) < 0.01 && Math.abs(pos.getZ(i) - (-270 + 60)) < 0.01) corner = true
  assert.ok(corner)
})

test('a round hole: on the face, wholly inside, drawn round', () => {
  const wall = { id: 'c', name: 'Trennwand', width: 600, height: 710, depth: 8, position: { x: 0, y: 80, z: 1000 }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'm', color: '#fff',
    cutouts: [{ id: 'round', shape: 'circle', x: 20, z: 20, width: 60, depth: 60 }, { id: 'out', shape: 'circle', x: 580, z: 20, width: 60, depth: 60 }] }
  const { u, v } = faceAxesInRoom(wall)
  assert.deepEqual([u.dim, v.dim], ['width', 'height'])
  const geo = buildBoardGeometry(wall)
  const pos = geo.getAttribute('position')
  let onCircle = 0   // vertices 30 from the hole's centre (u 50, v 50 → centred: x −250, y −305)
  for (let i = 0; i < pos.count; i++) if (Math.abs(Math.hypot(pos.getX(i) + 250, pos.getY(i) + 305) - 30) < 0.01) onCircle++
  assert.ok(onCircle > 20, 'the hole is round')
  assert.equal(cutoutKind(wall, wall.cutouts[0]), 'round')
  assert.deepEqual(cutoutInRoom(wall, wall.cutouts[0]).y, [100, 160])
})

test('a turned board: the edges keep their room names', () => {
  const turned = { ...board([]), rotation: { x: 0, y: 90, z: 0 } }
  const { u, v } = faceAxesInRoom(turned)
  assert.equal(u.room, 'z')
  assert.equal(v.room, 'x')
  assert.notEqual(u.minEdge, u.maxEdge)
})

test('an overlap inside a standing notch is not a collision', () => {
  const w = sideWall([{ id: 'notch', x: 670, z: 0, width: 40, depth: 60 }])
  assert.equal(insideCutout(w, { minX: 1500, maxX: 1519, minY: 760, maxY: 780, minZ: 50, maxZ: 90 }), true)
  assert.equal(insideCutout(w, { minX: 1500, maxX: 1519, minY: 700, maxY: 780, minZ: 50, maxZ: 90 }), false)
})

// ── one source for cutouts ──────────────────────────────────────────────────────────
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { srcPath, relative } from './src-paths.mjs'
const SRC = srcPath('../../src/renderer/src/', import.meta.url)
async function sourceFiles(dir) {
  const out = []
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, e.name)
    if (e.isDirectory()) out.push(...await sourceFiles(p)); else if (/\.(ts|tsx)$/.test(e.name)) out.push(p)
  }
  return out
}

test('cutouts are read in one place (clampCutouts) — every consumer goes through it', async () => {
  // who may touch board.cutouts directly, and why
  const allowed = {
    'utils/geometry.ts': 'clampCutouts itself',
    'utils/validateProject.ts': 'checks a loaded file',
    'components/overlays/CutoutEditor.tsx': 'edits them',
    'components/overlays/FloatingPropertiesCard.tsx': 'counts them for the section title',
    'components/views3d/Board3D.tsx': 'rebuilds the mesh when they change',
    'services/static-fe.ts': 'its own input field, filled by static-sim from clampCutouts',
    'design/designRefs.ts': 'finds a cutout a design entry points at by its id, and fingerprints a part\'s cutouts; places none',
    'utils/release.ts': 'hashes them as stored for the release fingerprint (decision 0080); places nothing',
    'utils/findings.ts': 'names a finding about a cutout by the cutout\'s id, which stays when another cutout goes (decision 0233); places none',
    'assistant/readings.ts': 'says a cutout\'s purpose in the room check\'s sentence by the cutout\'s id, as utils/findings does (decision 0440); places none',
    // the modelling tools (decisions 0150, 0151, 0158): they change the stored list, and place through faceCutout / cutoutPlace
    'store/useProjectStore.ts': 'adds a notch to a part, changes one cutout of the list (notchAround, updateCutout)',
    // the door a script and the assistant change the design through (spec 11): the rule came out of scripts/edit-project.mjs
    'store/projectActions.ts': 'the ids a request names for new cutouts of a part, checked against those the part has; places none',
    'utils/bulkEdit.ts': 'says which cutouts of a stretched part keep their place, each read through faceCutout',
    'utils/notchAround.ts': 'checks the new notch with the part\'s others through cutoutProblems',
    'utils/splitPart.ts': 'shares them out over the two pieces, each read through faceCutout and stored through storedFromFace',
    // a design variant is a copy of an assembly (decision 0366)
    'utils/variantCopy.ts': 'gives the cutouts of a copied part ids of their own, as stored; places none',
    'components/modelling/CutoutDrawingEditor.tsx': 'edits them on the part drawing: finds the one dragged or typed, places it through faceCutout / cutoutPlace',
    'components/modelling/PlaneEditDialog.tsx': 'shows the list of what the bulk edit does with the cutouts of a part (utils/bulkEdit); reads none itself',
    'components/modelling/SplitPartDialog.tsx': 'shows the list of where the split puts the cutouts of a part (utils/splitPart); reads none itself'
  }
  const offenders = []
  for (const file of await sourceFiles(SRC)) {
    const rel = relative(SRC, file)
    if (rel.startsWith('types/') || allowed[rel]) continue
    const text = (await readFile(file, 'utf8')).replace(/\/\/.*$/gm, '')
    // read as board.cutouts, or taken apart as { cutouts } = board
    if (/\.cutouts\b|\{[^}]*\bcutouts\b[^}]*\}\s*=/.test(text)) offenders.push(rel)
  }
  assert.deepEqual(offenders, [], 'read cutouts through clampCutouts / utils/cutoutPlace')
})

test('DXF: cutouts of standing boards are drawn, a round hole as a circle', async () => {
  const { exportDxf } = await import('../../src/renderer/src/utils/dxf.ts')
  const wall = sideWall([{ id: 'notch', x: 670, z: 0, width: 40, depth: 60 }, { id: 'r', shape: 'circle', x: 100, z: 100, width: 60, depth: 60 }])
  const dxf = exportDxf([wall])
  const lines = dxf.split('\n').map((l) => l.trim())
  const circle = lines.indexOf('CIRCLE')
  assert.ok(circle > 0, 'a CIRCLE entity')
  assert.equal(lines[circle + 2], 'CUTOUT')
  assert.equal(Number(lines[lines.indexOf('40', circle)  + 1]), 30, 'radius 30')
  // the notch is cut into the one outline (it used to be a rectangle of its own on CUTOUT, touching the outline)
  assert.equal(lines.filter((l, i) => l === 'POLYLINE' && lines[i + 2] === 'CUTOUT').length, 0, 'no separate notch')
  assert.equal(lines.filter((l, i) => l === 'POLYLINE' && lines[i + 2] === 'OUTLINE').length, 1, 'one outline')
  assert.equal(lines.filter((l, i) => l === 'VERTEX' && lines[i + 2] === 'OUTLINE').length, 6, 'a rectangle with one corner notch')
})

test('drawings show a part as it stands: up is up, a lying part from above with the wall side on top', async () => {
  const { faceDrawing, cutoutOnSheet } = await import('../../src/renderer/src/utils/faceDrawing.ts')
  const wall = faceDrawing(sideWall())
  assert.deepEqual([wall.width, wall.height], [540, 710], 'the side wall stands')
  assert.deepEqual(wall.sides, { left: 'back', right: 'front', top: 'top', bottom: 'bottom' })
  assert.deepEqual(cutoutOnSheet(wall, { id: 'notch', x: 670, z: 0, width: 40, depth: 60 }), { x: 0, y: 0, w: 60, h: 40 }, 'the notch at the top back corner')
  const partition = faceDrawing({ ...sideWall(), width: 600, height: 710, depth: 8 })
  assert.deepEqual([partition.sides.top, partition.sides.bottom], ['top', 'bottom'], 'not upside down')
  assert.deepEqual(cutoutOnSheet(partition, { id: 'round', shape: 'circle', x: 30, z: 30, width: 60, depth: 60 }), { x: 30, y: 620, w: 60, h: 60 }, 'the low hole drawn low')
  const shelf = faceDrawing(board([]))
  assert.deepEqual([shelf.sides.top, shelf.width, shelf.height], ['back', 1000, 600])
})

// ── reference edges, round holes, cuts that are not built ───────────────────────────
test('a cutout measured from the top stays there when the part gets taller', () => {
  const notch = { id: 'notch', x: 0, z: 0, width: 40, depth: 60, uFrom: 'max', vFrom: 'min' }
  const tall = { ...sideWall(), height: 760 }
  assert.deepEqual(cutoutInRoom(tall, clampCutouts({ ...tall, cutouts: [notch] })[0]).y, [800, 840], '760 tall from 50: still 0 from the top')
  assert.deepEqual(placementOf(tall, clampCutouts({ ...tall, cutouts: [notch] })[0]), { uFrom: 'max', uDist: 0, vFrom: 'min', vDist: 0 })
})

test('a round hole is placed by its centre, as it is drilled', () => {
  const wall = { ...sideWall(), width: 600, height: 710, depth: 8 }
  const hole = { id: 'round', shape: 'circle', width: 60, depth: 60, ...storedPlacement({ shape: 'circle', width: 60 }, { uFrom: 'min', uDist: 50, vFrom: 'min', vDist: 50 }) }
  assert.deepEqual([hole.x, hole.z], [20, 20])
  assert.deepEqual(placementOf(wall, faceCutout(wall, hole)), { uFrom: 'min', uDist: 50, vFrom: 'min', vDist: 50 }, 'centre 50 from the left, 50 from the bottom')
  // a bigger drill keeps the centre
  const bigger = { ...hole, width: 80, depth: 80, ...storedPlacement({ shape: 'circle', width: 80 }, placementOf(wall, faceCutout(wall, hole))) }
  assert.deepEqual(placementOf(wall, faceCutout(wall, bigger)), { uFrom: 'min', uDist: 50, vFrom: 'min', vDist: 50 })
})

test('measuring from the other edge does not move the cutout', () => {
  const w = sideWall()
  const raw = { id: 'notch', x: 0, z: 0, width: 40, depth: 60, uFrom: 'max', vFrom: 'min' }
  const p = switchEdge(w, raw, 'u')
  assert.deepEqual([p.uFrom, p.uDist], ['min', 670], '670 from the bottom')
  const moved = { ...raw, ...storedPlacement(raw, p) }
  const spot = (c) => { const f = faceCutout(w, c); return [f.x, f.z, f.width, f.depth] }
  assert.deepEqual(spot(moved), spot(raw), 'same place on the part')
  const round = { id: 'r', shape: 'circle', x: 100, z: 100, width: 60, depth: 60 }
  const q = switchEdge(w, round, 'v')
  assert.deepEqual([q.vFrom, q.vDist], ['max', 540 - 130], 'centre 410 from the front')
  assert.deepEqual(faceCutout(w, { ...round, ...storedPlacement(round, q) }).z, 100)
})

test('a cut across the whole part is not built, and says why', () => {
  const w = sideWall()
  const across = { id: 'x', x: 300, z: 0, width: 50, depth: 540 }
  assert.equal(cutoutProblem(w, across), 'splits')
  assert.equal(cutoutProblem(w, { id: 'o', x: 800, z: 0, width: 50, depth: 50 }), 'outside')
  assert.equal(cutoutProblem(w, { id: 'ok', x: 670, z: 0, width: 40, depth: 60 }), null)
  const past = { id: 'p', x: 680, z: 0, width: 40, depth: 60 }
  assert.equal(cutoutProblem(w, past), 'beyond', 'reaches past the top')
  assert.deepEqual(clampCutouts({ ...w, cutouts: [past] }).map((c) => [c.x, c.width]), [[680, 30]], 'built, cut back to the edge')
  const parts = { ...w, cutouts: [{ id: 'a', x: 670, z: 0, width: 40, depth: 60 }, across, { id: 'c', shape: 'circle', x: 100, z: 100, width: 60, depth: 60 }] }
  assert.deepEqual(numberedCutouts(parts).map((e) => e.n), [1, 3], 'numbers as in the editor: the third stays 3')
  const geo = buildBoardGeometry(parts)
  geo.computeBoundingBox()
  const size = geo.boundingBox.getSize(new (geo.boundingBox.min.constructor)())
  assert.deepEqual([size.x, size.y, size.z].map((n) => Math.round(n)), [19, 710, 540], 'the part keeps its whole size')
})

test('the mesh is centred on the whole board, whatever the cutouts take away', () => {
  const geo = buildBoardGeometry(sideWall([{ id: 'notch', x: 670, z: 0, width: 40, depth: 60 }, { id: 'notch2', x: 0, z: 480, width: 40, depth: 60 }]))
  geo.computeBoundingBox()
  const { min, max } = geo.boundingBox
  assert.deepEqual([min.y, max.y, min.z, max.z].map((n) => Math.round(n)), [-355, 355, -270, 270])
})

test('a part not turned in 90° steps: no overlap is excused by its cutouts', () => {
  // a small box in the middle of the cutout's room box: inside it on a square part, but on
  // a part turned 30° that box is wider than the cutout, so it excuses nothing
  const middle = (b) => {
    const r = cutoutInRoom(b, clampCutouts(b)[0])
    const m = (a) => [(r[a][0] + r[a][1]) / 2 - 2, (r[a][0] + r[a][1]) / 2 + 2]
    return { minX: m('x')[0], maxX: m('x')[1], minY: m('y')[0], maxY: m('y')[1], minZ: m('z')[0], maxZ: m('z')[1] }
  }
  const square = sideWall([{ id: 'notch', x: 670, z: 0, width: 40, depth: 60 }])
  assert.equal(insideCutout(square, middle(square)), true)
  const w = { ...square, rotation: { x: 0, y: 30, z: 0 } }
  assert.equal(insideCutout(w, middle(w)), false)
})

test('edge banding E1–E4 sits on the same side in the drawing and in the picker', async () => {
  const { edgeSides, edgeSegment, faceDrawing } = await import('../../src/renderer/src/utils/faceDrawing.ts')
  // the side wall stands: u is its height (up the sheet), v its depth (across)
  assert.deepEqual(edgeSides(sideWall()), { e1: 'left', e2: 'right', e3: 'bottom', e4: 'top' })
  // a shelf lies: seen from above, the wall side at the top
  assert.deepEqual(edgeSides(board([])), { e1: 'top', e2: 'bottom', e3: 'left', e4: 'right' })
  // every side once, and where the drawing puts the segment
  for (const b of [sideWall(), board([]), { ...sideWall(), width: 600, height: 710, depth: 8 }, { ...board([]), rotation: { x: 0, y: 90, z: 0 } }]) {
    const sides = edgeSides(b)
    assert.equal(new Set(Object.values(sides)).size, 4)
    const d = faceDrawing(b)
    const r = d.rect(...edgeSegment(b, 'e1'))
    assert.equal(sides.e1 === 'top' ? r.y : sides.e1 === 'bottom' ? r.y - d.height : sides.e1 === 'left' ? r.x : r.x - d.width, 0)
  }
})

test('one rule for every picture of a part: the boring list lays it out as the shop drawing', async () => {
  const { faceDrawing } = await import('../../src/renderer/src/utils/faceDrawing.ts')
  const { systemBoringRows } = await import('../../src/renderer/src/services/boring-calc.ts')
  const opts = { spacing: 32, startOffset: 37, sideInset: 37, diameter: 5, depth: 12 }
  // a panel modelled lying and turned upright (90° about z) stands: drawn upright, the rows
  // run up its 710 mm height, 37 in from both sides of its 540 mm depth
  const turned = { ...board([]), width: 710, height: 18, depth: 540, rotation: { x: 0, y: 0, z: 90 } }
  const d = faceDrawing(turned)
  assert.deepEqual([d.width, d.height], [540, 710])
  const holes = systemBoringRows(turned, opts)
  assert.deepEqual([...new Set(holes.map((h) => h.x))], [37, 503])
  assert.equal(Math.max(...holes.map((h) => h.y)) <= 710 - 37, true)
  assert.equal(holes.length, 2 * (Math.floor((710 - 74) / 32) + 1))
  // the old rule (uprightFace, by dimension names only) is gone; no other place lays parts out
  const offenders = []
  for (const file of await sourceFiles(SRC)) if (/\buprightFace\b/.test(await readFile(file, 'utf8'))) offenders.push(relative(SRC, file))
  assert.deepEqual(offenders, [])
})

// ── several cutouts on one part ─────────────────────────────────────────────────────
test('cutouts that overlap or touch an earlier one are not built, and say which', async () => {
  const { cutoutProblems } = await import('../../src/renderer/src/utils/geometry.ts')
  const same = board([{ id: 'a', x: 220, z: 55, width: 560, depth: 490 }, { id: 'b', x: 220, z: 55, width: 560, depth: 490 }])
  assert.deepEqual(cutoutProblems(same).map((p) => [p.problem, p.other ?? null]), [[null, null], ['overlaps', 1]])
  assert.equal(numberedCutouts(same).length, 1)
  const top = topFace(buildBoardGeometry(same))
  assert.ok(Math.abs(top.area - (1000 * 600 - 560 * 490)) < 1, `one hole in the mesh, not none (${top.area})`)
  // two notches that only together would cut the part in two: the second is not built, and says with which
  const split = board([{ id: 'a', x: 0, z: 200, width: 600, depth: 100 }, { id: 'b', x: 600, z: 200, width: 400, depth: 100 }])
  assert.deepEqual(cutoutProblems(split).map((p) => [p.problem, p.other ?? null]), [[null, null], ['splits', 1]])
  assert.ok(Math.abs(topFace(buildBoardGeometry(split)).area - (600000 - 60000)) < 1, 'the part stays whole')
  // a round hole over a rectangle, and two circles
  assert.equal(cutoutProblems(board([{ id: 'r', x: 100, z: 100, width: 100, depth: 100 }, { id: 'c', shape: 'circle', x: 180, z: 120, width: 60, depth: 60 }]))[1].problem, 'overlaps')
  assert.equal(cutoutProblems(board([{ id: 'c1', shape: 'circle', x: 100, z: 100, width: 60, depth: 60 }, { id: 'c2', shape: 'circle', x: 150, z: 100, width: 60, depth: 60 }]))[1].problem, 'overlaps')
  // apart by a hand's width: both built
  assert.deepEqual(cutoutProblems(board([{ id: 'a', x: 100, z: 100, width: 100, depth: 100 }, { id: 'b', x: 300, z: 100, width: 100, depth: 100 }])).map((p) => p.problem), [null, null])
})

// Edges that meet on paper must meet in the computer too, whichever edge a
// cut-out is measured from (100.1 + 100.3 is 200.39999999999998 in floating point).
test('cut-out edges that meet on paper meet in the check, whatever edge they are measured from', async () => {
  const { cutoutProblems } = await import('../../src/renderer/src/utils/geometry.ts')
  const rows = (b) => cutoutProblems(b).map((p) => [p.problem, p.other ?? null])
  // a step, the first notch measured from the right edge: x = 1000 − 749.3 − 250.7 is not 0 in floating point
  const A = { id: 'a', x: 749.3, z: 0, width: 250.7, depth: 100, uFrom: 'max' }
  const B = { id: 'b', x: 0, z: 100, width: 300, depth: 100 }
  assert.deepEqual(rows(board([{ ...A, x: 0, uFrom: undefined }, B])), [[null, null], [null, null]], 'from the left')
  assert.deepEqual(rows(board([A, B])), [[null, null], [null, null]], 'from the right')
  assert.deepEqual(rows(board([B, A])), [[null, null], [null, null]], 'the other order')
  // a real split hidden by a hairline: 100.1 + 100.3 ≠ 200.4
  assert.deepEqual(rows(board([{ id: 'a', x: 0, z: 100.1, width: 300, depth: 100.3 }, { id: 'b', x: 250, z: 200.4, width: 100, depth: 399.6 }])), [[null, null], ['splits', 1]])
  // the same split, the second measured from the front edge (z = 600 − 489.9 − 10.1)
  const C = { id: 'a', x: 400, z: 0, width: 200, depth: 100 }
  assert.deepEqual(rows(board([C, { id: 'b', x: 500, z: 100, width: 500, depth: 10.1 }])), [[null, null], ['splits', 1]])
  assert.deepEqual(rows(board([C, { id: 'b', x: 500, z: 489.9, width: 500, depth: 10.1, vFrom: 'max' }])), [[null, null], ['splits', 1]])
  // a part standing across the shared edge of two notches side by side is in the opening, not a collision
  const two = board([{ id: 'a', x: 0, z: 0, width: 200, depth: 100 }, { id: 'b', x: 200, z: 0, width: 100, depth: 150 }])
  assert.equal(insideCutout(two, { minX: 250, maxX: 350, minY: 0, maxY: 18, minZ: 200, maxZ: 290 }), true)
  assert.equal(insideCutout(two, { minX: 250, maxX: 350, minY: 0, maxY: 18, minZ: 200, maxZ: 310 }), false, 'beyond the first notch')
})

// A shelf board: a notch round a post at the edge and a slot
// behind it for the back panel, drawn as two rectangles that meet — one stepped notch.
test('notches that meet are built as one stepped notch, unless together they cut the part in two', async () => {
  const { cutoutProblems } = await import('../../src/renderer/src/utils/geometry.ts')
  const rows = (b) => cutoutProblems(b).map((p) => [p.problem, p.other ?? null])
  const area = (b) => topFace(buildBoardGeometry(b)).area
  // the step: 48 × 32 at the right edge, 30 × 20 behind it in the corner, sharing the edge z = 20
  const step = board([{ id: 'post', x: 952, z: 20, width: 48, depth: 32 }, { id: 'slot', x: 970, z: 0, width: 30, depth: 20 }])
  assert.deepEqual(rows(step), [[null, null], [null, null]])
  assert.equal(numberedCutouts(step).length, 2)
  assert.ok(Math.abs(area(step) - (600000 - 48 * 32 - 30 * 20)) < 1, `both cut, as one shape (${area(step)})`)
  // overlapping notches: not built — lists, statics and DXF would count the shared area twice;
  // the same shape drawn as two rectangles side by side is built
  const lap = board([{ id: 'a', x: 0, z: 0, width: 200, depth: 100 }, { id: 'b', x: 100, z: 0, width: 200, depth: 150 }])
  assert.deepEqual(rows(lap), [[null, null], ['overlaps', 1]])
  assert.deepEqual(rows(board([{ id: 'a', x: 0, z: 0, width: 200, depth: 100 }, { id: 'a2', x: 0, z: 0, width: 200, depth: 100 }])), [[null, null], ['overlaps', 1]], 'a copy on top')
  const side = board([{ id: 'a', x: 0, z: 0, width: 200, depth: 100 }, { id: 'b', x: 200, z: 0, width: 100, depth: 150 }])
  assert.deepEqual(rows(side), [[null, null], [null, null]])
  assert.ok(Math.abs(area(side) - (600000 - 20000 - 15000)) < 1, `union cut (${area(side)})`)
  // meeting at a corner point only: the part would hang by a point there — not built
  assert.deepEqual(rows(board([{ id: 'a', x: 0, z: 0, width: 100, depth: 100 }, { id: 'b', x: 100, z: 100, width: 100, depth: 500 }])), [[null, null], ['overlaps', 1]])
  // half a millimetre apart: a sliver would stay — not built
  assert.deepEqual(rows(board([{ id: 'a', x: 0, z: 0, width: 100, depth: 100 }, { id: 'b', x: 100.5, z: 0, width: 100, depth: 100 }])), [[null, null], ['overlaps', 1]])
  // a hole sharing a stretch of edge with a notch is part of that notch, one stepped shape (decision 0132)
  assert.deepEqual(rows(board([{ id: 'a', x: 0, z: 0, width: 100, depth: 100 }, { id: 'h', x: 100, z: 50, width: 100, depth: 100 }])), [[null, null], [null, null]])
  // two notches along one edge that meet from both sides: a whole strip off, as one notch from edge to edge
  assert.deepEqual(rows(board([{ id: 'a', x: 0, z: 560, width: 600, depth: 40 }, { id: 'b', x: 600, z: 560, width: 400, depth: 40 }])), [[null, null], ['splits', 1]])
  assert.equal(cutoutProblem(board([{ id: 'ab', x: 0, z: 560, width: 1000, depth: 40 }]), { id: 'ab', x: 0, z: 560, width: 1000, depth: 40 }), 'splits', 'the same as one notch')
  // a step at one corner reaches two edges that meet, not two opposite ones: built
  assert.deepEqual(rows(board([{ id: 'a', x: 900, z: 0, width: 100, depth: 50 }, { id: 'b', x: 950, z: 50, width: 50, depth: 50 }])), [[null, null], [null, null]])
  // joined notches whose union leaves two pieces that are not side by side (corner to corner)
  assert.deepEqual(rows(board([{ id: 'a', x: 0, z: 0, width: 500, depth: 300 }, { id: 'b', x: 400, z: 300, width: 600, depth: 300 }])), [[null, null], ['splits', 1]])
  // the message names the notch that cuts across together with this one, not just the first it touches:
  // 3 meets 1 at its side and 2 at its front; 2 and 3 cut the corner piece x 600–1000 × z 0–300 off
  const named = board([{ id: '1', x: 0, z: 0, width: 100, depth: 50 }, { id: '2', x: 550, z: 300, width: 450, depth: 50 }, { id: '3', x: 100, z: 0, width: 500, depth: 300 }])
  assert.deepEqual(rows(named), [[null, null], [null, null], ['splits', 2]])
  // every problem has its words, in German and English
  const { readFile: rf } = await import('node:fs/promises')
  for (const lang of ['de', 'en']) {
    const dict = JSON.parse(await rf(new URL(`../../src/renderer/src/i18n/${lang}.json`, import.meta.url), 'utf8'))
    for (const key of ['outside', 'splits', 'splitsWith', 'beyond', 'overlaps']) assert.equal(typeof dict.cutout.problem[key], 'string', `${lang}: cutout.problem.${key}`)
  }
})

test('a part turned over is still drawn up the right way, its cutouts where they are in the room', async () => {
  const { faceDrawing, cutoutOnSheet, edgeSides } = await import('../../src/renderer/src/utils/faceDrawing.ts')
  // the side wall turned 180° about its depth: its face's "max height" edge is now at the bottom
  const notch = { id: 'notch', x: 670, z: 0, width: 40, depth: 60 }
  const turned = { ...sideWall([notch]), rotation: { x: 0, y: 0, z: 180 } }
  const d = faceDrawing(turned)
  assert.deepEqual([d.width, d.height, d.sides.top, d.sides.bottom], [540, 710, 'top', 'bottom'], 'upright, top is top')
  const room = cutoutInRoom(turned, clampCutouts(turned)[0])
  const onSheet = cutoutOnSheet(d, clampCutouts(turned)[0])
  // the sheet's y runs down from the top: a cutout low in the room is low on the sheet
  const roomTop = turned.position.y + turned.height
  assert.ok(Math.abs((roomTop - room.y[1]) - onSheet.y) < 1e-6, `sheet y ${onSheet.y} = ${roomTop - room.y[1]} from the top`)
  // a lying board stood up as a back panel (turned 90° about x): drawn upright, not lying
  const back = faceDrawing({ ...board([]), rotation: { x: 90, y: 0, z: 0 } })
  assert.deepEqual([back.sides.top, back.sides.bottom, back.sides.left, back.sides.right], ['top', 'bottom', 'left', 'right'])
  // a lying board flipped over: still seen from above, the back at the top
  const flipped = faceDrawing({ ...board([]), rotation: { x: 180, y: 0, z: 0 } })
  assert.deepEqual([flipped.sides.top, flipped.sides.left], ['back', 'left'])
  assert.equal(new Set(Object.values(edgeSides(turned))).size, 4)
})
