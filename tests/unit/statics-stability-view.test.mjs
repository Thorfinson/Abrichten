// The statics view with the stability data (utils/staticLevels, utils/stability, decisions 0082, 0091, 0092): what
// level 1 to 3 read of the one simulation once wall fixings and the stability are in it. Known answers on an invented
// "Musterregal" and a wall cabinet "Hängeschrank":
//  - a part held by a wall fixing hands its load to the wall, not to the floor: the chain says so, and arrives there;
//  - its nodes on the wall are marked apart from the joints' (3, not 2), so the 3D view draws them apart;
//  - level 3 advises entering the capacity where none is entered, and more fixings where they are overloaded;
//  - the outside load given to the simulation is the one the stability check uses (the legend's fields), and a
//    piece that tips with it is counted for the answer of level 1;
//  - the shared memo of the window keeps one result per outside load.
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
const mem = new Map([['abrichten-welcomed', '1']])
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) }
})
const { simulateStatics } = await import('../../src/renderer/src/services/static-sim.ts')
const { loadChain, adviceFor, stabilityCounts } = await import('../../src/renderer/src/utils/staticLevels.ts')
const { DEFAULT_OUTSIDE_LOAD } = await import('../../src/renderer/src/utils/stability.ts')
const { staticSimulation } = await import('../../src/renderer/src/store/useStaticStore.ts')
const { useUIStore } = await import('../../src/renderer/src/store/useUIStore.ts')

const board = (id, w, h, d, pos, extra = {}) => ({
  id, name: id, width: w, height: h, depth: d,
  position: { x: pos[0], y: pos[1], z: pos[2] }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex-birke', color: '#fff', ...extra
})
const screw = (a, b) => ({ id: `${a}-${b}`, type: 'screw', boardA: a, boardB: b, position: { x: 0, y: 0, z: 0 },
  fasteners: [{ id: 's', type: 'wood_screw', diameter: 4, length: 40, quantity: 4, headType: 'countersunk', material: 'steel' }] })

/** A wall cabinet at 1400 mm: two sides on hangers, a bottom screwed between them */
function haengeschrank(capacityKg) {
  const hanger = { id: 'w1', kind: 'hanger', quantity: 1, ...(capacityKg !== undefined ? { capacityKg } : {}) }
  return [
    board('links', 18, 720, 320, [0, 1400, 0], { grainDirection: 'height', wallFixings: [hanger] }),
    board('rechts', 18, 720, 320, [582, 1400, 0], { grainDirection: 'height', wallFixings: [{ ...hanger, id: 'w2' }] }),
    board('boden', 564, 18, 320, [18, 1400, 0], { grainDirection: 'width' })
  ]
}
const joints = [screw('boden', 'links'), screw('boden', 'rechts')]

test('a part on a wall fixing hands its load to the wall: the chain names the wall and arrives there', () => {
  const sim = simulateStatics(haengeschrank(40), { payloadKg: 20, joints })
  const side = sim.results.get('links')
  assert.ok(side.wallLoad, 'the side is held by its wall fixing')
  assert.ok(side.reactions.some((x) => x.wall), 'its reactions go into the wall')
  const chain = loadChain(sim, 'boden')
  const toWall = chain.links.flatMap((l) => l.to).filter((x) => x.wall)
  assert.ok(toWall.length > 0 && toWall.every((x) => x.id === null && x.kg > 0), 'the wall is named apart, with what it takes')
  assert.equal(chain.links.flatMap((l) => l.to).filter((x) => x.id === null && !x.wall).length, 0, 'nothing goes to a floor it does not stand on')
  assert.equal(chain.reachesFloor, true, 'the load arrives (in the wall fixing)')
  assert.equal(chain.onlyWall, true)
})

