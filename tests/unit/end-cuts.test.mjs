// A part's ends sawn at an angle (Board.endCuts, decision 0379): the statement in the workpiece's own terms
// (utils/endCuts.ts), the one body every reader of a cut asks (utils/partBody.ts), and the doors the statement comes
// through. Known answers, on an invented frame "Mustergestell" of two posts, two rails and a strut between them:
//  - the convention in numbers: which end, across which size, the sense of the angle, where each plane passes;
//  - the body: one cut, two cuts with a ridge, both section sizes, both ends; it is in the part's own frame, so moving
//    or turning the part does not change it, and in the room it is the part turned about the middle of its box;
//  - what does not read is refused where it is set and dropped on loading, each with its rule in words (de and en);
//    what reads but does not fit the part (a ridge outside the section, cuts that leave nothing) is not cut and said;
//  - a cut whose face is plumb or level in the room, worked out from the part's rotation; a compound cut is said;
//  - the collision check takes the real body: a fitted end is no collision, a real overlap still is;
//  - the 3D geometry is the body, with its cut-outs;
//  - through the script's door (editProject): set, refused with the rule, the file byte-identical;
//  - a split hands each end's statement to the piece that has that end, or is refused.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { app, translator } from '../../scripts/lib/app.mjs'

const {
  partFrame, endCutShape, cleanEndCuts, endCutStates, builtCutPlanes, hasEndCuts, endCutsProblem, roomCut, faceCuts, clipOutline,
  END_CUT_PROBLEMS, END_CUT_MAX_ANGLE
} = await app('renderer/src/utils/endCuts.ts')
const { localBody, partBody, bodyEdges, bodiesOverlap, bodyBounds } = await app('renderer/src/utils/partBody.ts')
const { boardCorners3D } = await app('renderer/src/utils/projection.ts')
const { detectCollisions3D, boardHitsBox, TOUCH_MM } = await app('renderer/src/utils/collision.ts')
const { buildBoardGeometry } = await app('renderer/src/utils/boardGeometry.ts')
const { validateProject, KNOWN_FIELDS } = await app('renderer/src/utils/validateProject.ts')
const { describeLoadChanges, formatLoadChange } = await app('renderer/src/utils/loadChanges.ts')
const { projectFileContent } = await app('shared/projectFile.ts')
const { useProjectStore } = await app('renderer/src/store/useProjectStore.ts')
const { setDesignLockedNotice, lockedNoticeText } = await app('renderer/src/store/designLock.ts')
const { releaseSnapshot } = await app('renderer/src/utils/release.ts')
const { partPrint } = await app('renderer/src/utils/planSetLog.ts')
const { splitPlan } = await app('renderer/src/utils/splitPart.ts')
const { editProject } = await import('../../scripts/edit-project.mjs')
const de = await translator('de'), en = await translator('en')

const board = (id, name, w, h, d, pos = [0, 0, 0], extra = {}) => ({ id, name, width: w, height: h, depth: d, position: { x: pos[0], y: pos[1], z: pos[2] }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'fichte', color: '#d2b48c', ...extra })
const r3 = (v) => Math.round(v * 1000) / 1000 + 0   // + 0: no -0
const pts = (body) => body.points.map((p) => p.map(r3).join(',')).sort()
const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps

/** The volume of a convex body from its faces (each counter-clockwise seen from outside) */
function volume(body) {
  let v = 0
  for (const f of body.faces) {
    const [a] = f.loop
    for (let i = 1; i + 1 < f.loop.length; i++) {
      const p = body.points[a], q = body.points[f.loop[i]], r = body.points[f.loop[i + 1]]
      v += p[0] * (q[1] * r[2] - q[2] * r[1]) - p[1] * (q[0] * r[2] - q[2] * r[0]) + p[2] * (q[0] * r[1] - q[1] * r[0])
    }
  }
  return v / 6
}

// a batten 1000 long along x, 60 high, 40 deep: the cut list's length is its width (x), its width its height (y), its
// thickness its depth (z)
const batten = (endCuts, extra = {}) => board('latte', 'Latte', 1000, 60, 40, [0, 0, 0], { ...(endCuts ? { endCuts } : {}), ...extra })
const one = (end, across, angle, long) => ({ end, across, cuts: [{ angle, long }] })
const two = (end, across, a, b, ridge) => ({ end, across, cuts: [{ angle: a, long: 'max' }, { angle: b, long: 'min' }], ridge })

test('the frame: the length is the longer side of the face, as the cut list has it', () => {
  assert.deepEqual(partFrame(batten()), { lengthAxis: 'width', widthAxis: 'height', thicknessAxis: 'depth', length: 1000, width: 60, thickness: 40 })
  // a batten standing: its length is its height; lying front to back: its depth
  assert.deepEqual(partFrame(board('p', 'Pfosten', 60, 800, 40)), { lengthAxis: 'height', widthAxis: 'width', thicknessAxis: 'depth', length: 800, width: 60, thickness: 40 })
  assert.deepEqual(partFrame(board('q', 'Querlatte', 60, 40, 900)), { lengthAxis: 'depth', widthAxis: 'width', thicknessAxis: 'height', length: 900, width: 60, thickness: 40 })
})

