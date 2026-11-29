// Cutouts that touch (decision 0132): rectangles sharing a stretch of edge are one shape — a pocket beside another
// pocket is one stepped pocket, a pocket beside a notch is part of the notch — in the mesh, the DXF and the lists;
// overlapping ones, a sliver under 1 mm, a corner point only, and an island cut loose are still not built.
// Invented worktop of a shelf unit "Regal", 1000 × 600 × 18.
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
const { cutoutProblems, cutoutLayout, numberedCutouts } = await import('../../src/renderer/src/utils/geometry.ts')
const { cutoutKind } = await import('../../src/renderer/src/utils/cutoutPlace.ts')
const { buildBoardGeometry } = await import('../../src/renderer/src/utils/boardGeometry.ts')
const { exportDxf } = await import('../../src/renderer/src/utils/dxf.ts')

const board = (cutouts) => ({
  id: 'b', name: 'Platte', width: 1000, height: 18, depth: 600, position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 },
  materialId: 'spanplatte', color: '#fff', cutouts
})
const rows = (b) => cutoutProblems(b).map((p) => [p.problem, p.other ?? null])
/** Area of the upward-facing triangles of the mesh (the top face) */
function topArea(geo) {
  const p = geo.toNonIndexed().attributes.position
  let area = 0
  for (let i = 0; i < p.count; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => [p.getX(i + k), p.getY(i + k), p.getZ(i + k)])
    if (Math.min(a[1], b[1], c[1]) < 8.99) continue
    area += Math.abs((b[0] - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (b[2] - a[2])) / 2
  }
  return area
}
/** The polylines of one DXF layer, as lists of points */
function polylines(dxf, layer) {
  const out = []
  const lines = dxf.split('\n')
  for (let i = 0; i < lines.length; i++) {
    if (lines[i] !== 'POLYLINE' || lines[i + 2] !== layer) continue
    const pts = []
    for (let k = i + 1; lines[k] !== 'SEQEND'; k++) if (lines[k] === 'VERTEX') pts.push([Number(lines[k + 4]), Number(lines[k + 6])])
    out.push(pts)
  }
  return out
}

// a sink pocket 400 × 300 with a stepped pocket for the tap beside it, sharing the edge x = 500
const sink = { id: 'sink', x: 100, z: 150, width: 400, depth: 300 }
const tap = { id: 'tap', x: 500, z: 250, width: 100, depth: 100 }

test('two pockets sharing an edge are one stepped pocket: built, one contour in the mesh and the DXF', () => {
  const b = board([sink, tap])
  assert.deepEqual(rows(b), [[null, null], [null, null]])
  assert.equal(numberedCutouts(b).length, 2)
  const layout = cutoutLayout(b)
  assert.equal(layout.holes.length, 1)
  assert.equal(layout.holes[0].loop.length, 8, 'an L-shaped step: eight corners')
  assert.ok(Math.abs(topArea(buildBoardGeometry(b)) - (600000 - 120000 - 10000)) < 1)
  const cut = polylines(exportDxf([b]), 'CUTOUT')
  assert.equal(cut.length, 1, 'one inner contour, not two rectangles on a shared edge')
  assert.equal(cut[0].length, 8)
  assert.deepEqual(['sink', 'tap'].map((id) => cutoutKind(b, numberedCutouts(b).find((e) => e.cut.id === id).cut)), ['hole', 'hole'])
})

test('a pocket sharing an edge with a notch is part of the notch: in the outline, no inner contour', () => {
  const notch = { id: 'n', x: 0, z: 0, width: 100, depth: 200 }
  const pocket = { id: 'p', x: 100, z: 50, width: 80, depth: 100 }
  const b = board([notch, pocket])
  assert.deepEqual(rows(b), [[null, null], [null, null]])
  assert.equal(cutoutLayout(b).outline.length, 2)
  const dxf = exportDxf([b])
  assert.equal(polylines(dxf, 'CUTOUT').length, 0)
  assert.equal(polylines(dxf, 'OUTLINE')[0].length, 10, 'the outline steps round both')
  assert.equal(cutoutKind(b, numberedCutouts(b)[1].cut), 'notch')
  assert.ok(Math.abs(topArea(buildBoardGeometry(b)) - (600000 - 20000 - 8000)) < 1)
})

test('still not built: overlapping, a sliver, a corner point only, a round hole touching, an island cut loose', () => {
  assert.deepEqual(rows(board([sink, { ...tap, x: 450 }])), [[null, null], ['overlaps', 1]], 'overlapping')
  assert.deepEqual(rows(board([sink, { ...tap, x: 500.5 }])), [[null, null], ['overlaps', 1]], 'half a millimetre apart')
  assert.deepEqual(rows(board([sink, { ...tap, z: 450 }])), [[null, null], ['overlaps', 1]], 'corner to corner')
  assert.deepEqual(rows(board([sink, { id: 'r', shape: 'circle', x: 500, z: 250, width: 50, depth: 50 }])), [[null, null], ['overlaps', 1]], 'a round hole on the edge')
  // four pockets round a square: the middle would fall out
  const ring = [
    { id: '1', x: 100, z: 100, width: 300, depth: 100 }, { id: '2', x: 400, z: 100, width: 100, depth: 300 },
    { id: '3', x: 200, z: 400, width: 300, depth: 100 }, { id: '4', x: 100, z: 200, width: 100, depth: 300 }
  ]
  assert.deepEqual(rows(board(ring)).map((r) => r[0]), [null, null, null, 'splits'])
})
