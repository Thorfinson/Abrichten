// Guards that the suggested order reads the insertion check and the tipping of what stands so far, and names how a
// step joins its parts (utils/assemblySteps suggestSteps, insertionOrder, joiningOf; decision 0214). Before, the
// suggestion went by what carries what, the part roles and the reach of the tool: it proposed a carcass closed in one
// step and a partition that could no longer be put into it, and a heavy top on a narrow base before the part that
// keeps it from tipping, and the checks then reported both on the suggestion's own steps. The suggestion and the
// insertion check read one geometry (utils/insertionWays); tipping is the build state's run (builtStatics).
// Invented data: a shelf unit "Regal" and a counter "Theke".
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
const { suggestSteps, insertionOrder, joiningOf, JOININGS } = await import('../../src/renderer/src/utils/assemblySteps.ts')
const { insertionPaths, insertionProblems } = await import('../../src/renderer/src/utils/insertionPaths.ts')
const { buildStates } = await import('../../src/renderer/src/utils/buildStates.ts')
const de = (await import('../../src/renderer/src/i18n/de.json', { with: { type: 'json' } })).default
const en = (await import('../../src/renderer/src/i18n/en.json', { with: { type: 'json' } })).default

const board = (id, x, y, z, width, height, depth, extra = {}) => ({
  id, name: id, width, height, depth, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', color: '#fff', ...extra
})
// screws that reach through the 40 mm top into the base (decision 0406: one of 40 mm ends where the top ends)
const SCREW = { id: 'f', type: 'wood_screw', diameter: 4, length: 60, quantity: 3, headType: 'countersunk', material: 'steel' }
const joint = (a, b, type = 'screw', fasteners = [SCREW]) =>
  ({ id: `${a}~${b}`, type, boardA: a, boardB: b, position: { x: 0, y: 0, z: 0 }, fasteners })
const project = (name, boards, joints = []) => ({ id: 'p', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '', updatedAt: '',
  assemblies: [{ id: 'a', name, visible: true, joints, boards }] })
const title = (kind, path, bay) => [kind, path, bay].filter((x) => x !== undefined).join(' ')
let n = 0
const id = () => `s${++n}`
const steps = (p, options) => suggestSteps(p, title, id, options)
const listed = (list) => list.map((s) => [s.title, s.boardIds])

// a carcass with a top that lies on its sides, a rail at the back and a fixed shelf at the front; between them a thin
// partition that ends 10 mm below the top (so the top does not rest on it). Once the carcass is closed, the partition
// has no straight way in: the top above, the rail behind, the shelf in front, a side on either hand
const regal = () => project('Regal', [
  board('sl', 0, 0, 0, 18, 700, 300, { role: 'carcass' }), board('sr', 582, 0, 0, 18, 700, 300, { role: 'carcass' }),
  board('boden', 18, 0, 0, 564, 18, 300, { role: 'carcass' }), board('deckel', 0, 700, 0, 600, 18, 300, { role: 'carcass' }),
  board('traverse', 18, 300, 0, 564, 100, 18, { role: 'carcass' }), board('fach', 18, 300, 108, 564, 18, 192, { role: 'carcass' }),
  board('zwischenwand', 18, 18, 100, 564, 672, 8, { role: 'back' })
])

test('a part that could not be put in any more goes in before what closes its way: the partition before the top', () => {
  const p = regal()
  const without = steps(p, { insertion: false })
  assert.deepEqual(listed(without), [['carcass Regal', ['sl', 'sr', 'boden', 'deckel', 'traverse', 'fach']], ['back', ['zwischenwand']]])
  const stuck = insertionProblems({ ...p, assemblySteps: without })
  assert.deepEqual(stuck.map((x) => [x.id, x.state, x.closedAt]), [['zwischenwand', 'blocked', 0]], 'by the roles alone the suggestion shuts the partition out')
  // the way with the fewest parts in it is opened, from above before the others: the top waits for the partition
  const withIt = steps(p)
  assert.deepEqual(listed(withIt), [['carcass Regal', ['sl', 'sr', 'boden', 'traverse', 'fach']], ['back', ['zwischenwand']], ['carcass Regal (2)', ['deckel']]])
  assert.deepEqual(insertionProblems({ ...p, assemblySteps: withIt }), [], 'the insertion check finds nothing on the suggested steps')
  assert.equal(insertionPaths({ ...p, assemblySteps: withIt }).find((x) => x.id === 'zwischenwand').ways.top.state, 'free')
})

test('what no order can put right stays, and the insertion check goes on saying so', () => {
  // suggest from here: the carcass is closed in a step that is kept
  const p = regal()
  const kept = [{ id: 'k', title: 'Korpus zuerst', boardIds: ['sl', 'sr', 'boden', 'deckel', 'traverse', 'fach'] }]
  const s = steps({ ...p, assemblySteps: kept }, { keep: 1 })
  assert.deepEqual(listed(s), [['Korpus zuerst', kept[0].boardIds], ['back', ['zwischenwand']]])
  assert.deepEqual(insertionProblems({ ...p, assemblySteps: s }).map((x) => [x.id, x.state]), [['zwischenwand', 'blocked']])
})

