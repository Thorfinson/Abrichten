// The part's front (decision 0131): edge names (E1–E4 "vorne", "links"), the faces' names, the drawing's layout and the
// front edge a runner is measured from follow where a part's — or its assembly's — front faces. Every part used to be
// taken with its front toward +z, so on a run along the left wall the front edge was called "right". Old files are
// unchanged. Invented shelf unit "Regal" standing along the left wall, its front toward +x.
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
const { edgeRoomNames, bandedEdges, faceDrawing } = await import('../../src/renderer/src/utils/faceDrawing.ts')
const { faceRoomName, shownFace } = await import('../../src/renderer/src/utils/machiningFace.ts')
const { frontSideAsDrawn, hardwareBoring } = await import('../../src/renderer/src/services/boring-calc.ts')
const { activeAssemblies } = await import('../../src/renderer/src/utils/activeParts.ts')
const { boardWithFront, roomEnds } = await import('../../src/renderer/src/utils/partFront.ts')
const { exportDxf } = await import('../../src/renderer/src/utils/dxf.ts')
const { wallGaps } = await import('../../src/renderer/src/utils/roomChecks.ts')
const { validateProject } = await import('../../src/renderer/src/utils/validateProject.ts')
const { describeLoadChanges, formatLoadChange } = await import('../../src/renderer/src/utils/loadChanges.ts')

const board = (id, x, y, z, width, height, depth, extra = {}) => ({
  id, name: id, width, height, depth, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', color: '#fff', ...extra
})
// along the left wall: the depth runs along x (wall at x = 0), the run along z
const side = board('side', 0, 0, 0, 560, 720, 18, { edgeBanding: { e4: true }, hardware: [{ hardwareId: 'blum-tandem-450', quantity: 1 }] })
const bottom = board('bottom', 0, 0, 18, 560, 18, 600, { edgeBanding: { e4: true } })
const front = (b, f) => ({ ...b, front: f })

test('without a front, everything is named as before (+z)', () => {
  assert.deepEqual(edgeRoomNames(side), { e1: 'bottom', e2: 'top', e3: 'left', e4: 'right' })
  assert.deepEqual(edgeRoomNames(bottom), { e1: 'back', e2: 'front', e3: 'left', e4: 'right' })
  assert.deepEqual([faceDrawing(bottom).width, faceDrawing(bottom).height], [560, 600])
  assert.equal(frontSideAsDrawn(side), null, 'a panel running left to right has no front edge in the room')
  assert.deepEqual(roomEnds(), { x: ['left', 'right'], y: ['bottom', 'top'], z: ['back', 'front'] })
})

test('a front toward +x: the edge at the room front is "vorne", left and right as seen from there', () => {
  assert.deepEqual(edgeRoomNames(front(side, '+x')), { e1: 'bottom', e2: 'top', e3: 'back', e4: 'front' })
  assert.deepEqual(bandedEdges(front(bottom, '+x')), [{ key: 'e4', room: 'front' }])
  assert.deepEqual(edgeRoomNames(front(bottom, '+x')), { e1: 'right', e2: 'left', e3: 'back', e4: 'front' })
  // faces: the side's face toward +z is its left one now; the bottom's top stays the top
  assert.equal(faceRoomName(front(side, '+x'), 'max'), 'left')
  assert.equal(faceRoomName(front(bottom, '+x'), 'max'), 'top')
  // the lying bottom is drawn from above with its back at the top: its left–right (z) across the sheet
  const d = faceDrawing(front(bottom, '+x'))
  assert.deepEqual([d.width, d.height, d.sides.left, d.sides.right, d.sides.top, d.sides.bottom], [600, 560, 'left', 'right', 'back', 'front'])
  assert.equal(shownFace(front(bottom, '+x')), 'max', 'still seen from above')
  assert.equal(shownFace(front(side, '+x')), 'max', 'seen from its left, +z')
  // the runner's holes from the front edge: on the right of the drawing (the side's front end)
  assert.equal(frontSideAsDrawn(front(side, '+x')), 'right')
  const r = hardwareBoring(front(side, '+x'))
  assert.deepEqual(r.bores, [], 'not drilled: its height is not known (decision 0469)')
  assert.equal(r.notes[0].fromFrontMm[0], 37, 'the first hole 37 mm from the front edge')
  assert.ok(!r.notes.some((n) => n.reason === 'runnerNoFront'))
  assert.ok(hardwareBoring(side).notes.some((n) => n.reason === 'runnerNoFront'), 'before: the front could not be told')
})

test('an assembly states the front for its parts and sub-assemblies; a part may state its own', () => {
  const project = { assemblies: [
    { id: 'a', name: 'Regal', visible: true, front: '+x', boards: [side, front(bottom, '-z')], joints: [] },
    { id: 'c', name: 'Fach', parentId: 'a', visible: true, boards: [board('shelf', 0, 300, 18, 560, 18, 600)], joints: [] }
  ] }
  const boards = activeAssemblies(project).flatMap((a) => a.boards)
  assert.deepEqual(boards.map((b) => b.front), ['+x', '-z', '+x'])
  assert.strictEqual(activeAssemblies(project)[0], activeAssemblies(project)[0], 'the same parts for the same project')
  assert.equal(boardWithFront(project.assemblies, side).front, '+x')
  // the outputs read it: the DXF names the banded front edge "front" and lays the bottom 600 wide
  const dxf = exportDxf([boards[0]])
  assert.match(dxf, /E4 front/)
  // no front anywhere: the same parts as stored
  const plain = { assemblies: [{ id: 'a', name: 'Regal', visible: true, boards: [side], joints: [] }] }
  assert.strictEqual(activeAssemblies(plain)[0].boards[0], side)
})

test('the gap to the wall names the side of the part itself', () => {
  const room = { elements: [{ id: 'w', kind: 'wall', name: 'Wand links', facing: '+x',
    position: { x: { value: -100, status: 'measured' }, y: { value: 0, status: 'measured' }, z: { value: -100, status: 'measured' } },
    width: { value: 100, status: 'measured' }, height: { value: 2500, status: 'measured' }, depth: { value: 3000, status: 'measured' } }] }
  const assemblies = [{ id: 'a', name: 'Regal', visible: true, front: '+x', boards: [side], joints: [] }]
  assert.deepEqual(wallGaps({ room }, side).map((g) => [g.side, g.gap]), [['left', 0]], 'as before: the room left')
  assert.deepEqual(wallGaps({ room, assemblies }, side).map((g) => [g.side, g.gap]), [['back', 0]], 'its back is toward the wall')
})

test('loading keeps a front and reports one that is none', () => {
  const raw = { id: 'p', name: 'Musterregal', createdAt: 'x', updatedAt: 'x', assemblies: [
    { id: 'a', name: 'Regal', visible: true, front: '+x', boards: [front(side, 'up'), front(bottom, '-x')], joints: [] }] }
  const loaded = validateProject(structuredClone(raw))
  assert.deepEqual([loaded.assemblies[0].front, ...loaded.assemblies[0].boards.map((b) => b.front)], ['+x', undefined, '-x'])
  const changes = describeLoadChanges(raw, loaded)
  assert.deepEqual(changes.map((c) => formatLoadChange(c, 'de')), ['side: Vorderseite zeigt nach entfernt („up“)'])
})