test('one cut across the width: the long point keeps the length, the short point lies back by width × tan(angle)', () => {
  // end "max" (x = 1000), 45°, the long point on the edge at the far side of the width (y = 60)
  const b = batten([one('max', 'width', 45, 'max')])
  const body = partBody(b)
  assert.equal(body.cut, true)
  assert.deepEqual(pts(body), ['0,0,0', '0,0,40', '0,60,0', '0,60,40', '1000,60,0', '1000,60,40', '940,0,0', '940,0,40'].sort())
  assert.equal(body.faces.length, 6)
  const face = body.faces.find((f) => f.cut)
  assert.deepEqual(face.cut, { end: 'max', index: 0 })
  assert.deepEqual(face.normal.map(r3), [0.707, -0.707, 0])
  assert.ok(near(volume(body), 1000 * 60 * 40 - 0.5 * 60 * 60 * 40, 1e-3))
  // the same cut with its long point on the near edge (y = 0), and at the other end
  assert.deepEqual(pts(partBody(batten([one('max', 'width', 45, 'min')]))), ['0,0,0', '0,0,40', '0,60,0', '0,60,40', '1000,0,0', '1000,0,40', '940,60,0', '940,60,40'].sort())
  assert.deepEqual(pts(partBody(batten([one('min', 'width', 45, 'max')]))), ['0,60,0', '0,60,40', '60,0,0', '60,0,40', '1000,0,0', '1000,0,40', '1000,60,0', '1000,60,40'].sort())
  // 30°: the short point lies back by 60 × tan 30° = 34.641
  const p = builtCutPlanes(batten([one('max', 'width', 30, 'max')]))[0]
  assert.equal(r3(p.setBack), 34.641)
  assert.equal(p.longAt, 60)
})

test('one cut across the thickness: the points lie on the two faces', () => {
  // the long point on the face at the far side of the thickness (z = 40), the short one 40 × tan 20° = 14.559 back
  const body = partBody(batten([one('max', 'thickness', 20, 'max')]))
  assert.deepEqual(pts(body), ['0,0,0', '0,0,40', '0,60,0', '0,60,40', '1000,0,40', '1000,60,40', '985.441,0,0', '985.441,60,0'].sort())
  assert.deepEqual(body.faces.find((f) => f.cut).normal.map(r3), [0.94, 0, -0.342])
})

test('two cuts that meet in a ridge: both keep the length at the ridge and fall away to their sides', () => {
  // the ridge 20 from the near edge of the width: 30° toward that edge, 40° toward the far one
  const b = batten([two('max', 'width', 30, 40, 20)])
  const body = partBody(b)
  assert.equal(body.faces.filter((f) => f.cut).length, 2)
  // the ridge at the full length; the near edge 20 × tan 30° = 11.547 back, the far one 40 × tan 40° = 33.564
  assert.deepEqual(pts(body), ['0,0,0', '0,0,40', '0,60,0', '0,60,40', '1000,20,0', '1000,20,40', '988.453,0,0', '988.453,0,40', '966.436,60,0', '966.436,60,40'].sort())
  const [toMin, toMax] = builtCutPlanes(b)
  assert.deepEqual([toMin.cut.long, r3(toMin.setBack), toMin.longAt], ['max', 11.547, 20])
  assert.deepEqual([toMax.cut.long, r3(toMax.setBack), toMax.longAt], ['min', 33.564, 20])
  assert.ok(near(volume(body), 1000 * 60 * 40 - 0.5 * 20 * 11.547005 * 40 - 0.5 * 40 * 33.563985 * 40, 1e-2))
})

test('a cut belongs to the workpiece: moving or turning the part does not change it, and in the room it turns with the part', () => {
  const cuts = [two('max', 'width', 30, 40, 20), one('min', 'thickness', 25, 'min')]
  const still = batten(cuts)
  for (const rotation of [{ x: 30, y: 0, z: 0 }, { x: 0, y: 30, z: 0 }, { x: 0, y: 0, z: 30 }, { x: 20, y: -35, z: 50 }]) {
    const turned = { ...batten(cuts), position: { x: 300, y: -40, z: 75 }, rotation }
    assert.deepEqual(localBody(turned), localBody(still), JSON.stringify(rotation))
    // every point of the body is a point of the box turned the same way: it lies in all six faces of that box
    const corners = boardCorners3D(turned)
    const c = [0, 1, 2].map((k) => corners.reduce((s, p) => s + [p.x, p.y, p.z][k], 0) / 8)
    const axis = (i, j) => { const v = [corners[j].x - corners[i].x, corners[j].y - corners[i].y, corners[j].z - corners[i].z]; const l = Math.hypot(...v); return v.map((k) => k / l) }
    const axes = [axis(0, 1), axis(0, 3), axis(0, 4)], half = [500, 30, 20]
    const body = partBody(turned)
    for (const p of body.points) axes.forEach((a, k) => assert.ok(Math.abs((p[0] - c[0]) * a[0] + (p[1] - c[1]) * a[1] + (p[2] - c[2]) * a[2]) <= half[k] + 1e-6))
    // the ridge is the middle of the box plus its own place, turned: at the far end of the length, 20 − 30 across
    const ridge = (t) => [0, 1, 2].map((k) => c[k] + 500 * axes[0][k] - 10 * axes[1][k] + t * axes[2][k])
    for (const t of [-20, 20]) assert.ok(body.points.some((p) => p.every((v, k) => near(v, ridge(t)[k], 1e-6))), 'the ridge turned with the part')
    assert.ok(near(volume(body), volume(partBody(still)), 1e-3))
    // its faces look away from the body: every point lies behind every face
    for (const f of body.faces) for (const p of body.points) assert.ok((p[0] - body.points[f.loop[0]][0]) * f.normal[0] + (p[1] - body.points[f.loop[0]][1]) * f.normal[1] + (p[2] - body.points[f.loop[0]][2]) * f.normal[2] <= 1e-6)
  }
})

test('a part without the field is its box, corner for corner', () => {
  for (const b of [batten(), batten([]), { ...batten(), rotation: { x: 12, y: 40, z: -7 }, position: { x: 5, y: 6, z: 7 } }]) {
    const body = partBody(b)
    assert.equal(body.cut, false)
    assert.equal(hasEndCuts(b), false)
    assert.deepEqual(endCutStates(b), [])
    assert.equal(body.faces.length, 6)
    assert.deepEqual(pts(body), boardCorners3D(b).map((p) => [p.x, p.y, p.z].map(r3).join(',')).sort())
    assert.equal(bodyEdges(body).length, 12)
  }
})