test('the wall nodes are marked apart from the joints, for the 3D view', () => {
  const sim = simulateStatics(haengeschrank(40), { payloadKg: 20, joints })
  const held = [...sim.results.get('links').field.held]
  assert.ok(held.includes(3), 'a node held only by the wall fixing is 3')
  assert.equal(held.includes(2), false, 'the side carries the bottom, nothing it is joined to holds it: no joint square on it')
  // the bottom hangs on its screwed joints: those stay joints
  assert.ok([...sim.results.get('boden').field.held].includes(2), 'a node held by the screwed joint is 2')
})

test('level 3: the capacity to enter where none is, more fixings where they carry more than they hold', () => {
  const unknown = simulateStatics(haengeschrank(undefined), { payloadKg: 20, joints })
  assert.deepEqual(adviceFor(unknown.results.get('links'), []).map((a) => a.code).filter((c) => c.startsWith('wall')), ['wallUnknown'])
  const weak = simulateStatics(haengeschrank(1), { payloadKg: 20, joints })
  const r = weak.results.get('links')
  assert.equal(r.status, 'critical')
  const wall = adviceFor(r, []).find((a) => a.code === 'wall')
  assert.ok(wall && wall.kg > wall.cap && wall.cap === 1, 'it names what they carry and what they hold')
  const strong = simulateStatics(haengeschrank(200), { payloadKg: 20, joints })
  assert.equal(adviceFor(strong.results.get('links'), []).some((a) => a.code.startsWith('wall')), false)
})

/** A tall narrow shelf on the floor: it stands empty, a push at its top tips it */
function hochregal() {
  const boards = [
    board('links', 18, 1800, 250, [0, 0, 0]),
    board('rechts', 18, 1800, 250, [582, 0, 0]),
    board('fach', 564, 19, 250, [18, 900, 0])
  ]
  return { boards, options: { payloadKg: 0, joints: [screw('fach', 'links'), screw('fach', 'rechts')] } }
}

test('the outside load given is the one the stability check uses; a piece it tips counts for the answer', () => {
  const { boards, options } = hochregal()
  const standard = simulateStatics(boards, options)
  assert.deepEqual(standard.stability.outsideLoad, DEFAULT_OUTSIDE_LOAD, 'missing: the stated default')
  assert.equal(stabilityCounts(standard).tips, 1, 'pushed at worktop height, the narrow shelf tips')
  const none = simulateStatics(boards, { ...options, outsideLoad: { verticalKg: 0, horizontalKg: 0, heightMm: 900 } })
  assert.deepEqual(none.stability.outsideLoad, { verticalKg: 0, horizontalKg: 0, heightMm: 900 })
  assert.equal(stabilityCounts(none).tips, 0, 'nobody leaning on it: it stands')
  // the same parts, the same ratings: the outside load is only for the stability
  for (const [id, r] of standard.results) assert.equal(none.results.get(id).status, r.status)
})

test('the window keeps one memoised run per outside load, and the setting starts at the default', () => {
  assert.deepEqual(useUIStore.getState().staticOutsideLoad, DEFAULT_OUTSIDE_LOAD)
  useUIStore.getState().setStaticOutsideLoad({ horizontalKg: -3 })
  assert.equal(useUIStore.getState().staticOutsideLoad.horizontalKg, 0, 'below 0 counts as 0')
  useUIStore.getState().setStaticOutsideLoad(DEFAULT_OUTSIDE_LOAD)
  const assemblies = [{ id: 'r', name: 'Regal', visible: true, boards: hochregal().boards, joints: hochregal().options.joints }]
  const a = staticSimulation(assemblies, 0, undefined, undefined, undefined, DEFAULT_OUTSIDE_LOAD)
  assert.equal(staticSimulation(assemblies, 0, undefined, undefined, undefined, DEFAULT_OUTSIDE_LOAD), a, 'the same inputs: the same run')
  const light = { verticalKg: 0, horizontalKg: 0, heightMm: 900 }
  const b = staticSimulation(assemblies, 0, undefined, undefined, undefined, light)
  assert.notEqual(b, a)
  assert.deepEqual(b.stability.outsideLoad, light)
})