test('a part in the way waits only when it need not come first: what carries the part, or what it waits for, cannot', () => {
  const way = (...ids) => ({ state: ids.length ? 'blocked' : 'free', by: ids.map((b) => ({ id: b, step: 0 })), sameStep: [] })
  const stuck = (ways) => [{ id: 'p', step: 1, state: 'blocked', ways: { front: way('f'), top: way('t'), left: way('l', 'l2'), right: way('r'), back: way('b') } , ...ways }]
  const base = new Map([['f', 0], ['t', 0], ['l', 0], ['l2', 0], ['r', 0], ['b', 0], ['p', 1]])
  const none = new Map()
  // nothing in the way of an order: from above first
  assert.deepEqual([...insertionOrder(stuck(), none, base)].map(([k, v]) => [k, [...v]]), [['t', ['p']]])
  // the top carries the part: the next way is taken, the front
  assert.deepEqual([...insertionOrder(stuck(), new Map([['p', new Set(['t'])]]), base)].map(([k, v]) => [k, [...v]]), [['f', ['p']]])
  // the part already waits for the top and the front (a fastener's access): what was asked before stays, the right waits too
  const wait = new Map([['p', new Set(['t', 'f'])]])
  assert.deepEqual([...insertionOrder(stuck(), none, base, wait)].map(([k, v]) => [k, [...v].sort()]), [['p', ['f', 't']], ['r', ['p']]])
  // every way holds a part that is installed already (not in the order): nothing an order can do
  assert.equal(insertionOrder(stuck(), none, new Map([['p', 1]])), null)
  // a part that is not blocked on every way is not asked
  assert.equal(insertionOrder([{ ...stuck()[0], state: 'unknown' }], none, base), null)
})

// a counter: a light base, a heavy top that hangs far over to the right, and a heavy appliance fixed beside the base
const theke = (joints) => project('Theke', [
  board('block', 0, 0, 0, 400, 600, 400, { role: 'carcass', weightKg: 10 }),
  board('platte', 0, 600, 0, 1600, 40, 400, { role: 'worktop', weightKg: 200 }),
  board('geraet', -200, 0, 0, 200, 500, 400, { role: 'appliance', weightKg: 400 })
], joints)
const tipping = (p, assemblySteps) => buildStates({ ...p, assemblySteps }).map((s) => s.tips.length > 0)

test('where more than one group can go in, one after which the piece stands goes before one after which it tips', () => {
  // the appliance is fixed to the base by a bracket's screws, each into one part (no screw reaches through its 200 mm)
  const p = theke([joint('platte', 'block'), joint('geraet', 'block', 'screw', [{ ...SCREW, fastenFrom: 'each' }])])
  const without = steps(p, { tipping: false })
  assert.deepEqual(without.map((s) => s.boardIds), [['block'], ['platte'], ['geraet']])
  assert.deepEqual(tipping(p, without), [false, true, false], 'by the roles alone the top goes on before what keeps it from tipping')
  const withIt = steps(p)
  assert.deepEqual(withIt.map((s) => s.boardIds), [['block'], ['geraet'], ['platte']])
  assert.deepEqual(tipping(p, withIt), [false, false, false], 'no step of the suggestion ends with a piece that tips')
})

test('an order that tips either way is left as the roles give it', () => {
  // the appliance stands beside the base without a joint: it is a piece of its own and keeps nothing from tipping
  const p = theke([joint('platte', 'block')])
  assert.deepEqual(steps(p).map((s) => s.boardIds), [['block'], ['platte'], ['geraet']])
  assert.deepEqual(tipping(p, steps(p)), [false, true, true], 'the build state goes on saying that it tips')
})

test('a step says how it joins its parts: from the fasteners and the type of the joints made in it', () => {
  const dowels = [{ id: 'd', type: 'dowel_pin', diameter: 8, length: 35, quantity: 4, headType: 'countersunk', material: 'steel' }]
  assert.deepEqual(joiningOf([joint('a', 'b'), joint('a', 'c'), joint('a', 'd', 'glued', [])]), ['screw', 'glue'])
  assert.deepEqual(joiningOf([joint('a', 'b', 'glued', dowels)]), ['glue', 'dowel'], 'glue before the rest when they are level')
  assert.deepEqual(joiningOf([joint('a', 'b', 'dado', []), joint('a', 'c', 'loose', []), joint('a', 'd', 'bed', [])]), ['groove', 'bed', 'layIn'])
  assert.deepEqual(joiningOf([joint('a', 'b', 'butt', [])]), [], 'a joint that says nothing about how gives no word')
  assert.deepEqual(joiningOf([joint('a', 'b', 'butt', [{ ...dowels[0], quantity: 0 }])]), [], 'a fastener with no pieces is none')
  // the title gets it for the joints made in the step: the joint to the base is made when the top goes on
  const p = theke([joint('platte', 'block'), joint('geraet', 'block', 'glued', [])])
  const titled = suggestSteps(p, (kind, _path, _bay, joining) => [kind, ...joining].join(' '), id).map((s) => s.title)
  assert.deepEqual(titled, ['carcass', 'appliance glue', 'worktop screw'])
  // the window has a word for each, in both languages
  for (const j of JOININGS) for (const words of [de, en]) assert.equal(typeof words.montage.join[j], 'string', `montage.join.${j}`)
})