test('a statement that does not read: each rule, refused with its words in both languages', () => {
  const ok = one('max', 'width', 45, 'max')
  const cases = [
    [{ ...ok, end: 'top' }, 'end'], [{ ...ok, across: 'height' }, 'across'], [{ ...ok, cuts: [] }, 'count'],
    [{ ...ok, cuts: [ok.cuts[0], ok.cuts[0], ok.cuts[0]] }, 'count'], [one('max', 'width', 0, 'max'), 'angle'], [one('max', 'width', 90, 'max'), 'angle'],
    [one('max', 'width', -5, 'max'), 'angle'], [one('max', 'width', NaN, 'max'), 'angle'], [one('max', 'width', '45', 'max'), 'angle'],
    [one('max', 'width', 45, 'left'), 'long'], [{ ...two('max', 'width', 30, 40, 20), cuts: [{ angle: 30, long: 'max' }, { angle: 40, long: 'max' }] }, 'sameSide'],
    [two('max', 'width', 30, 40, undefined), 'ridgeMissing'], [two('max', 'width', 30, 40, 0), 'ridgeMissing'], [{ ...ok, ridge: 20 }, 'ridgeAlone']
  ]
  for (const [s, why] of cases) {
    assert.equal(endCutShape(s), why, JSON.stringify(s))
    assert.deepEqual(endCutsProblem(batten([s])), { problem: why, ...(s.end === 'max' ? { end: 'max' } : {}) })
    assert.deepEqual(cleanEndCuts([s]), [], 'dropped whole on loading, never repaired')
  }
  assert.equal(endCutShape(ok), null)
  assert.equal(endCutShape(one('max', 'width', END_CUT_MAX_ANGLE, 'max')), null)
  // one statement per end: the second is the one that does not read
  assert.deepEqual(endCutsProblem(batten([ok, one('max', 'thickness', 10, 'min')])), { problem: 'twice', end: 'max' })
  assert.deepEqual(cleanEndCuts([ok, one('max', 'thickness', 10, 'min'), one('min', 'width', 10, 'min')]), [ok, one('min', 'width', 10, 'min')])
  assert.deepEqual(endCutsProblem({ ...batten(), endCuts: { end: 'max' } }), { problem: 'end' })
  assert.equal(endCutsProblem({ ...batten(), endCuts: null }), null, 'null: the field taken away')
  // every rule has its sentence, and the store's notice says it
  for (const p of END_CUT_PROBLEMS) {
    for (const t of [de, en]) {
      assert.notEqual(t(`endCut.problem.${p}`), `endCut.problem.${p}`, p)
      assert.ok(lockedNoticeText(t, `endCuts.${p}`).includes(t(`endCut.problem.${p}`)), p)
    }
  }
  assert.equal(lockedNoticeText(de, 'endCuts.angle'), 'Nicht übernommen: der Winkel muss über 0° und höchstens 89° sein')
  assert.equal(lockedNoticeText(en, 'endCuts.nothingLeft'), 'Not taken: the cuts of the two ends meet: along one edge nothing of the part would be left')
})

test('a statement that does not fit the part is not cut, and says so: a ridge outside the section, cuts that leave nothing', () => {
  // the ridge on the far edge or past it: that end stays square, the other end is cut
  const outside = batten([two('max', 'width', 30, 40, 60), one('min', 'width', 45, 'min')])
  assert.deepEqual(endCutStates(outside).map((s) => [s.statement.end, s.problem]), [['max', 'ridgeOutside'], ['min', undefined]])
  assert.deepEqual(endCutsProblem(outside), { problem: 'ridgeOutside', end: 'max' })
  assert.equal(partBody(outside).faces.filter((f) => f.cut).length, 1)
  assert.equal(endCutsProblem(batten([two('max', 'thickness', 30, 40, 39.9)])), null, 'inside the thickness')
  assert.deepEqual(endCutsProblem(batten([two('max', 'thickness', 30, 40, 40)])), { problem: 'ridgeOutside', end: 'max' })
  // a short piece 100 long with 45° at both ends, the long points on the same edge: the short edge keeps 100 − 2 × 60 < 0
  const short = (cuts) => board('klotz', 'Klotz', 100, 60, 40, [0, 0, 0], { endCuts: cuts })
  const gone = short([one('max', 'width', 45, 'max'), one('min', 'width', 45, 'max')])
  assert.deepEqual(endCutStates(gone).map((s) => s.problem), ['nothingLeft', 'nothingLeft'])
  assert.deepEqual(endCutsProblem(gone), { problem: 'nothingLeft', end: 'max' })
  assert.equal(hasEndCuts(gone), false)
  assert.equal(partBody(gone).cut, false, 'neither end is cut: the part is drawn and measured as its box')
  assert.deepEqual(pts(partBody(gone)), boardCorners3D(gone).map((p) => [p.x, p.y, p.z].map(r3).join(',')).sort())
  // 120.1 long: something is left, and the body is a real solid
  const left = board('klotz', 'Klotz', 120.1, 60, 40, [0, 0, 0], { endCuts: [one('max', 'width', 45, 'max'), one('min', 'width', 45, 'max')] })
  assert.equal(endCutsProblem(left), null)
  assert.ok(volume(partBody(left)) > 0)
  assert.ok(partBody(left).points.some((p) => near(p[0], 60) && near(p[1], 0)) && partBody(left).points.some((p) => near(p[0], 60.1) && near(p[1], 0)), 'its short edge is 0.1 long')
  // a part made narrower after its ridge was set: the statement stays in the file and is said, not dropped
  const narrower = validateProject({ assemblies: [{ id: 'a', name: 'Gestell', visible: true, boards: [{ ...batten([two('max', 'width', 30, 40, 50)]), height: 45 }], joints: [] }] })
  assert.deepEqual(narrower.assemblies[0].boards[0].endCuts, [two('max', 'width', 30, 40, 50)])
  assert.deepEqual(endCutStates(narrower.assemblies[0].boards[0]).map((s) => s.problem), ['ridgeOutside'])
})

