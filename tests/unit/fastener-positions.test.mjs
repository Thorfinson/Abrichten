// Spec 05, "positions stated per joint": a joint's fastener row can state where its pieces sit along the contact,
// as distances from a named end (Fastener.positions, positionsFrom), instead of a count spread evenly. The drilling
// list, the DXF, the 3D bodies and the reach check all read the places from one function (utils/drillings
// fastenerPlaces through jointDrillings); old files without positions keep the even spread (decision 0101).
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
const { collectDrillings, fastenerPlaces, spreadAlong, DEFAULT_ROWS } = await import('../../src/renderer/src/utils/drillings.ts')
const { fastenerBodies } = await import('../../src/renderer/src/utils/drillingBodies.ts')
const { exportDxf } = await import('../../src/renderer/src/utils/dxf.ts')
const { validateProject } = await import('../../src/renderer/src/utils/validateProject.ts')
const { describeLoadChanges, formatLoadChange, isLoadChange } = await import('../../src/renderer/src/utils/loadChanges.ts')

const board = (id, x, y, z, width, height, depth, extra = {}) => ({
  id, name: id, width, height, depth, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', color: '#fff', ...extra
})
const screw = (extra = {}) => ({ id: 'f', type: 'wood_screw', diameter: 4, length: 40, quantity: 3, headType: 'countersunk', material: 'steel', ...extra })
// the shelf unit "Regal": an 18 mm side, a bottom screwed to it through the side; the contact runs back to front (z), 300 long
const side = board('side', 0, 0, 0, 18, 720, 300)
const bottom = board('bottom', 18, 0, 0, 564, 18, 300)
const joint = (f) => ({ id: 'j', type: 'screw', boardA: 'bottom', boardB: 'side', position: { x: 0, y: 0, z: 0 }, fasteners: [f] })
const project = (j, boards = [side, bottom]) => ({ assemblies: [{ id: 'a', name: 'Regal', visible: true, boards, joints: [j] }] })
const rows = { ...DEFAULT_ROWS, mode: 'off' }

test('stated places: from the start or the far end of the contact; past it they are not placed', () => {
  assert.deepEqual(fastenerPlaces({ quantity: 3 }, 300, 50), { ...spreadAlong(300, 3, 50), pieces: [0, 1, 2], stated: false, outside: [], nearEnd: [] }, 'no positions: the even spread, as before')
  assert.deepEqual(fastenerPlaces({ quantity: 3, positions: [40, 120] }, 300, 50).at, [40, 120])
  assert.deepEqual(fastenerPlaces({ quantity: 3, positions: [40, 120], positionsFrom: 'max' }, 300, 50).at, [260, 180])
  const odd = fastenerPlaces({ quantity: 1, positions: [20, 150, 320] }, 300, 50)
  assert.deepEqual([odd.at, odd.outside, odd.nearEnd], [[20, 150], [320], [20]])
})

test('the drilling list drills at the stated places, measured from the named end, and they follow the parts', () => {
  const at = (j, boards) => collectDrillings(project(j, boards), rows).byBoard.get('side').map((h) => h.x)
  // the side panel as drawn: back on the left, so x is the distance from the back
  assert.deepEqual(at(joint(screw())), [50, 150, 250], 'three spread evenly, as before')
  assert.deepEqual(at(joint(screw({ quantity: 2, positions: [40, 120] }))), [40, 120])
  assert.deepEqual(at(joint(screw({ quantity: 2, positions: [40, 120], positionsFrom: 'max' }))), [260, 180], 'from the front')
  // both parts 100 mm further forward: the places keep their distance from the back of the contact
  const fwd = (b) => ({ ...b, position: { ...b.position, z: b.position.z + 100 } })
  assert.deepEqual(at(joint(screw({ quantity: 2, positions: [40, 120] })), [fwd(side), fwd(bottom)]), [40, 120])
  // the bottom's pilot holes are at the same places (the bottom drawn from above, wall side on top: y from the front)
  const pilots = collectDrillings(project(joint(screw({ quantity: 2, positions: [40, 120] }))), rows).byBoard.get('bottom')
  assert.deepEqual(pilots.map((h) => [h.kind, 300 - h.y]).sort((p, q) => p[1] - q[1]), [['pilot', 40], ['pilot', 120]])
})

