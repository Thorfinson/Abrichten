// Guards how the suggested order is put together (utils/assemblySteps suggestSteps, supportGraph, carrierLoops;
// decision 0336): it follows what carries what as geometry and joints give it, whatever the statics can rate, and it
// keeps a kind of work together, coming back to an earlier kind only for a part that could not go in before. Before,
// the order of the invented frame "Musterregal" (tests/unit/step-order-fixture.mjs) changed its kind of work 12 times
// where 6 would do, went to the plinth four times and to the substructure three times, and was another order once
// the frame's timber had a strength class.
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
const { suggestSteps, supportGraph, supportStatics, carrierLoops, stepWorkKind } = await import('../../src/renderer/src/utils/assemblySteps.ts')
const { measurePlan } = await import('../../src/renderer/src/utils/planMeasure.ts')
const { musterregal } = await import('./step-order-fixture.mjs')

const title = (kind, path, bay) => [kind, path, bay].filter((x) => x !== undefined).join(' ')
const suggested = (p, options) => { let n = 0; return suggestSteps(p, title, () => `s${++n}`, options) }
const boardsOf = (p) => new Map(p.assemblies.flatMap((a) => a.boards.map((b) => [b.id, b])))
/** The kind of work of each step of a plan, by its parts */
const kindsOf = (p, steps) => steps.map((s) => stepWorkKind(s.boardIds.map((id) => boardsOf(p).get(id))))
const at = (steps, id) => steps.findIndex((s) => s.boardIds.includes(id))
const graphOf = (p) => [...supportGraph(p).carriers].map(([id, on]) => [id, [...on].sort()])

// ── What carries what is geometry and joints ────────────────────────────────────

test('the support graph is the same whatever the statics can rate: graded, ungraded and catalogue timber', () => {
  const graded = musterregal({ grade: 'C24' }), ungraded = musterregal({ grade: 'unknown' }), plain = musterregal()
  // nothing differs but the strength class
  assert.deepEqual({ ...graded, materialGrades: undefined }, { ...ungraded, materialGrades: undefined })
  assert.deepEqual(graphOf(graded), graphOf(ungraded))
  assert.deepEqual(graphOf(plain), graphOf(ungraded))
  const { carriers } = supportGraph(graded)
  // a sill lies on its pads and is screwed between its posts: fastened to what carries it, it needs the posts (its
  // pads only share the load). Rated, its stiffness sends its load to the pads alone, which used to make them its
  // carriers once the timber had a class
  assert.deepEqual([...carriers.get('schwelle0')].sort(), ['pfosten0h', 'pfosten0v'])
  assert.deepEqual([...carriers.get('pfosten0h')], ['fuss0h'], 'a post stands on its pad')
  assert.deepEqual([...carriers.get('fuss0h')], [], 'a pad stands on the floor')
  // the inner batten of the doubled beam hangs on the outer one, which lies on the front posts
  assert.deepEqual([...carriers.get('traegerI')], ['traegerA'])
  assert.deepEqual([...carriers.get('traegerA')].sort(), ['pfosten0v', 'pfosten1v', 'pfosten2v', 'pfosten3v'])
  // parts of an early kind of work whose carrier is of a later one
  assert.deepEqual([...carriers.get('blendeL')].sort(), ['pfosten0v', 'pfosten1v'], 'a plinth cover hangs on the frame')
  assert.deepEqual([...carriers.get('anschlag')], ['boden0'], 'a batten of the frame lies on a bottom')
})

test('the supports are read from a run that rates nothing: every part hands its load to all it stands on', () => {
  const s = supportStatics(musterregal({ grade: 'C24' }))
  assert.ok([...s.results.values()].every((r) => r.status === 'notChecked'), 'no part is rated in this run')
  const to = (id) => [...new Set(s.results.get(id).reactions.map((x) => x.to))].sort()
  assert.deepEqual(to('schwelle0'), ['fuss0h', 'fuss0m', 'fuss0v', 'pfosten0h', 'pfosten0v'], 'the pads it lies on and the posts it is screwed between')
  assert.deepEqual(to('fuss0h'), [], 'what stands on the floor hands nothing to a part')
})

// ── A kind of work is kept together ─────────────────────────────────────────────
// Seven kinds of work are in the model (plinth, substructure, back panels, carcass, worktop, drawer boxes, fronts): an
// order that never comes back to a kind changes it six times.

test('the suggested order of the frame keeps a kind of work together and comes back only for what could not go in before', () => {
  const p = musterregal({ grade: 'unknown' })
  const steps = suggested(p)
  assert.deepEqual(measurePlan({ ...p, assemblySteps: steps }), { steps: 14, kindChanges: 9, withSupport: 0, outOfReach: 3, cannotPutIn: 0, wayUnknown: 0 })
  assert.deepEqual(kindsOf(p, steps), ['plinth', 'substructure', 'substructure', 'substructure', 'plinth', 'back', 'carcass', 'carcass', 'carcass',
    'plinth', 'substructure', 'worktop', 'drawer', 'fronts'])
  // the frame goes up in one go: no plinth cover between two of its bays, though the left one could go in after the first
  assert.ok(at(steps, 'blendeL') > at(steps, 'traegerA'))
  assert.equal(at(steps, 'blendeL'), at(steps, 'blendeR'), 'both covers in one step, once the frame stands')
  assert.deepEqual(steps[at(steps, 'blendeL')].boardIds, ['blendeL', 'blendeR'])
  // the three bottoms one after the other: the batten that lies on the first bottom waits until the carcasses are done
  assert.ok(at(steps, 'anschlag') > at(steps, 'boden2'))
  // the three returns, each for a part that could not go in before: the covers hang on the frame, a pad lies in the
  // path of the tool until a side is screwed on from below, the batten lies on a bottom
  assert.deepEqual(steps[9].boardIds, ['fuss0m'])
  assert.ok(at(steps, 'fuss0m') > at(steps, 'seiteL'))
  assert.deepEqual(steps[10].boardIds, ['anschlag'])
  // and what carries a part still comes before it
  const { carriers } = supportGraph(p)
  for (const [id, on] of carriers) for (const c of on) assert.ok(at(steps, c) <= at(steps, id), `${c} carries ${id}`)
})