// ── The frame: a strut whose head sits in the corner of a post and a rail, and whose foot stands on a rail ──────────
const ANGLE = 55, W = 60, T = 40, RIDGE = 30
const rad = (d) => (d * Math.PI) / 180
// the corner the head sits in: the right post's inner face (x = 700) under the top rail (y = 740); the bottom rail's top at y = 60
const CORNER = [700, 740], FLOOR = 60
/** The strut: turned ANGLE about z, its ridge in the corner, the long point of its foot on the bottom rail */
function strut(cut = true, shift = [0, 0]) {
  const d = [Math.cos(rad(ANGLE)), Math.sin(rad(ANGLE))], n = [-d[1], d[0]]
  // from the long point of the level foot (l = 0, w = W) up to the ridge (l = L, w = RIDGE): L sin + (RIDGE − W) cos
  const L = ((CORNER[1] - FLOOR) + (W - RIDGE) * Math.cos(rad(ANGLE))) / Math.sin(rad(ANGLE))
  // the corner of the stock at l = 0, w = 0, then the middle of the box
  const o = [CORNER[0] - L * d[0] - RIDGE * n[0], CORNER[1] - L * d[1] - RIDGE * n[1]]
  const c = [o[0] + (L / 2) * d[0] + (W / 2) * n[0], o[1] + (L / 2) * d[1] + (W / 2) * n[1]]
  return board('strebe', 'Strebe', L, W, T, [c[0] - L / 2 + shift[0], c[1] - W / 2 + shift[1], 0], {
    rotation: { x: 0, y: 0, z: ANGLE },
    ...(cut ? { endCuts: [
      // the head: a plumb cut against the post and a level cut under the rail, meeting in the corner
      { end: 'max', across: 'width', cuts: [{ angle: ANGLE, long: 'max' }, { angle: 90 - ANGLE, long: 'min' }], ridge: RIDGE },
      // the foot: a level cut that stands on the bottom rail
      { end: 'min', across: 'width', cuts: [{ angle: 90 - ANGLE, long: 'max' }] }
    ] } : {})
  })
}
const frame = (s) => [
  board('pl', 'Pfosten links', 60, 800, T, [0, 0, 0]), board('pr', 'Pfosten rechts', 60, 800, T, [700, 0, 0]),
  board('ro', 'Riegel oben', 640, 60, T, [60, 740, 0]), board('ru', 'Riegel unten', 640, 60, T, [60, 0, 0]), s
]

test('the strut of the frame: its head lies in the corner with a plumb and a level face, its foot stands level', () => {
  const s = strut()
  assert.equal(endCutsProblem(s), null)
  const body = partBody(s)
  const faces = Object.fromEntries(body.faces.filter((f) => f.cut).map((f) => [`${f.cut.end}${f.cut.index}`, f]))
  // plumb against the post: its normal looks along +x; level under the rail: +y; the foot: −y
  assert.deepEqual(faces.max0.normal.map(r3), [1, 0, 0])
  assert.deepEqual(faces.max1.normal.map(r3), [0, 1, 0])
  assert.deepEqual(faces.min0.normal.map(r3), [0, -1, 0])
  for (const i of faces.max0.loop) assert.ok(near(body.points[i][0], 700))
  for (const i of faces.max1.loop) assert.ok(near(body.points[i][1], 740))
  for (const i of faces.min0.loop) assert.ok(near(body.points[i][1], 60))
  // the ridge is the corner, and nothing of the body lies past the post, the rail or the bottom rail's top
  assert.ok(body.points.some((p) => near(p[0], 700) && near(p[1], 740)))
  const { min, max } = bodyBounds(body)
  assert.deepEqual([r3(max[0]), r3(max[1]), r3(min[1])], [700, 740, 60])
})

