// Guards the wall fixing (types WallFixing, decision 0091): the only way a wall carries anything. A hanger or an anchor
// holds the part it is on at its face toward the wall, so a wall cabinet is rated instead of "unsupported"; an anti-tip
// fixing carries nothing; a part on the floor stands on the floor. What the fixings carry is compared with their capacity
// when every one gives it, and said to be not checked otherwise. The room itself is never read.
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
const { simulateStatics, clearStaticCache } = await import('../../src/renderer/src/services/static-sim.ts')
const { validateProject } = await import('../../src/renderer/src/utils/validateProject.ts')
const { describeLoadChanges, formatLoadChange } = await import('../../src/renderer/src/utils/loadChanges.ts')

const board = (id, w, h, d, pos, extra = {}) => ({
  id, name: id, width: w, height: h, depth: d,
  position: { x: pos[0], y: pos[1], z: pos[2] }, rotation: { x: 0, y: 0, z: 0 },
  materialId: 'multiplex-birke', color: '#fff', ...extra
})
const SCREWS = [{ id: 's', type: 'wood_screw', diameter: 4, length: 40, quantity: 4, headType: 'countersunk', material: 'steel' }]
const joint = (a, b) => ({ id: `${a}-${b}`, type: 'screw', boardA: a, boardB: b, position: { x: 0, y: 0, z: 0 }, fasteners: SCREWS })
const hanger = (extra = {}) => ({ id: 'h', kind: 'hanger', quantity: 1, ...extra })

// a wall cabinet "Hängeschrank" 600 wide, 720 high, 320 deep, its bottom 1400 above the floor: sides, bottom and top screwed between them
const Y = 1400
const cabinet = (fixings = {}) => [
  board('links', 18, 720, 320, [0, Y, 0], { grainDirection: 'height', ...(fixings.links ? { wallFixings: fixings.links } : {}) }),
  board('rechts', 18, 720, 320, [582, Y, 0], { grainDirection: 'height', ...(fixings.rechts ? { wallFixings: fixings.rechts } : {}) }),
  board('boden', 564, 18, 320, [18, Y, 0], { grainDirection: 'width' }),
  board('deckel', 564, 18, 320, [18, Y + 702, 0], { grainDirection: 'width' })
]
const JOINTS = [joint('boden', 'links'), joint('boden', 'rechts'), joint('deckel', 'links'), joint('deckel', 'rechts')]
const run = (boards, joints = JOINTS) => { clearStaticCache(); return simulateStatics(boards, { payloadKg: 20, joints }) }

test('a wall cabinet without a wall fixing is unsupported, and its weight reaches neither the floor nor a wall', () => {
  const sim = run(cabinet())
  for (const id of ['links', 'rechts']) assert.equal(sim.results.get(id).status, 'unsupported', id)
  assert.equal(sim.balance.wallN, 0)
  assert.ok(sim.balance.stuckN > 0.9 * sim.balance.inN)
})

test('hangers on both sides carry the cabinet: rated, the load reaches the wall, and what they carry is compared with their capacity', () => {
  const sim = run(cabinet({ links: [hanger({ capacityKg: 40 })], rechts: [hanger({ capacityKg: 40 })] }))
  for (const id of ['links', 'rechts', 'boden', 'deckel']) {
    const r = sim.results.get(id)
    assert.ok(['ok', 'warning'].includes(r.status), `${id}: ${r.status}`)
    assert.equal(r.loadPath, undefined, `${id}: its load reaches the wall`)
  }
  // all of it goes into the wall, nothing is stuck
  assert.ok(Math.abs(sim.balance.wallN - sim.balance.inN) < 0.05, JSON.stringify(sim.balance))
  assert.equal(sim.balance.floorN, 0)
  const side = sim.results.get('links')
  assert.ok(side.wallLoad && side.wallLoad.capacityKg === 40 && side.wallLoad.quantity === 1)
  // half the cabinet with its payload hangs on each side
  const total = sim.balance.inN / 9.81
  assert.ok(Math.abs(side.wallLoad.kg + sim.results.get('rechts').wallLoad.kg - total) < 0.2, `${side.wallLoad.kg} of ${total}`)
  // capacity given: no "unsure" for the fixing; the moment at the wall is the fixing's, not "hangs as a cantilever"
  assert.equal((side.unsure ?? []).some((u) => u.reason === 'wand' || u.reason === 'eingespannt'), false, JSON.stringify(side.unsure))
  // every reaction of a side goes to the wall or to a part, none to the floor
  assert.ok(side.reactions.every((x) => x.wall || x.to !== null))
})

