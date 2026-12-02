// Guards how the suggested order is put together (utils/assemblySteps suggestSteps, supportGraph, carrierLoops;
// decision 0336): it follows what carries what as geometry and joints give it, whatever the statics can rate, and it
// keeps a kind of work together, coming back to an earlier kind only for a part that could not go in before. Before,
// the order of the invented frame "Musterregal" (tests/e2e/step-order-fixture.ts) changed its kind of work 12 times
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
const { musterregal } = await import('../e2e/step-order-fixture.ts')

const title = (kind, path, bay) => [kind, path, bay].filter((x) => x !== undefined).join(' ')
const suggested = (p, options) => { let n = 0; return suggestSteps(p, title, () => `s${++n}`, options) }
const boardsOf = (p) => new Map(p.assemblies.flatMap((a) => a.boards.map((b) => [b.id, b])))
/** The kind of work of each step of a plan, by its parts */
const kindsOf = (p, steps) => steps.map((s) => stepWorkKind(s.boardIds.map((id) => boardsOf(p).get(id))))
const at = (steps, id) => steps.findIndex((s) => s.boardIds.includes(id))
const graphOf = (p) => [...supportGraph(p).carriers].map(([id, on]) => [id, [...on].sort()])
/** What the suggested order of the frame measures, by the checks of its steps */
const MEASURED = { steps: 16, kindChanges: 10, withSupport: 0, outOfReach: 3, cannotPutIn: 0, wayUnknown: 0, partsShutOut: 0, partsAfterTheirLoad: 0, fastenersOutOfReach: 14, fastenersLeftToStep: 0 }

// ── What carries what is geometry and joints ────────────────────────────────────

test('the support graph is the same whatever the statics can rate: graded, ungraded and catalogue timber', () => {
  const graded = musterregal({ grade: 'C24' }), ungraded = musterregal({ grade: 'unknown' }), plain = musterregal()
  // nothing differs but the strength class
  assert.deepEqual({ ...graded, materialGrades: undefined }, { ...ungraded, materialGrades: undefined })
  assert.deepEqual(graphOf(graded), graphOf(ungraded))
  assert.deepEqual(graphOf(plain), graphOf(ungraded))
  const { carriers } = supportGraph(graded)
  // a sill lies on its pads and is screwed between its posts: it needs the posts it is fastened to, and the pads it
  // lies on (decision 0339: a part is never installed after a part that rests on it; before, a part fastened to some
  // of what carries it needed only those, and a sill was suggested before the pad under it). Rated, its stiffness
  // sends its load to the pads alone; the graph is the same either way
  assert.deepEqual([...carriers.get('schwelle0')].sort(), ['fuss0h', 'fuss0m', 'fuss0v', 'pfosten0h', 'pfosten0v'])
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
  // what stands on the floor hands nothing to a part: all of it to the floor (since decision 0411 said as a reaction there)
  assert.deepEqual(to('fuss0h'), [null], 'what stands on the floor hands nothing to a part')
})

// ── A kind of work is kept together ─────────────────────────────────────────────
// Seven kinds of work are in the model (plinth, substructure, back panels, carcass, worktop, drawer boxes, fronts): an
// order that never comes back to a kind changes it six times.

test('the suggested order of the frame keeps a kind of work together and comes back only for what could not go in before', () => {
  const p = musterregal({ grade: 'unknown' })
  const steps = suggested(p)
  assert.deepEqual(measurePlan({ ...p, assemblySteps: steps }), MEASURED)
  assert.deepEqual(kindsOf(p, steps), ['plinth', 'substructure', 'substructure', 'substructure', 'plinth', 'back', 'carcass', 'carcass', 'carcass',
    'plinth', 'substructure', 'substructure', 'plinth', 'worktop', 'drawer', 'fronts'])
  // the frame goes up in one go: no plinth cover between two of its bays, though the left one could go in after the first
  assert.ok(at(steps, 'blendeL') > at(steps, 'traegerA'))
  assert.deepEqual(steps[4].boardIds, ['blendeR'], 'the right cover once the frame stands')
  // the three bottoms one after the other: the batten that lies on the first bottom waits until the carcasses are done
  assert.ok(at(steps, 'anschlag') > at(steps, 'boden2'))
  // the returns, each for a part that could not go in before: the covers hang on the frame, a pad lies in the path of
  // the tool until a side is screwed on from below, the batten lies on a bottom — and, since decision 0339, the first
  // sill lies on that pad, so it waits for it (before, it was suggested with its bay, eight steps before the pad under
  // it), and the left cover, which hides the sill's screws, waits for the sill
  assert.deepEqual(steps[9].boardIds, ['fuss0m'])
  assert.ok(at(steps, 'fuss0m') > at(steps, 'seiteL'))
  assert.deepEqual(steps.slice(10, 13).map((s) => s.boardIds), [['schwelle0'], ['anschlag'], ['blendeL']])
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
    assert.deepEqual(measurePlan({ ...p, assemblySteps: steps }), MEASURED, `strength class ${grade}`)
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
  // each rail needs the rail its end rests on, and the post it lies on (decision 0339; before, only the rail it is dowelled to)
  assert.deepEqual(['riegelA', 'riegelB', 'riegelC', 'riegelD'].map((id) => [...carriers.get(id)].sort()), [['pfostenA', 'riegelB'], ['pfostenB', 'riegelC'], ['pfostenC', 'riegelD'], ['pfostenD', 'riegelA']])
  const steps = suggested(p)
  // the rails of the frame take the two of the carcass with them (listed after them); the panel, which waits for
  // nothing, comes after. Before, the loop was taken up only when nothing else could go in: after the panel
  assert.deepEqual(steps.map((s) => [s.title, s.boardIds]), [
    ['substructure', ['pfostenA', 'pfostenB', 'pfostenC', 'pfostenD', 'riegelA', 'riegelC', 'riegelB', 'riegelD']],
    ['fronts', ['tafel']]
  ])
})

