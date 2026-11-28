// Specs 05 and 08 in the DXF: the drillings from the one list (utils/drillings collectDrillings) and the machining
// steps (utils/machining) are drawn on their own layers, on the face they are on; deleting a joint takes its
// drillings out of the DXF as out of the list.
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
const { exportDxf } = await import('../../src/renderer/src/utils/dxf.ts')
const { collectDrillings, DEFAULT_ROWS } = await import('../../src/renderer/src/utils/drillings.ts')
const { machiningFromJoints } = await import('../../src/renderer/src/utils/machining.ts')

const board = (id, x, y, z, width, height, depth, extra = {}) => ({
  id, name: id, width, height, depth, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', color: '#fff', ...extra
})

/** The entities of a DXF as { type, layer, codes }. */
function entities(dxf) {
  const l = dxf.split('\n')
  const out = []
  const start = l.indexOf('ENTITIES')
  for (let i = start + 1; i < l.length - 1; i += 2) {
    if (l[i] === '0') out.push({ type: l[i + 1], codes: {} })
    else if (out.length) {
      const e = out[out.length - 1]
      if (l[i] === '8' && e.layer === undefined) e.layer = l[i + 1]
      e.codes[l[i]] = e.codes[l[i]] ?? l[i + 1]
    }
  }
  return out
}
const count = (dxf, type, layer) => entities(dxf).filter((e) => e.type === type && e.layer === layer).length

const side = board('side', 0, 0, 0, 18, 720, 300)
const bottom = board('bottom', 18, 0, 0, 564, 18, 300)
const door = board('door', 0, 0, 300, 600, 720, 19, { hardware: [{ hardwareId: 'blum-clip-top-110', quantity: 2, edge: 'e3' }] })
const joint = { id: 'j', type: 'screw', boardA: 'bottom', boardB: 'side', position: { x: 0, y: 0, z: 0 }, fasteners: [{ id: 'f', type: 'wood_screw', diameter: 4, length: 40, quantity: 3, headType: 'countersunk', material: 'steel' }] }
const project = (joints) => ({ assemblies: [{ id: 'a', name: 'Regal', visible: true, boards: [side, bottom, door], joints }] })
const rows = { ...DEFAULT_ROWS, mode: 'off' }

test('a screw joint and a hinge: the DXF holds the drillings of the list on both parts; without the joint only the cups', () => {
  const plan = collectDrillings(project([joint]), rows)
  const dxf = exportDxf([side, bottom, door], undefined, undefined, { workshop: { drillings: plan.byBoard } })
  // the side as drawn shows its left (outer) face: the clearance holes go in from there
  assert.equal(count(dxf, 'CIRCLE', 'DRILL_FACE'), 3, 'clearance holes in the side')
  // the bottom's pilot holes go into its left edge: the bore seen through the face, from the edge inward
  assert.equal(count(dxf, 'POLYLINE', 'DRILL_EDGE'), 3, 'pilot holes into the bottom')
  // the door shows its front: the cups are on its back face, seen through
  assert.equal(count(dxf, 'CIRCLE', 'DRILL_REVERSE'), 2, 'hinge cups')
  const radii = entities(dxf).filter((e) => e.type === 'CIRCLE' && e.layer?.startsWith('DRILL')).map((e) => Number(e.codes['40']))
  assert.deepEqual(radii.sort((a, b) => a - b), [2, 2, 2, 17.5, 17.5])
  // the same number of holes as the list
  const listed = [...plan.byBoard.values()].reduce((s, l) => s + l.length, 0)
  assert.equal(listed, 8)

  const without = exportDxf([side, bottom, door], undefined, undefined, { workshop: { drillings: collectDrillings(project([]), rows).byBoard } })
  assert.equal(count(without, 'CIRCLE', 'DRILL_FACE') + count(without, 'POLYLINE', 'DRILL_EDGE'), 0)
  assert.equal(count(without, 'CIRCLE', 'DRILL_REVERSE'), 2)
})

test('the worktop groove on the underside and a miter: on their own layers, on the right face', () => {
  const worktop = board('top', 0, 900, 0, 1200, 35, 600, { machining: [{ id: 'g', kind: 'groove', edge: 'e2', face: 'min', offset: 10, width: 4, depth: 3 }] })
  const dxf = exportDxf([worktop])
  // the DXF shows the top face of a lying part: the groove on the underside is on the reverse layer
  const groove = entities(dxf).filter((e) => e.type === 'POLYLINE' && e.layer === 'MACHINING_REVERSE')
  assert.equal(groove.length, 1)
  // 10–14 mm behind the front edge: the front is at the bottom of the drawing (y = 0), so y 10 … 14
  const l = dxf.split('\n')
  const ys = []
  for (let i = 0; i < l.length - 3; i++) if (l[i] === 'VERTEX' && l[i + 2] === 'MACHINING_REVERSE') ys.push(Number(l[i + 6]))
  assert.deepEqual([...new Set(ys)].sort((a, b) => a - b), [10, 14])
  assert.equal(count(dxf, 'POLYLINE', 'MACHINING_FACE'), 0)

  // two profiles at a frame corner, joined by a miter: a cut line on each
  const a = board('a', 0, 0, 0, 600, 20, 40)
  const b = board('b', 0, 0, 40, 40, 20, 360)
  const joints = machiningFromJoints([a, b], [{ id: 'm', type: 'miter', boardA: 'a', boardB: 'b', position: { x: 0, y: 0, z: 0 }, fasteners: [] }])
  const frame = exportDxf([a, b], undefined, undefined, { workshop: { fromJoints: joints } })
  assert.equal(count(frame, 'LINE', 'MITER'), 2)
  // the layer table names every layer the entities use
  const table = frame.split('\n')
  const layers = new Set(table.flatMap((x, i) => (x === 'LAYER' && table[i + 1] === '2' ? [table[i + 2]] : [])))
  for (const e of entities(frame)) if (e.layer) assert.ok(layers.has(e.layer), e.layer)
})
