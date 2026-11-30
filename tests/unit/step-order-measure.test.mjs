// Guards the measure of a plan (utils/assemblySteps measureOf, utils/planMeasure measurePlan) and holds the suggested
// order of an invented frame in its numbers: how many steps, how many times the kind of work changes along them, and
// how many steps need a temporary support, have a fastener the tool cannot reach, or have a part that cannot be put
// in — counted from the checks the app already has, as the step list marks them. The model is "Musterregal"
// (tests/unit/step-order-fixture.mjs), once with graded and once with ungraded timber.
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
const { suggestSteps, measureOf, stepWorkKind, workKind, WORK_KINDS } = await import('../../src/renderer/src/utils/assemblySteps.ts')
const { measurePlan } = await import('../../src/renderer/src/utils/planMeasure.ts')
const { buildStates } = await import('../../src/renderer/src/utils/buildStates.ts')
const { reachProblems } = await import('../../src/renderer/src/utils/drillingReach.ts')
const { insertionPaths } = await import('../../src/renderer/src/utils/insertionPaths.ts')
const { stepMarksOf } = await import('../../src/renderer/src/utils/assemblyLevels.ts')
const { musterregal, KINDS } = await import('./step-order-fixture.mjs')

const title = (kind, path, bay) => [kind, path, bay].filter((x) => x !== undefined).join(' ')
const suggested = (p) => { let n = 0; return suggestSteps(p, title, () => `s${++n}`) }
const boardsOf = (p) => new Map(p.assemblies.flatMap((a) => a.boards.map((b) => [b.id, b])))
/** The kind of work of each step of a plan, by its parts */
const kindsOf = (p, steps) => steps.map((s) => stepWorkKind(s.boardIds.map((id) => boardsOf(p).get(id))))

test('a step is of the kind most of its parts have; the substructure is one kind however it is split', () => {
  assert.deepEqual([...WORK_KINDS], KINDS)
  const b = boardsOf(musterregal())
  assert.equal(stepWorkKind([b.get('fuss0h'), b.get('blendeL')]), 'plinth')
  assert.equal(stepWorkKind([b.get('pfosten0h'), b.get('pfosten0v'), b.get('fuss0h')]), 'substructure')
  // as many of one kind as of another: the one that comes first in the order of the roles
  assert.equal(stepWorkKind([b.get('boden0'), b.get('pfosten0h')]), 'substructure')
  // a visible part facing forward is a front
  assert.equal(stepWorkKind([b.get('front'), b.get('tuer')]), 'fronts')
  assert.equal(stepWorkKind([]), undefined)
  assert.deepEqual(['substructure', 'substructureOf', 'substructureBay', 'carcass'].map(workKind), ['substructure', 'substructure', 'substructure', 'carcass'])
})

