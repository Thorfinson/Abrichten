// Contact reports with a proof status (decision 0162): every support a part hands load to says how its capacity is known.
// Proven only where a capacity is entered and compared (catalogue shelf pins, a runner pair, wall fixings); exceeded over
// it; assumed where the check counts it without one (the floor as rigid, a resting contact, a joint or a groove); not known
// where a fitting carries and has no capacity entered. Invented shelf unit "Regal".
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { registerHooks } from 'node:module'

registerHooks({
  resolve(spec, ctx, next) {
    try { return next(spec, ctx) } catch (e) {
      if (spec.startsWith('.') && !/\.\w+$/.test(spec)) return next(spec + '.ts', ctx)
      throw e
    }
  }
})
globalThis.performance ??= { now: () => Date.now() }
const sim = await import('../../src/renderer/src/services/static-sim.ts')
const { carriedByLines, translateFrom } = await import('../../src/renderer/src/services/contactText.ts')
const en = translateFrom(JSON.parse(readFileSync(new URL('../../src/renderer/src/i18n/en.json', import.meta.url), 'utf8')))

const board = (id, w, h, d, pos, extra = {}) => ({ id, name: id, width: w, height: h, depth: d,
  position: { x: pos[0], y: pos[1], z: pos[2] }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex-birke', color: '#fff', ...extra })
const SCREWS = [{ id: 's', type: 'wood_screw', diameter: 4, length: 40, quantity: 4, headType: 'countersunk', material: 'steel' }]
const joint = (a, b, type = 'screw', fasteners = type === 'screw' ? SCREWS : []) => ({ id: `${a}-${b}`, type, boardA: a, boardB: b, position: { x: 0, y: 0, z: 0 }, fasteners })
const sides = [board('left', 18, 720, 300, [0, 0, 0], { grainDirection: 'height' }), board('right', 18, 720, 300, [582, 0, 0], { grainDirection: 'height' })]
const shelf = (extra = {}) => board('shelf', 564, 18, 300, [18, 340, 0], { grainDirection: 'width', ...extra })
const run = (boards, joints = [], payloadKg = 20, extra = {}) => { sim.clearStaticCache(); return sim.simulateStatics(boards, { payloadKg, joints, ...extra }).results }
const of = (r, to) => r.carriedBy.find((c) => c.to === to)

test('on catalogue shelf pins: proven against the pin\'s capacity; the sides stand on the floor, taken as rigid', () => {
  const r = run([...sides, shelf({ hardware: [{ hardwareId: 'shelf-pin-5mm', quantity: 4 }] })])
  const s = r.get('shelf')
  for (const to of ['left', 'right']) {
    const c = of(s, to)
    assert.equal(c.by, 'pins')
    assert.equal(c.proof, 'proven')
    assert.equal(c.basis, 'capacity')
    assert.equal(c.capacityKg, 20)
    assert.equal(c.comparedKg, s.pinLoad.kg, 'the most loaded pin is what is compared')
  }
  assert.deepEqual(r.get('left').carriedBy.map((c) => [c.to, c.by, c.proof, c.basis]), [[null, 'floor', 'assumed', 'rigid']])
  assert.match(carriedByLines(s, en, (id) => `Regal ${id}`, String)[0], /^to Regal left: [\d.]+ kg, on shelf pins – proven: the most loaded pin [\d.]+ kg of 20 kg it holds$/)
})

test('over the pins\' capacity: exceeded; the project\'s own pins: not known', () => {
  const heavy = run([...sides, shelf({ hardware: [{ hardwareId: 'shelf-pin-5mm', quantity: 4 }], loadKg: 120 })]).get('shelf')
  assert.equal(of(heavy, 'left').proof, 'exceeded')
  assert.equal(heavy.status, 'critical')
  const own = [{ id: 'pin', name: 'Bodenträger', nameEn: 'Shelf pin', category: 'shelfPins', unitPrice: 0.1 }]
  const r = run([...sides, shelf({ hardware: [{ hardwareId: 'pin', quantity: 4 }] })], [], 20, { customHardware: own }).get('shelf')
  assert.deepEqual([of(r, 'left').proof, of(r, 'left').basis], ['unknown', 'noCapacity'])
  // the AI context names only what is not known or exceeded
  assert.equal(carriedByLines(r, en, String, String, true).length, 2)
  assert.equal(carriedByLines(run([...sides, shelf({ hardware: [{ hardwareId: 'shelf-pin-5mm', quantity: 4 }] })]).get('shelf'), en, String, String, true).length, 0)
})

test('a screwed shelf is held by a joint, a shelf in a dado by its groove, a box on a bottom rests: assumed, each with why', () => {
  const screwed = run([...sides, shelf()], [joint('shelf', 'left'), joint('shelf', 'right')]).get('shelf')
  assert.deepEqual([of(screwed, 'left').by, of(screwed, 'left').proof, of(screwed, 'left').basis], ['joint', 'assumed', 'joint'])
  const inGroove = run([...sides, board('shelf', 576, 18, 300, [12, 340, 0], { grainDirection: 'width' })], [joint('left', 'shelf', 'dado'), joint('right', 'shelf', 'dado')]).get('shelf')
  assert.deepEqual([of(inGroove, 'left').by, of(inGroove, 'left').proof], ['groove', 'assumed'])
  const box = run([board('bottom', 600, 18, 300, [0, 0, 0]), board('box', 200, 200, 200, [100, 18, 50], { materialId: 'fichte' })]).get('box')
  assert.deepEqual([of(box, 'bottom').by, of(box, 'bottom').proof, of(box, 'bottom').basis], ['rests', 'assumed', 'bearing'])
  assert.match(carriedByLines(box, en, String, String)[0], /to bottom: [\d.]+ kg, resting – assumed: the pressure across the contact is not checked/)
})

test('a wall cabinet on hangers: proven with their capacity, not known without', () => {
  const cabinet = (fix) => [
    board('links', 18, 720, 320, [0, 1400, 0], { grainDirection: 'height', wallFixings: [fix] }),
    board('rechts', 18, 720, 320, [582, 1400, 0], { grainDirection: 'height', wallFixings: [fix] }),
    board('boden', 564, 18, 320, [18, 1400, 0], { grainDirection: 'width' })
  ]
  const joints = [joint('boden', 'links'), joint('boden', 'rechts')]
  const known = run(cabinet({ id: 'h', kind: 'hanger', quantity: 1, capacityKg: 60 }), joints).get('links')
  const wall = known.carriedBy.find((c) => c.wall)
  assert.deepEqual([wall.to, wall.by, wall.proof, wall.capacityKg], [null, 'wall', 'proven', 60])
  const open = run(cabinet({ id: 'h', kind: 'hanger', quantity: 1 }), joints).get('links').carriedBy.find((c) => c.wall)
  assert.deepEqual([open.proof, open.basis], ['unknown', 'noCapacity'])
})