test('a cut whose face is plumb or level in the room, from the part\'s rotation; a compound cut is said', () => {
  const s = strut(false)
  assert.deepEqual(roomCut(s, 'max', 'plumb'), { across: 'width', angle: 55, long: 'max' })
  assert.deepEqual(roomCut(s, 'max', 'level'), { across: 'width', angle: 35, long: 'min' })
  assert.deepEqual(roomCut(s, 'min', 'level'), { across: 'width', angle: 35, long: 'max' })
  assert.deepEqual(roomCut(s, 'min', 'plumb'), { across: 'width', angle: 55, long: 'min' })
  // a batten lying front to back (its length along z), turned about x: it leans across its thickness
  const lying = (rotation) => board('q', 'Querlatte', 60, 40, 900, [0, 300, 0], { rotation })
  const overX = lying({ x: 30, y: 0, z: 0 })
  assert.deepEqual(roomCut(overX, 'max', 'plumb').across, 'thickness')
  assert.equal(roomCut(overX, 'max', 'plumb').angle, 30)
  assert.equal(roomCut(overX, 'max', 'level').angle, 60)
  // every answer, set as the part's cut, gives a face that is plumb (its normal lies level) or level (its normal is the vertical)
  const turns = [s, overX, lying({ x: -40, y: 0, z: 0 }), { ...s, rotation: { x: 0, y: 0, z: -20 } }, { ...s, rotation: { x: 0, y: 0, z: 200 } },
    board('p', 'Pfosten', 60, 800, 40, [0, 0, 0], { rotation: { x: 10, y: 0, z: 0 } }), board('p', 'Pfosten', 60, 800, 40, [0, 0, 0], { rotation: { x: 0, y: 0, z: -12 } })]
  let asked = 0
  for (const b of turns) for (const end of ['min', 'max']) for (const kind of ['plumb', 'level']) {
    const r = roomCut(b, end, kind)
    assert.ok(!('problem' in r), `${JSON.stringify(b.rotation)} ${end} ${kind}: ${r.problem}`)
    const face = partBody({ ...b, endCuts: [{ end, across: r.across, cuts: [{ angle: r.angle, long: r.long }] }] }).faces.find((f) => f.cut)
    assert.ok(face, 'the cut is built')
    if (kind === 'level') assert.ok(near(Math.abs(face.normal[1]), 1, 1e-6), `${JSON.stringify(b.rotation)} ${end} level`)
    else assert.ok(near(face.normal[1], 0, 1e-6), `${JSON.stringify(b.rotation)} ${end} plumb`)
    asked++
  }
  assert.equal(asked, 28)
  // turned about its own length it still lies level: nothing to fill
  assert.deepEqual(roomCut(lying({ x: 0, y: 0, z: 25 }), 'min', 'plumb'), { problem: 'square' })
  // a part that leans across its width and its thickness at once: a compound cut, which the model does not hold
  const both = lying({ x: 30, y: 0, z: 20 })
  assert.deepEqual(roomCut(both, 'max', 'level'), { problem: 'compound' })
  assert.deepEqual(roomCut(both, 'max', 'plumb'), { problem: 'compound' })
  // a part that lies level: its square end is plumb, a level face would run along it; a part that stands: the other way round
  assert.deepEqual(roomCut(batten(), 'max', 'plumb'), { problem: 'square' })
  assert.deepEqual(roomCut(batten(), 'max', 'level'), { problem: 'along' })
  assert.deepEqual(roomCut({ ...batten(), rotation: { x: 0, y: 40, z: 0 } }, 'min', 'plumb'), { problem: 'square' })
  const post = board('p', 'Pfosten', 60, 800, 40)
  assert.deepEqual(roomCut(post, 'max', 'level'), { problem: 'square' })
  assert.deepEqual(roomCut(post, 'max', 'plumb'), { problem: 'along' })
  // nearly lying: the level face would lie more than 89° from the square end
  assert.deepEqual(roomCut({ ...batten(), rotation: { x: 0, y: 0, z: 0.5 } }, 'max', 'level'), { problem: 'steep' })
  for (const p of ['compound', 'square', 'along', 'steep']) for (const t of [de, en]) assert.notEqual(t(`endCut.room.problem.${p}`), `endCut.room.problem.${p}`)
})

test('the collision check takes the real body: a fitted end is no collision, a real overlap still is', () => {
  const pair = (c) => [c.boardIdA, c.boardIdB].sort().join('+')
  // the strut as cut: its faces lie on the post and the rails
  assert.deepEqual(detectCollisions3D(frame(strut())), [])
  // the same strut with square ends: the corners of its box reach into the post and both rails
  assert.deepEqual(detectCollisions3D(frame(strut(false))).map(pair).sort(), ['pr+strebe', 'ro+strebe', 'ru+strebe'])
  // pushed 10 mm into the post: a collision with the post, and with nothing else; its box is the body's, 10 mm deep
  const pushed = detectCollisions3D(frame(strut(true, [10, 0])))
  assert.deepEqual(pushed.map(pair), ['pr+strebe'])
  assert.deepEqual([r3(pushed[0].overlapAABB.minX), r3(pushed[0].overlapAABB.maxX)], [700, 710])
  // lifted 5 mm into the top rail
  assert.deepEqual(detectCollisions3D(frame(strut(true, [0, 5]))).map(pair), ['ro+strebe'])
  // a block where the strut's box has a corner that the foot's cut takes away: clear of the strut as cut, in the way of the square one
  const foot = bodyBounds(partBody(strut())).min
  const block = board('klotz', 'Klotz', 20, 20, T, [foot[0] - 2, FLOOR - 20.5, 0])
  assert.deepEqual(detectCollisions3D([strut(), block]), [])
  assert.deepEqual(detectCollisions3D([strut(false), block]).map(pair), ['klotz+strebe'])
  // the room's elements are asked the same way
  const postBox = { minX: 700, maxX: 760, minY: 0, maxY: 800, minZ: 0, maxZ: T }
  assert.equal(boardHitsBox(strut(), postBox), false)
  assert.equal(boardHitsBox(strut(false), postBox), true)
  assert.equal(boardHitsBox(strut(true, [10, 0]), postBox), true)
})

test('with nothing stated the new path and the old one agree: two boxes overlap as bodies exactly where they overlap as boxes', () => {
  // a fixed run of invented pairs: turned every which way, apart, touching and overlapping
  let seed = 7
  const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648 }
  let overlapping = 0, apart = 0
  for (let i = 0; i < 400; i++) {
    const turn = () => (i % 3 === 0 ? { x: 0, y: 0, z: 0 } : { x: Math.round(rnd() * 360), y: Math.round(rnd() * 360), z: Math.round(rnd() * 360) })
    const a = board('a', 'A', 40 + rnd() * 300, 20 + rnd() * 200, 20 + rnd() * 200, [0, 0, 0], { rotation: turn() })
    const b = board('b', 'B', 40 + rnd() * 300, 20 + rnd() * 200, 20 + rnd() * 200, [rnd() * 380 - 150, rnd() * 260 - 100, rnd() * 260 - 100], { rotation: turn() })
    const asBoxes = detectCollisions3D([a, b]).length > 0
    assert.equal(bodiesOverlap(partBody(a), partBody(b), TOUCH_MM), asBoxes, `pair ${i}`)
    if (asBoxes) overlapping++
    else apart++
  }
  assert.ok(overlapping > 80 && apart > 80, `${overlapping} overlapping, ${apart} apart`)
  // two parts that touch with a face are apart either way
  const x = board('a', 'A', 100, 50, 50), y = board('b', 'B', 100, 50, 50, [100, 0, 0])
  assert.equal(bodiesOverlap(partBody(x), partBody(y), TOUCH_MM), false)
  assert.deepEqual(detectCollisions3D([x, y]), [])
})