// ── The suggestion is measured by the app's own checks (decision 0337) ──────────

const { suggestVariants, betterVariant, plainRoleOrder, easeReach } = await import('../../src/renderer/src/utils/assemblySteps.ts')
const asSteps = (order) => order.map((d, i) => ({ id: `s${i + 1}`, title: '', boardIds: d.boardIds }))

test('of two orders the better one has fewer parts shut out, then fewer fasteners out of reach, then fewer supports, then fewer changes of kind', () => {
  const v = (shutOut, reach, withSupport, kindChanges) => ({ shutOut, reach, withSupport, kindChanges })
  // a part that cannot be put in outweighs everything else
  assert.ok(betterVariant(v(0, 90, 9, 9), v(1, 0, 0, 0)))
  // then the fasteners, whatever the supports and the changes of kind
  assert.ok(betterVariant(v(1, 10, 9, 9), v(1, 11, 0, 0)))
  // then the steps that need a temporary support
  assert.ok(betterVariant(v(1, 10, 2, 9), v(1, 10, 3, 0)))
  // and last the changes of the kind of work
  assert.ok(betterVariant(v(1, 10, 2, 4), v(1, 10, 2, 5)))
  assert.ok(!betterVariant(v(1, 10, 2, 5), v(1, 10, 2, 5)), 'equal is not better')
  assert.ok(!betterVariant(v(1, 0, 0, 0), v(0, 90, 9, 9)))
  // supports that were not asked count as none on both sides
  assert.ok(betterVariant({ shutOut: 0, reach: 1, kindChanges: 2 }, { shutOut: 0, reach: 1, kindChanges: 3 }))
})

test('the suggestion works out its orders, counts each as the checks count it, and takes the best', () => {
  const p = musterregal({ grade: 'C24' })
  const variants = suggestVariants(p)
  // one order keeps every part within its kind of work, the other lets every part in the path of a tool wait
  assert.deepEqual(variants.map((v) => [v.wishes, v.held, v.order.length, v.shutOut, v.reach, v.withSupport, v.kindChanges, v.chosen]), [
    ['kind', false, 13, 0, 15, 0, 8, false],
    ['all', false, 16, 0, 14, 0, 10, true]
  ])
  for (const v of variants) {
    const m = measurePlan({ ...p, assemblySteps: asSteps(v.order) })
    // its own numbers are those of the app's checks on its steps
    assert.deepEqual([v.shutOut, v.reach, v.withSupport, v.kindChanges], [m.partsShutOut, m.fastenersOutOfReach + m.fastenersLeftToStep, m.withSupport, m.kindChanges], v.wishes)
  }
  const chosen = variants.find((v) => v.chosen)
  assert.ok(variants.every((v) => !betterVariant(v, chosen)), 'none is better than the one taken')
  assert.deepEqual(suggested(p).map((s) => s.boardIds), chosen.order.map((d) => d.boardIds), 'and that one is what is suggested')
  // here the two differ by one pad: left with the other pads, it lies in the path of the tool when a side is screwed
  // on from below (one fastener more out of reach); waiting for that joint, it takes the sill that lies on it and the
  // cover that hides the sill's screws with it: three steps and two changes of kind more
  const [kind, all] = variants
  const padAt = (v) => v.order.findIndex((d) => d.boardIds.includes('fuss0m'))
  assert.equal(padAt(kind), 0)
  assert.ok(padAt(all) > all.order.findIndex((d) => d.boardIds.includes('seiteL')))
})

/** A cabinet whose partition is shut in once it is closed: "Musterschrank", two sides on the floor, a bottom, a rail at
 *  the back and a fixed shelf at the front screwed between them, a top on the sides, and between rail and shelf a thin
 *  partition that ends below the top */
