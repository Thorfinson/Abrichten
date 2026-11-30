// A part is never left shut out for the sake of a fastener (decision 0378; utils/assemblySteps.ts suggestVariants).
// The suggested order is chosen by its measure: fewer parts that cannot be put in come first, fewer fasteners out of
// reach second. The repair of an order still carried an older test: a part went in before what closes its way only when
// that put no fastener more out of reach. So the order that shuts nothing out was worked out and thrown away as soon as
// it closed one fastener more than the order that shuts the part out. It showed when an angle's own screws got their
// faces (decision 0376): more fasteners have a tool path that is known, and a part in one waits for the joint.
// Known answers, on an invented cabinet "Musterschrank": two sides, a bottom, a rail under the top at the back and one
// at the front, the top, and a partition that stands on the bottom and ends below the top. The top is fixed to the left
// side with two angles inside, whose screws are driven from inside the corner; the partition stands in their tool's
// path. Once the top is on, the partition cannot be put in any more.
//  - the order puts the partition in before the top, and says the two screws that are then out of reach;
//  - with the angle's screws driven from outside instead, the order is the same and nothing is out of reach;
//  - the same holds where the wish is one of several handed in (the blocks as given), each way behind a wish.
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
const { suggestVariants, suggestSteps, betterVariant } = await import('../../src/renderer/src/utils/assemblySteps.ts')
const { reachBlocks } = await import('../../src/renderer/src/utils/toolPath.ts')
const { measurePlan } = await import('../../src/renderer/src/utils/planMeasure.ts')

const board = (id, [x, y, z], [width, height, depth], extra = {}) => ({ id, name: id, width, height, depth, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', color: '#fff', role: 'carcass', ...extra })
const fastener = (id, type, diameter, length, quantity, extra = {}) => ({ id, type, diameter, length, quantity, headType: 'countersunk', material: 'steel', ...extra })
const screws = () => [fastener('f', 'wood_screw', 4, 40, 3)]
// two angles 40 mm wide inside the corner under the top, each with one screw into the top and one into the side
const angles = () => [fastener('w', 'angle_bracket', 40, 40, 2), fastener('s', 'wood_screw', 4, 16, 4, { fastenFrom: 'each' })]
const joint = (a, b, fasteners = screws()) => ({ id: `${a}~${b}`, type: 'screw', boardA: a, boardB: b, position: { x: 0, y: 0, z: 0 }, fasteners })

/** The cabinet; `topLeft`: how the top is fixed to the left side */
function musterschrank(topLeft = angles()) {
  return { id: 'schrank', name: 'Musterschrank', displayUnit: 'mm', language: 'de', createdAt: '', updatedAt: '', assemblies: [{ id: 'a', name: 'Schrank', visible: true, boards: [
    board('seiteL', [0, 0, 0], [18, 700, 300]), board('seiteR', [582, 0, 0], [18, 700, 300]),
    board('boden', [18, 0, 0], [564, 18, 300]), board('deckel', [0, 700, 0], [600, 18, 300]),
    // the two rails the top lies on: they carry it, so they are in before it, and they close the ways from the back and the front
    board('traverse', [18, 600, 0], [564, 100, 18]), board('blende', [18, 600, 282], [564, 100, 18]),
    // the partition: on the bottom, 10 mm short of the top, 40 mm from the back — in the path of the tool that drives
    // the screws of the angle nearest the back
    board('zwischenwand', [18, 18, 40], [564, 672, 8], { role: 'back' })
  ], joints: [
    joint('boden', 'seiteL'), joint('boden', 'seiteR'), joint('traverse', 'seiteL'), joint('traverse', 'seiteR'), joint('blende', 'seiteL'), joint('blende', 'seiteR'),
    joint('deckel', 'seiteR'), joint('deckel', 'seiteL', topLeft)
  ] }] }
}
const stepOf = (order, id) => order.findIndex((d) => d.boardIds.includes(id))
const chosen = (p, options = {}) => suggestVariants(p, { tipping: false, ...options }).find((v) => v.chosen)
let n = 0
const asSteps = (p) => suggestSteps(p, () => 'Schritt', () => `s${++n}`, { tipping: false })

test('a part in the path of an angle\'s screws is put in before what closes its way, and the screws out of reach are said', () => {
  const p = musterschrank()
  // the partition stands in the tool's path of two of the angles' screws: of the one into the top nearest the back,
  // driven from below, and of the one into the side beside it, driven from inside
  const blocks = reachBlocks(p)
  assert.deepEqual(blocks.map((b) => [b.jointId, b.fastenerId, b.blockerId, b.count]), [['deckel~seiteL', 's', 'zwischenwand', 2]])
  const variants = suggestVariants(p, { tipping: false })
  for (const v of variants) {
    assert.equal(v.shutOut, 0, `${v.wishes}: no part is shut out`)
    assert.ok(stepOf(v.order, 'zwischenwand') < stepOf(v.order, 'deckel'), `${v.wishes}: the partition goes in before the top`)
    assert.ok(stepOf(v.order, 'zwischenwand') > stepOf(v.order, 'boden'), `${v.wishes}: and after the bottom it stands on`)
    // the price is said, not hidden: the two screws the partition then stands in the way of
    assert.equal(v.reach, 2, v.wishes)
  }
  // the app's own checks on the suggested steps say the same
  const m = measurePlan({ ...p, assemblySteps: asSteps(p) })
  assert.deepEqual([m.partsShutOut, m.fastenersOutOfReach + m.fastenersLeftToStep], [0, 2])
})

test('driven from outside, the same order has nothing out of reach: the wish alone made the difference', () => {
  const p = musterschrank(screws())
  assert.deepEqual(reachBlocks(p), [])
  const v = chosen(p)
  assert.deepEqual([v.shutOut, v.reach], [0, 0])
  assert.deepEqual(v.order.map((d) => d.boardIds), chosen(musterschrank()).order.map((d) => d.boardIds), 'the same steps as with the angles')
})

test('an order that shuts a part out is never kept because the other closes more fasteners', () => {
  // the weight the orders are chosen by: one part shut out is worse than any number of fasteners out of reach
  assert.ok(betterVariant({ shutOut: 0, reach: 40, kindChanges: 9 }, { shutOut: 1, reach: 0, kindChanges: 0 }))
  // every way of the partition behind a wish, handed in as blocks: it is in the tool's path of the top's screws and of
  // both rails' screws. The way from above is opened, at the price of the top's three screws
  const p = musterschrank(screws())
  const block = (a, b) => ({ jointId: `${a}~${b}`, boardA: a, boardB: b, fastenerId: 'f', fastenerType: 'wood_screw', throughId: b, blockerId: 'zwischenwand', count: 3 })
  const v = chosen(p, { blocks: [block('deckel', 'seiteL'), block('traverse', 'seiteL'), block('blende', 'seiteL')] })
  assert.equal(v.shutOut, 0)
  assert.ok(stepOf(v.order, 'zwischenwand') < stepOf(v.order, 'deckel'))
  assert.equal(v.reach, 3, 'the top\'s screws; the rails\' are driven before the partition is in')
})