test('the 3D geometry is the body: a box without the field, the cut solid with it, cut-outs kept', () => {
  const box = buildBoardGeometry(batten())
  assert.equal(box.type, 'BoxGeometry')
  assert.equal(buildBoardGeometry(batten([])).type, 'BoxGeometry')
  const cut = batten([one('max', 'width', 45, 'max')])
  const geo = buildBoardGeometry(cut)
  const p = geo.getAttribute('position')
  // five quads and one cut quad: twelve triangles, centred like the box, none of it past the cut
  assert.equal(p.count, 36)
  assert.ok(geo.getAttribute('normal'))
  geo.computeBoundingBox()
  assert.deepEqual([geo.boundingBox.min.x, geo.boundingBox.max.x, geo.boundingBox.min.y, geo.boundingBox.max.y], [-500, 500, -30, 30])
  const [plane] = builtCutPlanes(cut)
  for (let i = 0; i < p.count; i++) assert.ok(plane.n[0] * p.getX(i) + plane.n[1] * p.getY(i) + plane.n[2] * p.getZ(i) <= plane.d + 1e-3)
  // the triangles look outward: the volume they close is the body's
  let v = 0
  for (let i = 0; i < p.count; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => [p.getX(i + k), p.getY(i + k), p.getZ(i + k)])
    v += a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])
  }
  assert.ok(near(v / 6, volume(partBody(cut)), 1))
  // with a hole and a notch: still the extruded outline, less what lies past the cut, closed by the cut face
  const holed = batten([one('max', 'width', 45, 'max')], { cutouts: [{ id: 'c', x: 200, z: 18, width: 60, depth: 20 }, { id: 'n', x: 400, z: 0, width: 50, depth: 15 }] })
  const g2 = buildBoardGeometry(holed)
  const q = g2.getAttribute('position')
  assert.ok(q.count > 36)
  for (let i = 0; i < q.count; i++) assert.ok(plane.n[0] * q.getX(i) + plane.n[1] * q.getY(i) + plane.n[2] * q.getZ(i) <= plane.d + 1e-3)
  let v2 = 0
  for (let i = 0; i < q.count; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => [q.getX(i + k), q.getY(i + k), q.getZ(i + k)])
    v2 += a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])
  }
  assert.ok(near(v2 / 6, volume(partBody(cut)) - 60 * 20 * 40 - 50 * 15 * 40, 2), 'the body less its two cut-outs')
})

test('on the face: a cut across the width cuts the outline, one across the thickness is a line on the face of its short point', () => {
  // the batten's face is width × height (u = x, v = y)
  const across = faceCuts(batten([one('max', 'width', 45, 'max'), one('min', 'thickness', 20, 'min')]))
  assert.equal(across.halfPlanes.length, 1)
  const outline = clipOutline([[0, 0], [1000, 0], [1000, 60], [0, 60]], across.halfPlanes).map(([u, v]) => [r3(u), r3(v)])
  assert.deepEqual(outline, [[0, 0], [940, 0], [1000, 60], [0, 60]])
  // the foot across the thickness, its long point on the near face: the short point lies on the far face, 14.559 in
  assert.deepEqual(across.lines.map((l) => [r3(l.u0), l.v0, r3(l.u1), l.v1, l.face]), [[14.559, 0, 14.559, 60, 'max']])
  assert.deepEqual(faceCuts(batten()), { halfPlanes: [], lines: [] })
})

