// Guards the suggested order (utils/assemblySteps suggestSteps, supportGraph): it builds bottom-up along what carries
// what in the finished piece — the plinth first, then the frame bay by bay, then what rests on or hangs from what is
// already there — with the part roles only as a tie-breaker; and editing the steps: split, merge, suggest from here,
// ids a key dimension names kept. Before, the plinth came last and nearly every step needed a temporary support.
// Invented data: a kitchen run "Musterküche" on a frame and a plinth.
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
const { suggestSteps, supportGraph, splitStep, mergeWithNext, carryStepIds } = await import('../../src/renderer/src/utils/assemblySteps.ts')
const { buildStates } = await import('../../src/renderer/src/utils/buildStates.ts')

const board = (id, w, h, d, [x, y, z], extra = {}) => ({
  id, name: id, width: w, height: h, depth: d, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 },
  materialId: 'fichte', color: '#fff', ...extra
})
const SCREWS = [{ id: 's', type: 'wood_screw', diameter: 5, length: 60, quantity: 2, headType: 'countersunk', material: 'steel' }]
const joint = (a, b) => ({ id: `${a}~${b}`, type: 'screw', boardA: a, boardB: b, position: { x: 0, y: 0, z: 0 }, fasteners: SCREWS })
const XS = [0, 600, 1200, 1800]

/** A kitchen run on a frame: three plinth rails on the floor, four frame lines of posts on them, rails screwed between the
 *  posts, a bottom per bay on the plinth, a back panel on the back posts, end panels on the floor screwed to the end
 *  posts, a worktop on the rails and end panels, an appliance on the third bottom, a drawer box and three fronts. */
function kitchen({ extraBoards = [], extraAssemblies = [] } = {}) {
  const boards = [], joints = []
  for (const [k, z] of [0, 270, 520].entries()) boards.push(board(`sockel${k}`, 1840, 100, 40, [0, 0, z], { role: 'plinth' }))
  for (const [k, x] of XS.entries()) {
    boards.push(board(`p${k}h`, 40, 680, 40, [x, 100, 0], { role: 'substructure' }))
    boards.push(board(`p${k}v`, 40, 680, 40, [x, 100, 520], { role: 'substructure' }))
  }
  for (let k = 0; k < 3; k++) {
    for (const [s, z] of [['h', 0], ['v', 520]]) {
      const id = `r${k}${s}`
      boards.push(board(id, 560, 40, 40, [XS[k] + 40, 740, z], { role: 'substructure' }))
      joints.push(joint(id, `p${k}${s}`), joint(id, `p${k + 1}${s}`))
    }
    boards.push(board(`boden${k}`, 560, 19, 560, [XS[k] + 40, 100, 0], { role: 'carcass', materialId: 'multiplex-birke' }))
  }
  boards.push(board('rueck', 1840, 640, 8, [0, 100, -8], { role: 'back', materialId: 'hdf' }))
  for (let k = 0; k < 4; k++) joints.push(joint('rueck', `p${k}h`))
  boards.push(board('wangeL', 19, 780, 580, [-19, 0, -8], { role: 'visible', materialId: 'multiplex-birke' }))
  boards.push(board('wangeR', 19, 780, 580, [1840, 0, -8], { role: 'visible', materialId: 'multiplex-birke' }))
  joints.push(joint('wangeL', 'p0h'), joint('wangeL', 'p0v'), joint('wangeR', 'p3h'), joint('wangeR', 'p3v'))
  boards.push(board('platte', 1878, 38, 600, [-19, 780, -8], { role: 'worktop', materialId: 'multiplex-birke' }))
  boards.push(board('geraet', 540, 560, 520, [1250, 119, 10], { role: 'appliance', weightKg: 30 }))
  boards.push(board('kasten', 500, 150, 480, [70, 560, 30], { role: 'drawer', materialId: 'multiplex-birke' }))
  for (let k = 0; k < 3; k++) boards.push(board(`front${k}`, 596, 676, 19, [XS[k] + 22, 102, 562], { role: 'visible', materialId: 'multiplex-birke' }))
  return {
    id: 'k', name: 'Musterküche', displayUnit: 'mm', language: 'de', createdAt: '', updatedAt: '',
    assemblies: [{ id: 'a', name: 'Küche', visible: true, boards: [...boards, ...extraBoards], joints }, ...extraAssemblies]
  }
}
const title = (kind, path, bay) => [kind, path, bay].filter((x) => x !== undefined).join(' ')
let n = 0
const id = () => `s${++n}`