test('the measure counts the steps as the step list marks them, from the checks of the steps', () => {
  // by hand, against what carries what: the plinth covers before the posts they hang on, the top before the frame,
  // the sides of the first bay before the bottom they stand on, the pads last
  const p = musterregal({ grade: 'C24' })
  const ids = [...boardsOf(p).keys()]
  const take = (test) => ids.filter(test)
  const first = ['blendeL', 'blendeR', 'platte', 'seiteL', 'seiteR']
  const pads = take((id) => id.startsWith('fuss'))
  const steps = [
    { id: 'a', title: 'A', boardIds: first },
    { id: 'empty', title: 'nothing yet', boardIds: [] },
    { id: 'b', title: 'B', boardIds: take((id) => !first.includes(id) && !pads.includes(id)) },
    { id: 'c', title: 'C', boardIds: pads }
  ]
  const plan = { ...p, assemblySteps: steps }
  const states = buildStates(plan), reach = reachProblems(plan), insertion = insertionPaths(plan)
  const m = measurePlan(plan)
  assert.deepEqual(m, measureOf(plan, { states, reach, insertion }), 'measurePlan runs the checks and counts them')
  // the same steps the step list marks (utils/assemblyLevels stepMarksOf)
  const marks = steps.map((_, i) => stepMarksOf(i, states, reach, insertion))
  const marked = (kind, severity) => marks.filter((ms) => ms.some((x) => x.kind === kind && (!severity || x.severity === severity))).length
  assert.equal(m.steps, 4)
  assert.equal(m.withSupport, marked('support'))
  assert.equal(m.outOfReach, marked('reach'))
  assert.equal(m.cannotPutIn, marked('insert', 'critical'))
  assert.equal(m.wayUnknown, marked('insert', 'unknown'))
  assert.ok(m.withSupport >= 2, `parts on nothing need a support: ${JSON.stringify(m)}`)
  assert.ok(m.outOfReach >= 1, `a part put in early lies in the path of the tool: ${JSON.stringify(m)}`)
  // the empty step is passed over: plinth (the covers lead the first step), substructure, plinth
  assert.deepEqual(kindsOf(p, steps), ['plinth', undefined, 'substructure', 'plinth'])
  assert.equal(m.kindChanges, 2)
  // without steps there is nothing to count
  assert.deepEqual(measurePlan(p), { steps: 0, kindChanges: 0, withSupport: 0, outOfReach: 0, cannotPutIn: 0, wayUnknown: 0 })
})

// ── The suggested order of the invented frame, in numbers ───────────────────────
// Seven kinds of work are in the model (plinth, substructure, back panels, carcass, worktop, drawer boxes, fronts): an
// order that never comes back to a kind changes it six times.

test('the suggested order of the frame with ungraded timber: it jumps, and counts the steps of a split group', () => {
  const p = musterregal({ grade: 'unknown' })
  const steps = suggested(p)
  assert.deepEqual(measurePlan({ ...p, assemblySteps: steps }), { steps: 15, kindChanges: 12, withSupport: 0, outOfReach: 3, cannotPutIn: 0, wayUnknown: 0 })
  // the plinth four times, the substructure three times: a cover between two bays of the frame, a pad and a batten
  // after the first carcass
  assert.deepEqual(kindsOf(p, steps), ['plinth', 'substructure', 'plinth', 'substructure', 'substructure', 'plinth', 'back', 'carcass',
    'plinth', 'substructure', 'carcass', 'carcass', 'worktop', 'drawer', 'fronts'])
  // a group that comes in parts counts its steps instead of saying which
  assert.deepEqual(steps.filter((s) => s.title.startsWith('plinth')).map((s) => [s.title, s.boardIds.length]), [['plinth', 11], ['plinth (2)', 1], ['plinth (3)', 1], ['plinth (4)', 1]])
})

test('the suggested order of the same frame with graded timber is another one: it moves with what the statics can rate', () => {
  const graded = musterregal({ grade: 'C24' }), ungraded = musterregal({ grade: 'unknown' })
  // nothing differs but the strength class
  assert.deepEqual({ ...graded, materialGrades: undefined }, { ...ungraded, materialGrades: undefined })
  const steps = suggested(graded)
  assert.deepEqual(measurePlan({ ...graded, assemblySteps: steps }), { steps: 16, kindChanges: 12, withSupport: 0, outOfReach: 3, cannotPutIn: 0, wayUnknown: 0 })
  assert.deepEqual(kindsOf(graded, steps), ['plinth', 'substructure', 'substructure', 'substructure', 'plinth', 'back', 'carcass',
    'plinth', 'substructure', 'plinth', 'substructure', 'carcass', 'carcass', 'worktop', 'drawer', 'fronts'])
  // the first sill goes in with its posts while the timber is not rated, and after the first carcass once it is
  const at = (list, id) => list.findIndex((s) => s.boardIds.includes(id))
  const other = suggested(ungraded)
  assert.equal(at(other, 'schwelle0'), at(other, 'pfosten0h'))
  assert.ok(at(steps, 'schwelle0') > at(steps, 'boden0'))
  assert.notDeepEqual(steps.map((s) => s.boardIds), other.map((s) => s.boardIds))
})