test('the field in the file: kept as stated, dropped whole and said where it does not read; a release and a plan set hold it', () => {
  assert.ok(KNOWN_FIELDS.board.has('endCuts'))
  assert.deepEqual([...KNOWN_FIELDS.endCut].sort(), ['across', 'cuts', 'end', 'ridge'])
  assert.deepEqual([...KNOWN_FIELDS.endCutFace].sort(), ['angle', 'long'])
  const good = [two('max', 'width', 30, 40, 20), one('min', 'thickness', 25, 'min')]
  const raw = { id: 'p', name: 'Mustergestell', assemblies: [{ id: 'a', name: 'Gestell', visible: true, boards: [
    batten(good), { ...batten([one('max', 'width', 95, 'max'), one('min', 'width', 10, 'max'), { ...one('min', 'width', 12, 'max') }]), id: 'zwei', name: 'Zweite' },
    { ...batten([{ ...one('max', 'width', 45, 'max'), neu: 1, cuts: [{ angle: 45, long: 'max', auch: true }] }]), id: 'drei', name: 'Dritte' }
  ], joints: [] }] }
  const loaded = validateProject(structuredClone(raw))
  const [a, b, c] = loaded.assemblies[0].boards
  assert.deepEqual(a.endCuts, good)
  assert.deepEqual(b.endCuts, [one('min', 'width', 10, 'max')])
  // fields the app does not know stay, on the statement and on its cut, and are named
  assert.deepEqual(c.endCuts, [{ end: 'max', across: 'width', neu: 1, cuts: [{ angle: 45, long: 'max', auch: true }] }])
  const lines = describeLoadChanges(raw, loaded).filter((x) => /endCuts/.test(x.field))
  assert.deepEqual(lines.map((x) => [x.kind, x.where, x.field]), [
    ['removed', 'Zweite', 'endCuts[0]'], ['removed', 'Zweite', 'endCuts[2]'], ['unknown', 'Dritte', 'endCuts[0].cuts[0].auch'], ['unknown', 'Dritte', 'endCuts[0].neu']
  ])
  assert.equal(formatLoadChange(lines[0], 'de'), 'Zweite: Schrägschnitt 1 entfernt (max · width · 95° max – der Winkel muss über 0° und höchstens 89° sein)')
  assert.equal(formatLoadChange(lines[0], 'en'), 'Zweite: end cut 1 removed (max · width · 95° max – the angle must be above 0° and at most 89°)')
  // a second statement for an end reads by itself: it is named with what it holds
  assert.equal(formatLoadChange(lines[1], 'de'), 'Zweite: Schrägschnitt 3 entfernt (min · width · 12° max)')
  // a field of a statement in words
  assert.equal(formatLoadChange({ kind: 'changed', where: 'Latte', field: 'endCuts[0].cuts[1].angle', before: 40, after: 42 }, 'de'), 'Latte: Schrägschnitt 1, Schnitt 2, Winkel 40 → 42')
  assert.equal(formatLoadChange({ kind: 'changed', where: 'Latte', field: 'endCuts[0].ridge', before: 20, after: 22 }, 'en'), 'Latte: end cut 1, ridge 20 → 22')
  // saved and opened again: nothing to report
  const again = JSON.parse(projectFileContent(loaded))
  assert.deepEqual(describeLoadChanges(again, validateProject(structuredClone(again))).filter((x) => x.kind !== 'unknown'), [])
  // a release for cutting and a printed plan set notice a cut, and a part without one keeps the print it had
  const project = (cuts) => ({ assemblies: [{ id: 'a', name: 'Gestell', visible: true, boards: [{ ...batten(cuts), partNo: 1 }], joints: [] }], customMaterials: [], customHardware: [], keyDimensions: [] })
  const hash = (cuts) => releaseSnapshot(project(cuts)).parts.latte.groups
  assert.deepEqual(hash(undefined), hash([]), 'an empty list is nothing stated')
  assert.notEqual(hash(undefined).machining, hash(good).machining)
  assert.equal(hash(undefined).size, hash(good).size)
  assert.equal(partPrint(batten(), 'Latte').o, partPrint(batten([]), 'Latte').o)
  assert.notEqual(partPrint(batten(), 'Latte').o, partPrint(batten(good), 'Latte').o)
})

test('the store\'s door: a cut that does not read or does not fit is refused with its rule; a part that is resized keeps its cut', () => {
  const said = []
  setDesignLockedNotice((kind) => said.push(kind))
  const store = useProjectStore
  store.getState().loadProject({ id: 'p', name: 'Mustergestell', assemblies: [{ id: 'a', name: 'Gestell', visible: true, boards: [batten()], joints: [] }] })
  const part = () => store.getState().project.assemblies[0].boards[0]
  const good = [two('max', 'width', 30, 40, 50)]
  store.getState().updateBoard('a', 'latte', { endCuts: good })
  assert.deepEqual(part().endCuts, good)
  assert.deepEqual(said, [])
  for (const [cuts, why] of [[[one('max', 'width', 90, 'max')], 'angle'], [[two('max', 'width', 30, 40, 60)], 'ridgeOutside'], [[one('max', 'width', 89, 'max'), one('min', 'width', 89, 'max')], 'nothingLeft'],
    [[one('max', 'width', 10, 'max'), one('max', 'width', 12, 'max')], 'twice']]) {
    const before = store.getState().project
    store.getState().updateBoard('a', 'latte', { endCuts: cuts })
    assert.equal(store.getState().project, before, `${why}: nothing changed`)
    assert.equal(said.pop(), `endCuts.${why}`)
  }
  // made narrower than its ridge allows: the size is taken, the statement stays, and it is said where it is read
  store.getState().updateBoard('a', 'latte', { height: 45 })
  assert.equal(part().height, 45)
  assert.deepEqual(part().endCuts, good)
  assert.deepEqual(said, [])
  assert.deepEqual(endCutStates(part()).map((s) => s.problem), ['ridgeOutside'])
  // a copy of the part carries the statement with it, also while it does not fit
  const copy = store.getState().duplicateBoard('a', 'latte')
  assert.ok(copy)
  assert.deepEqual(said, [])
  // taken away
  store.getState().updateBoard('a', 'latte', { endCuts: undefined })
  assert.equal(part().endCuts, undefined)
  // a new part may bring a cut, and one that does not read is refused
  assert.equal(store.getState().addBoard('a', { ...batten([one('min', 'width', 45, 'max')]), name: 'Neu' }) !== '', true)
  assert.equal(store.getState().addBoard('a', { ...batten([one('min', 'width', 45, 'oben')]), name: 'Falsch' }), '')
  assert.equal(said.pop(), 'endCuts.long')
  setDesignLockedNotice(() => {})
})