test('a wall fixing whose capacity is not entered is not checked: the part is unsure, never a plain ok', () => {
  const sim = run(cabinet({ links: [hanger()], rechts: [hanger({ capacityKg: 40 })] }))
  const left = sim.results.get('links')
  assert.ok(left.wallLoad && left.wallLoad.capacityKg === undefined)
  assert.ok(left.unsure.some((u) => u.reason === 'wand' && u.count === 1), JSON.stringify(left.unsure))
  assert.equal((sim.results.get('rechts').unsure ?? []).some((u) => u.reason === 'wand'), false)
})

test('a wall fixing that carries more than it holds makes the part critical', () => {
  const sim = run(cabinet({ links: [hanger({ capacityKg: 2 })], rechts: [hanger({ capacityKg: 2, quantity: 2 })] }))
  assert.equal(sim.results.get('links').status, 'critical')
  assert.equal(sim.results.get('rechts').status, 'critical')
  assert.equal(sim.results.get('rechts').wallLoad.capacityKg, 4)
})

test('an anti-tip fixing carries nothing, and a part on the floor stands on the floor whatever it is fixed with', () => {
  const tip = run(cabinet({ links: [{ id: 'k', kind: 'antiTip', quantity: 1, capacityKg: 50 }], rechts: [{ id: 'k', kind: 'antiTip', quantity: 1 }] }))
  for (const id of ['links', 'rechts']) assert.equal(tip.results.get(id).status, 'unsupported', id)
  // a tall cabinet on the floor, screwed to the wall: the floor carries it, the wall nothing
  const tall = [board('seite', 18, 2000, 400, [0, 0, 0], { grainDirection: 'height', wallFixings: [{ id: 'a', kind: 'anchor', quantity: 2, capacityKg: 30 }] })]
  const sim = run(tall, [])
  assert.equal(sim.balance.wallN, 0)
  assert.ok(Math.abs(sim.balance.floorN - sim.balance.inN) < 0.05)
  assert.equal(sim.results.get('seite').wallLoad, undefined)
})

test('a wall fixing on another side holds the part there: a shelf on the left wall, held along its left edge', () => {
  // a shelf fixed to the left wall only: a cantilever off the wall, rated, held at the wall and unsure about nothing but its capacity
  const shelf = board('ablage', 400, 19, 250, [0, 1200, 0], { grainDirection: 'width', wallFixings: [{ id: 'a', kind: 'anchor', side: 'left', quantity: 2, capacityKg: 25 }] })
  const sim = run([shelf], [])
  const r = sim.results.get('ablage')
  assert.ok(['ok', 'warning', 'critical'].includes(r.status), r.status)
  assert.ok(r.cantilever, 'a cantilever off the wall')
  assert.ok(Math.abs(sim.balance.wallN - sim.balance.inN) < 0.05)
  assert.ok(r.reactions.every((x) => x.wall && Math.abs(x.x - 0) < 1e-6), 'held along its left edge, at x = 0')
})

test('a wall fixing is read, cleaned and reported on loading; an older file without it loads as before', () => {
  const file = {
    id: 'p', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '', updatedAt: '',
    assemblies: [{ id: 'a', name: 'Regal', visible: true, joints: [], boards: [
      board('b1', 18, 720, 320, [0, 0, 0], { wallFixings: [
        { id: 'w1', kind: 'hanger', side: 'back', wallId: 'r1', quantity: 2, capacityKg: 40, heightMm: 650, note: 'Schiene' },
        { id: 'w2', kind: 'anchor', side: 'oben', quantity: 0, capacityKg: -3, heightMm: 'hoch' },
        { id: 'w3', kind: 'kleber', quantity: 1 }
      ] })
    ] }]
  }
  const p = validateProject(structuredClone(file))
  const f = p.assemblies[0].boards[0].wallFixings
  assert.deepEqual(f[0], file.assemblies[0].boards[0].wallFixings[0])
  // a quantity that is no whole number from 1 becomes 1 (fewer than claimed); an unusable side, capacity, height is not known
  assert.deepEqual(f[1], { id: 'w2', kind: 'anchor', quantity: 1 })
  assert.equal(f.length, 2, 'an unknown kind is dropped')
  const lines = describeLoadChanges(file, p).map((c) => formatLoadChange(c, 'de')).join('\n')
  assert.match(lines, /Wandbefestigung/)
  // without the field: none
  const old = validateProject({ ...structuredClone(file), assemblies: [{ ...file.assemblies[0], boards: [board('b1', 18, 720, 320, [0, 0, 0])] }] })
  assert.equal(old.assemblies[0].boards[0].wallFixings, undefined)
})