test('a stated place past the contact or near its end is said; a large gap too', () => {
  const plan = collectDrillings(project(joint(screw({ quantity: 3, positions: [10, 260, 400] }))), rows)
  assert.deepEqual(plan.byBoard.get('side').map((h) => h.x), [10, 260])
  const reasons = plan.notes.map((n) => [n.reason, n.positions, n.mm])
  assert.deepEqual(reasons.find((r) => r[0] === 'positionOutside'), ['positionOutside', [400], 300])
  assert.equal(reasons.find((r) => r[0] === 'positionNearEnd')[1][0], 10)
  assert.deepEqual(reasons.find((r) => r[0] === 'pitchLarge')?.[2], 250, '250 mm between the two, more than the guide value of 200')
})

test('the DXF holds the stated places of the drilling list', () => {
  const j = joint(screw({ quantity: 2, positions: [40, 120] }))
  const plan = collectDrillings(project(j), rows)
  const dxf = exportDxf([side, bottom], undefined, undefined, { workshop: { drillings: plan.byBoard } })
  const lines = dxf.split('\n')
  const circles = []
  for (let i = 0; i < lines.length - 1; i++) {
    if (lines[i] === '0' && lines[i + 1] === 'CIRCLE') {
      const codes = {}
      for (let k = i + 2; k < lines.length - 1 && lines[k] !== '0'; k += 2) codes[lines[k]] = codes[lines[k]] ?? lines[k + 1]
      if (codes['8'] === 'DRILL_FACE') circles.push(Number(codes['10']))
    }
  }
  assert.equal(circles.length, 2)
  // 80 mm apart, as stated (the part's place on the sheet shifts both alike)
  assert.equal(Math.abs(circles[1] - circles[0]), 80)
})

test('a bracket body sits at its stated place', () => {
  const shelf = board('shelf', 18, 300, 0, 564, 18, 300)
  const bracket = { id: 'f', type: 'angle_bracket', diameter: 40, length: 40, quantity: 1, headType: 'countersunk', material: 'steel', positions: [30], positionsFrom: 'max' }
  const bodies = fastenerBodies({ id: 'j', type: 'butt', boardA: 'shelf', boardB: 'side', position: { x: 0, y: 0, z: 0 }, fasteners: [bracket] }, shelf, side)
  assert.equal(bodies.length, 2)
  assert.deepEqual(bodies.map((b) => +b.centre[2].toFixed(2)), [270, 270], '30 mm from the front of a 300 mm contact')
})

test('loading: positions are kept, the count follows them, entries that are no distance are dropped and said', () => {
  const file = (f) => ({ name: 'Musterregal', assemblies: [{ id: 'a', name: 'Regal', boards: [side, bottom], joints: [joint(f)] }] })
  const fastenerOf = (p) => p.assemblies[0].joints[0].fasteners[0]
  // an old file: no positions, nothing changes
  const old = file(screw())
  const loadedOld = validateProject(structuredClone(old))
  assert.equal(fastenerOf(loadedOld).positions, undefined)
  assert.deepEqual(describeLoadChanges(old, loadedOld).filter(isLoadChange), [])
  // a file with positions: kept, and known (no "unknown field")
  const good = file(screw({ quantity: 2, positions: [40, 120], positionsFrom: 'max' }))
  const loadedGood = validateProject(structuredClone(good))
  assert.deepEqual([fastenerOf(loadedGood).positions, fastenerOf(loadedGood).positionsFrom, fastenerOf(loadedGood).quantity], [[40, 120], 'max', 2])
  assert.deepEqual(describeLoadChanges(good, loadedGood), [])
  // a count that disagrees, an entry that is no distance, an unknown end: corrected and reported
  const bad = file(screw({ quantity: 5, positions: [40, -3, 'x', 120], positionsFrom: 'side' }))
  const loadedBad = validateProject(structuredClone(bad))
  assert.deepEqual([fastenerOf(loadedBad).positions, fastenerOf(loadedBad).positionsFrom, fastenerOf(loadedBad).quantity], [[40, 120], undefined, 2])
  const lines = describeLoadChanges(bad, loadedBad).filter(isLoadChange).map((c) => formatLoadChange(c, 'de'))
  assert.ok(lines.some((l) => /Anzahl 5 → 2/.test(l)), lines.join('\n'))
  assert.ok(lines.some((l) => /Lage entlang der Verbindung/.test(l)), lines.join('\n'))
  assert.ok(lines.some((l) => /Lage gemessen von/.test(l)), lines.join('\n'))
})