test('the suggested order builds bottom-up: plinth, the frame bay by bay, then what rests on it; no step needs a support', () => {
  const p = kitchen()
  const steps = suggestSteps(p, title, id)
  assert.deepEqual(steps.map((s) => s.title), [
    'plinth', 'substructureBay Küche 1', 'substructureBay Küche 2', 'substructureBay Küche 3',
    'back', 'carcass Küche', 'endPanels', 'worktop', 'appliance', 'drawer', 'fronts'
  ])
  assert.deepEqual(steps[0].boardIds, ['sockel0', 'sockel1', 'sockel2'])
  const states = buildStates({ ...p, assemblySteps: steps })
  assert.deepEqual(states.map((s) => s.temporarySupport), steps.map(() => false), 'what stands after each step stands on its own')
  assert.deepEqual(states.flatMap((s) => s.needSupport.map((x) => x.id)), [])

  // the order by roles alone, plinth last (as suggested before): every step before it needs a support
  const before = [...steps.slice(1), steps[0]]
  const old = buildStates({ ...p, assemblySteps: before })
  assert.ok(old.slice(0, -1).every((s) => s.temporarySupport), 'the frame on nothing needs a support at every step')
})

test('the support graph: posts rest on the plinth, the worktop on the frame and the end panels, fronts on nothing', () => {
  const { carriers } = supportGraph(kitchen())
  assert.deepEqual([...carriers.get('p0h')], ['sockel0'])
  assert.deepEqual([...carriers.get('sockel0')], [], 'on the floor')
  assert.ok(['wangeL', 'wangeR', 'r0h', 'p1h'].every((c) => carriers.get('platte').has(c)))
  assert.deepEqual([...carriers.get('rueck')].sort(), ['p0h', 'p1h', 'p2h', 'p3h'])
  assert.deepEqual([...carriers.get('front0')], [])
  assert.deepEqual([...carriers.get('geraet')], ['boden2'])
})

test('a part waits for what carries it, whatever its role: a top unit on the worktop comes after the worktop', () => {
  // a small cabinet (role carcass) standing on the worktop: by roles it would come before the worktop
  const top = { id: 'b', name: 'Aufsatz', visible: true, joints: [joint('aufL', 'aufBoden'), joint('aufR', 'aufBoden')], boards: [
    board('aufBoden', 600, 19, 300, [100, 818, 0], { role: 'carcass', materialId: 'multiplex-birke' }),
    board('aufL', 19, 400, 300, [81, 818, 0], { role: 'carcass', materialId: 'multiplex-birke' }),
    board('aufR', 19, 400, 300, [700, 818, 0], { role: 'carcass', materialId: 'multiplex-birke' })
  ] }
  const p = kitchen({ extraAssemblies: [top] })
  const steps = suggestSteps(p, title, id)
  const at = (t) => steps.findIndex((s) => s.title === t)
  assert.ok(at('carcass Aufsatz') > at('worktop'), steps.map((s) => s.title).join(', '))
  assert.ok(at('carcass Küche') < at('worktop'))
  const states = buildStates({ ...p, assemblySteps: steps })
  assert.deepEqual(states.flatMap((s) => s.needSupport.map((x) => x.id)), [])
})

