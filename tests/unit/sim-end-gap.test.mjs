// What explains a gap at an end lets the contact count across it; it holds no end (decision 0407, after 0013 and 0021):
//  - an elastic bed at each end of a shelf holds it at no gap: 0 mm read "no support", 1 to 5 mm read "ok" on held ends;
//  - shelf pins entered on the side panels instead of on the shelf explained the end play with their range and made the
//    ends held, of no limited strength ("ok" with 200 kg on four pins of 20 kg); now they are no pins of the shelf, which
//    has no support and says what would carry it, and the side panel is no moving part;
//  - glue explains a gap and holds the end, as before.
// Invented: a "Musterregal" of two sides and a shelf, two posts and a rail.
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
globalThis.performance ??= { now: () => Date.now() }
const sim = await import('../../src/renderer/src/services/static-sim.ts')

const board = (id, w, h, d, pos, extra = {}) => ({ id, name: id, width: w, height: h, depth: d,
  position: { x: pos[0], y: pos[1], z: pos[2] }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'fichte', color: '#fff', ...extra })
const joint = (a, b, type) => ({ id: `${a}-${b}`, type, boardA: a, boardB: b, position: { x: 0, y: 0, z: 0 }, fasteners: [] })
const run = (boards, joints, opts = {}) => { sim.clearStaticCache(); return sim.simulateStatics(boards, { payloadKg: 0, joints, ...opts }) }
const MPX = { materialId: 'multiplex-birke', role: 'carcass' }
const side = (id, x, extra = {}) => board(id, 18, 700, 300, [x, 0, 0], { ...MPX, grainDirection: 'height', ...extra })
const shelf = (gap, kg, extra = {}) => board('boden', 564 - 2 * gap, 30, 300, [18 + gap, 300, 0], { ...MPX, grainDirection: 'width', loadKg: kg, ...extra })
const PINS = { hardware: [{ hardwareId: 'shelf-pin-5mm', quantity: 4 }] }
const RANGE = { hardwareBridges: { 'shelf-pin-5mm': [0, 2] } }

test('0407: an elastic bed at each end of a shelf holds it at no gap', () => {
  for (const gap of [0, 1, 3, 5]) {
    const s = run([side('links', 0), side('rechts', 582), shelf(gap, 20)], [joint('links', 'boden', 'bed'), joint('rechts', 'boden', 'bed')])
    // before: 1 to 5 mm read "ok", the ends held across the bed's gap
    assert.equal(s.results.get('boden').status, 'unsupported', `${gap} mm`)
    assert.deepEqual(s.contacts.map((c) => [c.kind, c.class]), [['bed', 'movable'], ['bed', 'movable']], `${gap} mm`)
  }
  // a rail between two posts on a bed at each end: the same
  const post = (id, x) => board(id, 60, 700, 60, [x, 0, 0], { grainDirection: 'height' })
  const rail = board('riegel', 876, 60, 60, [62, 500, 0], { grainDirection: 'width', loadKg: 60 })
  assert.equal(run([post('p1', 0), post('p2', 940), rail], [joint('p1', 'riegel', 'bed'), joint('p2', 'riegel', 'bed')]).results.get('riegel').status, 'unsupported')
})

test('0407: shelf pins entered on the side panels are no pins of the shelf, at any end play', () => {
  for (const gap of [0, 1]) {
    const s = run([side('links', 0, PINS), side('rechts', 582, PINS), shelf(gap, 200)], [], RANGE)
    // before, at 1 mm: "ok", its ends held, 101.8 kg on each side and nothing compared with what the pins hold
    assert.equal(s.results.get('boden').status, 'unsupported', `${gap} mm`)
    // the side panel does not move; the shelf needs the contact, and pins are what is already used
    for (const c of s.contacts) {
      assert.deepEqual([c.a, c.class, c.why.code], ['boden', 'unproven', 'joinHelps'], `${gap} mm`)
      assert.deepEqual(c.remedies[0], { remedy: 'pins', fits: true, inUse: true })
    }
  }
  // the same pins on the shelf carry it with their capacity: 200 kg on four pins of 20 kg are over it
  const onShelf = run([side('links', 0), side('rechts', 582), shelf(1, 200, PINS)], [], RANGE).results.get('boden')
  assert.equal(onShelf.status, 'critical')
  assert.ok(onShelf.pinLoad.kg > onShelf.pinLoad.capacityKg)
})

test('0407 control: glue explains a gap at an end and holds it', () => {
  const s = run([side('links', 0), side('rechts', 582), shelf(3, 20)], [joint('links', 'boden', 'glued'), joint('rechts', 'boden', 'glued')])
  assert.equal(s.results.get('boden').status, 'ok')
  assert.deepEqual(s.results.get('boden').gaps.map((g) => [g.by, g.because]).sort(), [['links', 'glued'], ['rechts', 'glued']])
})