function musterschrank() {
  const board = (id, [x, y, z], [width, height, depth], extra = {}) => ({ id, name: id, width, height, depth, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', color: '#fff', role: 'carcass', ...extra })
  const screws = [{ id: 'f', type: 'wood_screw', diameter: 4, length: 40, quantity: 3, headType: 'countersunk', material: 'steel' }]
  const joint = (a, b) => ({ id: `${a}~${b}`, type: 'screw', boardA: a, boardB: b, position: { x: 0, y: 0, z: 0 }, fasteners: screws })
  return { id: 'schrank', name: 'Musterschrank', displayUnit: 'mm', language: 'de', createdAt: '', updatedAt: '', assemblies: [{ id: 'a', name: 'Schrank', visible: true, boards: [
    board('seiteL', [0, 0, 0], [18, 700, 300]), board('seiteR', [582, 0, 0], [18, 700, 300]),
    board('boden', [18, 0, 0], [564, 18, 300]), board('deckel', [0, 700, 0], [600, 18, 300]),
    board('traverse', [18, 300, 0], [564, 100, 18]), board('fach', [18, 300, 108], [564, 18, 192]),
    board('zwischenwand', [18, 18, 100], [564, 672, 8], { role: 'back' })
  ], joints: [joint('boden', 'seiteL'), joint('boden', 'seiteR'), joint('traverse', 'seiteL'), joint('traverse', 'seiteR'), joint('fach', 'seiteL'), joint('fach', 'seiteR'), joint('deckel', 'seiteL'), joint('deckel', 'seiteR')] }] }
}

test('guard: the suggested order shuts out no more parts and needs no more temporary supports than the plain order of the roles', () => {
  const models = { 'Musterregal, graded': musterregal({ grade: 'C24' }), 'Musterregal, ungraded': musterregal({ grade: 'unknown' }), Musterschrank: musterschrank() }
  const seen = {}
  for (const [name, p] of Object.entries(models)) {
    const plain = measurePlan({ ...p, assemblySteps: asSteps(plainRoleOrder(p)) })
    const mine = measurePlan({ ...p, assemblySteps: suggested(p) })
    assert.ok(mine.partsShutOut <= plain.partsShutOut, `${name}: ${mine.partsShutOut} parts shut out, the plain order ${plain.partsShutOut}`)
    assert.ok(mine.withSupport <= plain.withSupport, `${name}: ${mine.withSupport} steps with a support, the plain order ${plain.withSupport}`)
    seen[name] = [plain.partsShutOut, mine.partsShutOut, plain.withSupport, mine.withSupport]
  }
  // what the guard has to hold against: by the roles alone parts of the frame hang and lie on nothing for a while, and
  // the cabinet's partition can no longer be put in once its top is on
  assert.deepEqual(seen, { 'Musterregal, graded': [0, 0, 4, 0], 'Musterregal, ungraded': [0, 0, 4, 0], Musterschrank: [1, 0, 0, 0] })
  // the plain order of the roles is one step per group, whatever carries what
  assert.deepEqual(plainRoleOrder(musterschrank()).map((d) => [d.kind, d.boardIds]), [
    ['carcass', ['seiteL', 'seiteR', 'boden', 'deckel', 'traverse', 'fach']], ['back', ['zwischenwand']]
  ])
})

test('a part that cannot be put in gives up the wishes of the reach that keep it behind what closes its way', () => {
  const way = (...ids) => ({ state: ids.length ? 'blocked' : 'free', by: ids.map((b) => ({ id: b, step: 0 })), sameStep: [] })
  const stuck = [{ id: 'p', step: 3, state: 'blocked', ways: { front: way('f'), top: way('t'), left: way('l'), right: way('r'), back: way('b') } }]
  const base = new Map([['f', 0], ['t', 1], ['l', 0], ['r', 0], ['b', 0], ['x', 2], ['p', 3], ['q', 3]])
  const none = new Map()
  // p waits for the joint of t and x (it lies in the path of their screws), q waits for l: p's wish for the top goes
  const reach = new Map([['p', new Set(['t', 'x'])], ['q', new Set(['l'])]])
  assert.deepEqual([...easeReach(stuck, none, base, reach)].map(([k, v]) => [k, [...v]]), [['p', ['x']], ['q', ['l']]], 'from above first')
  // the top carries the part: that way cannot be opened, the front can, and no wish keeps p behind the front
  const carried = new Map([['p', new Set(['t'])]])
  assert.equal(easeReach(stuck, carried, base, reach), null)
  // a chain counts too: p waits for x, and x waits for the top. Every wish on the way from the top to p goes
  const chain = new Map([['p', new Set(['x'])], ['x', new Set(['t'])], ['q', new Set(['l'])]])
  assert.deepEqual([...easeReach(stuck, none, base, chain)].map(([k, v]) => [k, [...v]]), [['q', ['l']]])
  // nothing to give up: no wish lies between a part in its way and the part
  assert.equal(easeReach(stuck, none, base, new Map([['q', new Set(['l'])]])), null)
  // a part that is not blocked on every way, or is not being ordered, is not asked
  assert.equal(easeReach([{ ...stuck[0], state: 'unknown' }], none, base, reach), null)
  assert.equal(easeReach(stuck, none, new Map([['t', 1], ['x', 2]]), reach), null)
})