test('the same frame with graded timber gets the same order', () => {
  const ungraded = suggested(musterregal({ grade: 'unknown' }))
  for (const grade of ['C24', 'C16', undefined]) {
    const p = musterregal({ grade })
    const steps = suggested(p)
    assert.deepEqual(steps.map((s) => [s.title, s.boardIds]), ungraded.map((s) => [s.title, s.boardIds]), `strength class ${grade}`)
    assert.deepEqual(measurePlan({ ...p, assemblySteps: steps }), { steps: 14, kindChanges: 9, withSupport: 0, outOfReach: 3, cannotPutIn: 0, wayUnknown: 0 }, `strength class ${grade}`)
  }
})

// ── Parts that carry each other in a loop ───────────────────────────────────────

test('the parts of a loop of carriers are found, and only those', () => {
  const graph = (pairs) => { const m = new Map(); for (const [id, on] of pairs) m.set(id, new Set(on)); return m }
  // a ← b ← c ← a, with d on a and e alone
  const carriers = graph([['a', ['b']], ['b', ['c']], ['c', ['a']], ['d', ['a']], ['e', []]])
  const loops = carrierLoops(carriers, new Set(['a', 'b', 'c', 'd', 'e']))
  assert.deepEqual([...loops.keys()].sort(), ['a', 'b', 'c'])
  assert.deepEqual([...loops.get('a')].sort(), ['a', 'b', 'c'])
  assert.equal(loops.get('a'), loops.get('c'), 'one list per loop')
  // a carrier that is not among the parts asked (installed already) closes no loop
  assert.deepEqual([...carrierLoops(carriers, new Set(['a', 'b', 'd', 'e']))], [])
  // two loops stay two
  const two = carrierLoops(graph([['a', ['b']], ['b', ['a']], ['c', ['d', 'a']], ['d', ['c']]]), new Set(['a', 'b', 'c', 'd']))
  assert.deepEqual([[...two.get('a')].sort(), [...two.get('c')].sort()], [['a', 'b'], ['c', 'd']])
  // a long chain is no loop, and costs no deep recursion
  const chain = graph(Array.from({ length: 5000 }, (_, i) => [`n${i}`, i ? [`n${i - 1}`] : []]))
  assert.deepEqual([...carrierLoops(chain, new Set(chain.keys()))], [])
})

test('parts that carry each other in a loop go in together with their kind of work, not after everything else', () => {
  // "Musterkranz": four posts, and on them four rails that each rest with one end on the next. Two of the rails are of
  // the frame, two belong to the carcass. A panel stands on the floor in front
  const board = (id, [width, height, depth], [x, y, z], extra = {}) => ({ id, name: id, width, height, depth, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'fichte', color: '#fff', ...extra })
  const dowels = [{ id: 'f', type: 'dowel_pin', diameter: 8, length: 40, quantity: 2, headType: 'none', material: 'beech' }]
  const joint = (a, b) => ({ id: `${a}~${b}`, type: 'dowel', boardA: a, boardB: b, position: { x: 0, y: 0, z: 0 }, fasteners: dowels })
  const S = { role: 'substructure' }, C = { role: 'carcass', materialId: 'multiplex-birke' }
  const p = { id: 'kranz', name: 'Musterkranz', displayUnit: 'mm', language: 'de', createdAt: '', updatedAt: '', assemblies: [{ id: 'a', name: 'Kranz', visible: true, boards: [
    board('pfostenA', [40, 700, 40], [0, 0, 0], S), board('pfostenB', [40, 700, 40], [600, 0, 0], S), board('pfostenC', [40, 700, 40], [600, 0, 600], S), board('pfostenD', [40, 700, 40], [0, 0, 600], S),
    board('riegelA', [600, 40, 40], [0, 700, 0], S), board('riegelB', [40, 40, 600], [600, 700, 0], C), board('riegelC', [600, 40, 40], [40, 700, 600], S), board('riegelD', [40, 40, 600], [0, 700, 40], C),
    board('tafel', [640, 500, 18], [0, 0, 700], { role: 'visible', materialId: 'multiplex-birke' })
  ], joints: [joint('riegelA', 'riegelB'), joint('riegelB', 'riegelC'), joint('riegelC', 'riegelD'), joint('riegelD', 'riegelA')] }] }
  const { carriers } = supportGraph(p)
  assert.deepEqual(['riegelA', 'riegelB', 'riegelC', 'riegelD'].map((id) => [...carriers.get(id)]), [['riegelB'], ['riegelC'], ['riegelD'], ['riegelA']])
  const steps = suggested(p)
  // the rails of the frame take the two of the carcass with them (listed after them); the panel, which waits for
  // nothing, comes after. Before, the loop was taken up only when nothing else could go in: after the panel
  assert.deepEqual(steps.map((s) => [s.title, s.boardIds]), [
    ['substructure', ['pfostenA', 'pfostenB', 'pfostenC', 'pfostenD', 'riegelA', 'riegelC', 'riegelB', 'riegelD']],
    ['fronts', ['tafel']]
  ])
})
