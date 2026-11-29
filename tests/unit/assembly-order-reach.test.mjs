// Guards that the suggested order reads the reach of the tool (utils/assemblySteps suggestSteps, reachOrder; decision
// 0210): a part that lies in the tool's path of a fastener goes in a step after the joint is made, where an order can
// do that without installing a part before what carries it. Before, the suggestion went by what carries what and the
// part roles alone, and proposed steps whose screws an earlier step had closed the access to — which the reach check
// (utils/drillingReach) then reported on the suggestion's own steps. Both read one geometry (utils/toolPath).
// Invented data: two shelf units "Regal" side by side.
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
const { suggestSteps, reachOrder } = await import('../../src/renderer/src/utils/assemblySteps.ts')
const { reachProblems } = await import('../../src/renderer/src/utils/drillingReach.ts')
const { reachBlocks } = await import('../../src/renderer/src/utils/toolPath.ts')

const board = (id, x, y, z, width, height, depth, extra = {}) => ({
  id, name: id, width, height, depth, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', color: '#fff', ...extra
})
const screws = (a, b) => ({ id: `${a}~${b}`, type: 'screw', boardA: a, boardB: b, position: { x: 0, y: 0, z: 0 },
  fasteners: [{ id: 'f', type: 'wood_screw', diameter: 4, length: 40, quantity: 3, headType: 'countersunk', material: 'steel' }] })
const project = (assemblies) => ({ id: 'p', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '', updatedAt: '', assemblies })
const title = (kind, path, bay) => [kind, path, bay].filter((x) => x !== undefined).join(' ')
let n = 0
const id = () => `s${++n}`
const steps = (p, options) => suggestSteps(p, title, id, options)
/** The reach problems the tool cannot get past (a part of an earlier step in the way), with the given steps */
const blocked = (p, assemblySteps) => reachProblems({ ...p, assemblySteps }).filter((r) => !r.sameStep)

// the right unit: its bottom is screwed through its left side from outside. The left unit stands 100 mm beside it,
// so its side lies in the path of the tool
const right = (role) => ({ id: 'r', name: 'Regal rechts', visible: true, joints: [screws('bottom', 'side')], boards: [
  board('side', 0, 0, 0, 18, 720, 300, { role }), board('bottom', 18, 0, 0, 564, 18, 300, { role })
] })
const left = (role, joints = []) => ({ id: 'l', name: 'Regal links', visible: true, joints, boards: [board('neighbour', -118, 0, 0, 18, 720, 300, { role })] })

test('a part in the path of the tool goes in after the joint is made: the unit beside it comes second', () => {
  // in the order of the assemblies the left unit would go in first, and close the access to the right unit's screws
  const p = project([left('carcass'), right('carcass')])
  assert.deepEqual(reachBlocks(p).map((b) => [b.jointId, b.throughId, b.blockerId, b.count]), [['bottom~side', 'side', 'neighbour', 3]])
  const without = steps(p, { blocks: [] })
  assert.deepEqual(without.map((s) => [s.title, s.boardIds]), [['carcass Regal links', ['neighbour']], ['carcass Regal rechts', ['side', 'bottom']]])
  assert.equal(blocked(p, without).length, 1, 'by the roles alone the suggestion closes the access')
  const withReach = steps(p)
  assert.deepEqual(withReach.map((s) => [s.title, s.boardIds]), [['carcass Regal rechts', ['side', 'bottom']], ['carcass Regal links', ['neighbour']]])
  assert.deepEqual(reachProblems({ ...p, assemblySteps: withReach }), [], 'the reach check finds nothing on the suggested steps')
})

test('a role that comes first waits too; a group whose part is in the way is split and its steps are counted', () => {
  // a plinth strip by role goes in before every carcass: here it stands in the path of the tool
  const p = project([{ ...right('carcass'), boards: [...right('carcass').boards, board('neighbour', -118, 0, 0, 18, 720, 300, { role: 'plinth' })] }])
  assert.deepEqual(steps(p).map((s) => [s.title, s.boardIds]), [['carcass Regal rechts', ['side', 'bottom']], ['plinth', ['neighbour']]])
  // all three in one group (no role): one step would leave the order within the step open
  const one = project([{ ...right(undefined), boards: [...right(undefined).boards, board('neighbour', -118, 0, 0, 18, 720, 300)] }])
  const split = steps(one)
  assert.deepEqual(split.map((s) => [s.title, s.boardIds]), [['other Regal rechts', ['side', 'bottom']], ['other Regal rechts (2)', ['neighbour']]])
  assert.deepEqual(reachProblems({ ...one, assemblySteps: split }), [])
})

test('two parts in each other\'s way: no order puts it right, the suggestion stays and the reach check says so', () => {
  // the left unit's own bottom is screwed through its side too, from the side that faces the right unit
  const l = left('carcass', [screws('bottomL', 'neighbour')])
  l.boards.push(board('bottomL', -682, 0, 0, 564, 18, 300, { role: 'carcass' }))
  const p = project([l, right('carcass')])
  const s = steps(p)
  assert.deepEqual(s.map((x) => x.title), ['carcass Regal links', 'carcass Regal rechts'])
  // the path of the tool is a box 250 mm long: it meets the side beside it and the bottom behind that side
  assert.deepEqual(blocked(p, s).map((r) => [r.jointId, r.blockerId]), [['bottom~side', 'neighbour'], ['bottom~side', 'bottomL']])
})

test('what carries a part goes in before it, whatever lies in the path of a tool', () => {
  // a part that carries one of the joint's two parts cannot wait for the joint
  const blocks = [{ jointId: 'j', boardA: 'a', boardB: 'b', fastenerId: 'f', fastenerType: 'wood_screw', throughId: 'a', blockerId: 'c', count: 2 }]
  const base = new Map([['c', 0], ['a', 1], ['b', 1]])
  assert.deepEqual([...reachOrder(blocks, new Map([['a', new Set(['c'])], ['b', new Set()], ['c', new Set()]]), base)], [])
  // without that it waits for both parts of the joint
  const wait = reachOrder(blocks, new Map([['a', new Set()], ['b', new Set()], ['c', new Set()]]), base)
  assert.deepEqual([...wait.get('c')].sort(), ['a', 'b'])
  // a part installed before ("suggest from here") waits for nothing, and nothing waits for it
  assert.deepEqual([...reachOrder(blocks, new Map(), new Map([['a', 0], ['b', 0]]))], [])
  assert.deepEqual([...reachOrder(blocks, new Map(), new Map([['c', 0], ['b', 1]])).get('c')], ['b'])
})

test('suggest from here: the kept steps stay, and only the rest is ordered by the reach', () => {
  const p = project([left('carcass'), right('carcass')])
  const kept = [{ id: 'k', title: 'Links zuerst', boardIds: ['neighbour'] }]
  const s = steps({ ...p, assemblySteps: kept }, { keep: 1 })
  assert.deepEqual(s.map((x) => [x.title, x.boardIds]), [['Links zuerst', ['neighbour']], ['carcass Regal rechts', ['side', 'bottom']]])
  assert.equal(blocked(p, s).length, 1, 'the kept step closed the access: the reach check says it')
})