test('through the script\'s door: set, refused with the rule, and the file stays byte for byte', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'abrichten-endcuts-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const file = join(dir, 'Mustergestell.abrichten.json')
  const saved = validateProject({ id: 'p', name: 'Mustergestell', assemblies: [{ id: 'a', name: 'Gestell', visible: true, boards: [{ ...strut(false), partNo: 1 }], joints: [] }] })
  await writeFile(file, projectFileContent(saved))
  const sha = async () => createHash('sha256').update(await readFile(file)).digest('hex')
  const set = (endCuts) => ({ action: 'updateBoard', args: ['a', 'strebe', { endCuts }] })
  const cuts = strut().endCuts
  const done = await editProject(file, { expectedSha256: await sha(), actions: [set(cuts)] }, { ignoreAppState: true })
  assert.equal(done.ok, true, JSON.stringify(done.error))
  assert.deepEqual(JSON.parse(await readFile(file, 'utf8')).assemblies[0].boards[0].endCuts, cuts)
  assert.ok(done.changes.some((c) => /Schrägschnitt/.test(c.text)), 'the change is said in the load report\'s words')
  // each rule refuses, in its words, and the file is as it was
  const before = await sha()
  const refusals = [
    [[{ ...cuts[0], ridge: 80 }], 'der First liegt nicht im Querschnitt'],
    [[{ end: 'min', across: 'width', cuts: [{ angle: 0, long: 'max' }] }], 'der Winkel muss über 0° und höchstens 89° sein'],
    [[cuts[1], { ...cuts[1], cuts: [{ angle: 10, long: 'min' }] }], 'ein Ende hat höchstens eine Angabe'],
    [[{ end: 'max', across: 'width', cuts: [{ angle: 89, long: 'max' }] }, { end: 'min', across: 'width', cuts: [{ angle: 89, long: 'max' }] }], 'die Schnitte der beiden Enden treffen sich: an einer Kante bliebe vom Teil nichts']
  ]
  for (const [bad, words] of refusals) {
    const refused = await editProject(file, { expectedSha256: before, actions: [set(bad)] }, { ignoreAppState: true })
    assert.equal(refused.ok, false, words)
    assert.equal(refused.error.code, 'rule')
    assert.equal(refused.error.message, `Nicht übernommen: ${words}`)
    assert.equal(await sha(), before)
  }
  const english = await editProject(file, { expectedSha256: before, actions: [set(refusals[0][0])] }, { ignoreAppState: true, lang: 'en' })
  assert.equal(english.error.message, 'Not taken: the ridge does not lie within the section')
  // null takes the cuts away again
  const off = await editProject(file, { expectedSha256: before, actions: [set(null)] }, { ignoreAppState: true })
  assert.equal(off.ok, true, JSON.stringify(off.error))
  assert.equal(JSON.parse(await readFile(file, 'utf8')).assemblies[0].boards[0].endCuts ?? null, null)
})

test('a split hands each end\'s statement to the piece that has the end, and is refused where it cannot', () => {
  const foot = one('min', 'width', 30, 'max'), head = two('max', 'width', 30, 40, 20)
  const project = (cuts) => ({ assemblies: [{ id: 'a', name: 'Gestell', visible: true, boards: [batten(cuts)], joints: [] }] })
  // across its length, at 400: the piece with the start of the length keeps the foot, the other the head
  const plan = splitPlan(project([foot, head]), 'latte', { axis: 'x', at: 400 })
  assert.deepEqual([plan.first.width, plan.first.endCuts], [400, [foot]])
  assert.deepEqual([plan.second.width, plan.second.endCuts], [600, [head]])
  assert.equal(endCutsProblem(plan.first), null)
  // one statement only: the other piece has two square ends
  const single = splitPlan(project([head]), 'latte', { axis: 'x', at: 400 })
  assert.equal(single.first.endCuts, undefined)
  assert.deepEqual(single.second.endCuts, [head])
  // along its length (a rip), and a piece so short that another size becomes its length: refused, in words
  assert.deepEqual(splitPlan(project([foot, head]), 'latte', { axis: 'y', at: 30 }), { problem: 'endCuts' })
  assert.deepEqual(splitPlan(project([foot, head]), 'latte', { axis: 'x', at: 30 }), { problem: 'endCuts' })
  assert.match(de('modelling.split.problem.endCuts'), /Schrägschnitte: Es wird nur quer zu seiner Länge geteilt/)
  assert.match(en('modelling.split.problem.endCuts'), /end cuts: it is split across its length only/)
  // a part without cuts splits as before, either way
  assert.equal('problem' in splitPlan(project(undefined), 'latte', { axis: 'y', at: 30 }), false)
  assert.equal('endCuts' in splitPlan(project(undefined), 'latte', { axis: 'x', at: 400 }).first, false)
})

test('the worked example of the file format page: a batten 60 × 40 turned 50°, its head in a corner, its foot level', () => {
  // docs/dev/file-format.md, "End cut": the numbers a later reader computes real parts from
  const turn = 50, ridge = 30, rise = 1000
  const L = (rise + (60 - ridge) * Math.cos(rad(turn))) / Math.sin(rad(turn))
  assert.equal(r3(L), 1330.58)
  const b = board('diagonale', 'Diagonale', Math.round(L * 10) / 10, 60, 40, [0, 0, 0], { rotation: { x: 0, y: 0, z: turn }, endCuts: [
    { end: 'max', across: 'width', cuts: [{ angle: 50, long: 'max' }, { angle: 40, long: 'min' }], ridge },
    { end: 'min', across: 'width', cuts: [{ angle: 40, long: 'max' }] }
  ] })
  assert.deepEqual(roomCut(b, 'max', 'plumb'), { across: 'width', angle: 50, long: 'max' })
  assert.deepEqual(roomCut(b, 'max', 'level'), { across: 'width', angle: 40, long: 'min' })
  assert.deepEqual(roomCut(b, 'min', 'level'), { across: 'width', angle: 40, long: 'max' })
  const body = partBody(b)
  const faces = Object.fromEntries(body.faces.filter((f) => f.cut).map((f) => [`${f.cut.end}${f.cut.index}`, f.normal.map(r3)]))
  assert.deepEqual(faces, { max0: [1, 0, 0], max1: [0, 1, 0], min0: [0, -1, 0] })
  // from the level foot to the ridge: the rise the length was worked out for
  const { min, max } = bodyBounds(body)
  assert.ok(near(max[1] - min[1], rise, 0.05), `${max[1] - min[1]}`)
  // the set-backs the cut list names: 30 × tan 50° and 30 × tan 40° at the head, 60 × tan 40° at the foot
  assert.deepEqual(builtCutPlanes(b).map((p) => r3(p.setBack)), [35.753, 25.173, 50.346])
})