test('a part waits for everything it rests on, also what it is not fastened to: a top screwed to its sides goes in after the back it lies on', () => {
  // a wall cabinet: the top rests on the sides (screwed) and on the edge of the back panel, which stands on the bottom.
  // Decision 0339: a part is never installed after a part that rests on it. Before (decision 0140) a part fastened to
  // some of what carries it needed only those, and the top went in with the sides, before the back panel under it
  const M = { materialId: 'multiplex-birke', role: 'carcass' }
  const p = {
    id: 'w', name: 'Musterschrank', displayUnit: 'mm', language: 'de', createdAt: '', updatedAt: '',
    assemblies: [{ id: 'a', name: 'Schrank', visible: true, boards: [
      board('links', 18, 720, 300, [0, 0, 0], M), board('rechts', 18, 720, 300, [582, 0, 0], M),
      board('boden', 564, 18, 300, [18, 0, 0], M), board('deckel', 564, 18, 300, [18, 702, 0], M),
      board('rueck', 564, 684, 8, [18, 18, 0], { materialId: 'hdf', role: 'back' })
    ], joints: [joint('boden', 'links'), joint('boden', 'rechts'), joint('deckel', 'links'), joint('deckel', 'rechts')] }]
  }
  const { carriers } = supportGraph(p)
  assert.deepEqual([...carriers.get('deckel')].sort(), ['links', 'rechts', 'rueck'])
  assert.deepEqual([...carriers.get('rueck')], ['boden'])
  assert.deepEqual(suggestSteps(p, title, id).map((s) => [s.title, s.boardIds]), [
    ['carcass Schrank', ['links', 'rechts', 'boden']],
    ['back', ['rueck']],
    ['carcass Schrank (2)', ['deckel']]
  ])
})

test('suggest from here keeps the steps before and counts their parts as installed', () => {
  const p = kitchen()
  const mine = [{ id: 'm1', title: 'Sockel von Hand', boardIds: ['sockel0', 'sockel1', 'sockel2'], note: 'ausrichten' }, { id: 'm2', title: 'Rest', boardIds: ['p0h'] }]
  const steps = suggestSteps({ ...p, assemblySteps: mine }, title, id, { keep: 1 })
  assert.deepEqual(steps[0], mine[0], 'the kept step stays as it was')
  assert.equal(steps[1].title, 'substructureBay Küche 1')
  assert.ok(steps[1].boardIds.includes('p0h'), 'a part of a later step is suggested anew')
  assert.ok(!steps.slice(1).some((s) => s.boardIds.some((b) => b.startsWith('sockel'))), 'kept parts are not suggested again')
  assert.equal(new Set(steps.flatMap((s) => s.boardIds)).size, steps.flatMap((s) => s.boardIds).length, 'every part once')
})

test('split, merge, and the ids a key dimension names', () => {
  const steps = [{ id: 'a', title: 'Korpus', boardIds: ['x', 'y', 'z'], note: 'erst' }, { id: 'b', title: 'Rest', boardIds: ['w'], note: 'dann' }]
  const split = splitStep(steps, 'a', ['y', 'nope'], { id: 'c', title: 'Korpus (2)' })
  assert.deepEqual(split.map((s) => [s.id, s.boardIds]), [['a', ['x', 'z']], ['c', ['y']], ['b', ['w']]])
  assert.equal(splitStep(steps, 'a', ['x', 'y', 'z'], { id: 'c', title: '' }), steps, 'all parts: nothing to split')
  assert.equal(splitStep(steps, 'a', [], { id: 'c', title: '' }), steps)
  const merged = mergeWithNext(steps, 'a')
  assert.deepEqual(merged, [{ id: 'a', title: 'Korpus', boardIds: ['x', 'y', 'z', 'w'], note: 'erst\ndann' }])
  assert.equal(mergeWithNext(steps, 'b'), steps, 'the last step has no next one')
  // only the second is named: the merged step keeps its id
  assert.equal(mergeWithNext(steps, 'a', new Set(['b']))[0].id, 'b')
  // a suggestion: a named step id goes to the new step with most of its parts
  const fresh = [{ id: 'n1', title: '1', boardIds: ['x'] }, { id: 'n2', title: '2', boardIds: ['y', 'z', 'w'] }]
  assert.deepEqual(carryStepIds(steps, fresh, new Set(['a'])).map((s) => s.id), ['n1', 'a'])
  assert.deepEqual(carryStepIds(steps, fresh, new Set()).map((s) => s.id), ['n1', 'n2'])
})
