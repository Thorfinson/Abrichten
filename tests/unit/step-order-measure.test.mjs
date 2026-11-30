// Guards the measure of a plan (utils/assemblySteps measureOf, utils/planMeasure measurePlan): how many steps, how many
// times the kind of work changes along them, and how many steps need a temporary support, have a fastener the tool
// cannot reach, or have a part that cannot be put in — counted from the checks the app already has, as the step list
// marks them. The model is "Musterregal" (tests/e2e/step-order-fixture.ts). What the suggested order of that model
// measures is held in tests/unit/step-order.test.mjs.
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
const { measureOf, stepWorkKind, workKind, WORK_KINDS } = await import('../../src/renderer/src/utils/assemblySteps.ts')
const { measurePlan } = await import('../../src/renderer/src/utils/planMeasure.ts')
const { buildStates } = await import('../../src/renderer/src/utils/buildStates.ts')
const { reachProblems } = await import('../../src/renderer/src/utils/drillingReach.ts')
const { insertionPaths } = await import('../../src/renderer/src/utils/insertionPaths.ts')
const { stepMarksOf } = await import('../../src/renderer/src/utils/assemblyLevels.ts')
const { musterregal, KINDS } = await import('../e2e/step-order-fixture.ts')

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
  // the same checks counted by part and by fastener, so that a finer or coarser cut of the steps does not change them
  assert.equal(m.partsShutOut, insertion.filter((x) => x.state === 'blocked').length)
  assert.equal(m.fastenersOutOfReach, reach.filter((r) => !r.sameStep).reduce((n, r) => n + r.count, 0))
  assert.equal(m.fastenersLeftToStep, reach.filter((r) => r.sameStep).reduce((n, r) => n + r.count, 0))
  assert.ok(m.fastenersOutOfReach >= m.outOfReach && m.fastenersLeftToStep > 0, `a part of the same step in the path is left to the order within the step: ${JSON.stringify(m)}`)
  // the parts installed after a part that rests on them (decision 0339): every pad comes after what stands on it, and
  // the frame after the top
  assert.ok(m.partsAfterTheirLoad >= pads.length + 1, JSON.stringify(m))
  // the empty step is passed over: plinth (the covers lead the first step), substructure, plinth
  assert.deepEqual(kindsOf(p, steps), ['plinth', undefined, 'substructure', 'plinth'])
  assert.equal(m.kindChanges, 2)
  // without steps there is nothing to count
  assert.deepEqual(measurePlan(p), { steps: 0, kindChanges: 0, withSupport: 0, outOfReach: 0, cannotPutIn: 0, wayUnknown: 0, partsShutOut: 0, partsAfterTheirLoad: 0, fastenersOutOfReach: 0, fastenersLeftToStep: 0 })
})
