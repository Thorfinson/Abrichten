// Guards the levels of the assembly workspace (utils/assemblyLevels.ts, decision 0183): the marks of a step with their
// severity (a part that cannot be put in critical, a temporary support a warning), what a step does (it glues: it cannot
// be undone; it closes a frame; two people), the joints and parts a line of fasteners stands for. Invented data: "Regal".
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
const { stepMarksOf, stepTraits, cannotBeUndone, jointsOfLine, partsOfLine, fastenersOfPart, fastenerGroups, FASTENER_LINES_SHOWN } = await import('../../src/renderer/src/utils/assemblyLevels.ts')
const { planAssembly, fastenerLines } = await import('../../src/renderer/src/utils/assemblySteps.ts')
const { stepChecks, buildStates } = await import('../../src/renderer/src/utils/buildStates.ts')
const { insertionPaths } = await import('../../src/renderer/src/utils/insertionPaths.ts')
const { reachProblems } = await import('../../src/renderer/src/utils/drillingReach.ts')

const board = (id, w, h, d, [x, y, z], extra = {}) => ({ id, name: id, width: w, height: h, depth: d, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex-birke', color: '#ccbb99', ...extra })
const carcass = () => [board('sl', 18, 700, 300, [0, 0, 0]), board('sr', 18, 700, 300, [582, 0, 0]), board('boden', 564, 18, 300, [18, 0, 0]), board('deckel', 564, 18, 300, [18, 682, 0])]
const project = (boards, steps, joints = []) => ({
  id: 'p', name: 'Regal', displayUnit: 'mm', language: 'de', createdAt: '', updatedAt: '',
  assemblies: [{ id: 'a', name: 'Regal', visible: true, boards, joints }],
  assemblySteps: steps.map((boardIds, i) => ({ id: `s${i}`, title: `Schritt ${i + 1}`, boardIds }))
})
const screw = (id, a, b, n = 4) => ({ id, type: 'screw', boardA: a, boardB: b, position: { x: 0, y: 0, z: 0 }, fasteners: [{ id: `${id}f`, type: 'wood_screw', diameter: 4, length: 40, quantity: n, headType: 'countersunk' }] })
const glue = (id, a, b) => ({ id, type: 'glued', boardA: a, boardB: b, position: { x: 0, y: 0, z: 0 }, fasteners: [] })

test('a part that cannot be put in any more marks its step critical', () => {
  const p = project([...carcass(), board('rueck', 600, 700, 8, [0, 0, -8]), board('tuer', 600, 700, 19, [0, 0, 300]), board('fb', 564, 18, 280, [18, 340, 10])],
    [['sl', 'sr', 'boden', 'deckel'], ['rueck', 'tuer'], ['fb']])
  const states = buildStates(p), reach = reachProblems(p), insertion = insertionPaths(p)
  // the shelf rests on nothing yet (no joint): a temporary support, a warning; it cannot come in: critical
  assert.deepEqual(stepMarksOf(2, states, reach, insertion), [{ kind: 'support', severity: 'warning' }, { kind: 'insert', severity: 'critical' }])
  assert.deepEqual(stepMarksOf(0, states, reach, insertion).filter((m) => m.kind === 'insert'), [])
})

test('a glued step cannot be undone; screws and a heavy part are said; tips read these traits', () => {
  const p = project(carcass(), [['sl', 'boden'], ['sr', 'deckel']], [glue('g1', 'sl', 'boden'), screw('j1', 'sr', 'deckel')])
  const plan = planAssembly(p)
  const first = stepTraits(stepChecks(p, plan, 0), fastenerLines(plan.steps[0].joints))
  assert.ok(first.includes('glue'))
  assert.ok(cannotBeUndone(first))
  const second = stepTraits(stepChecks(p, plan, 1), fastenerLines(plan.steps[1].joints))
  assert.ok(second.includes('screws'))
  assert.ok(!cannotBeUndone(second))
})

test('a line of fasteners stands for its joints and the parts they join', () => {
  const p = project(carcass(), [['sl', 'sr', 'boden', 'deckel']], [screw('j1', 'sl', 'boden'), screw('j2', 'sr', 'boden'), glue('g1', 'deckel', 'sl')])
  const step = planAssembly(p).steps[0]
  const lines = fastenerLines(step.joints)
  const screws = lines.find((l) => l.kind === 'fastener')
  assert.equal(screws.qty, 8)
  assert.deepEqual(jointsOfLine(step.joints, screws).map((j) => j.id).sort(), ['j1', 'j2'])
  assert.deepEqual(partsOfLine(step, step.joints, screws).sort(), ['boden', 'sl', 'sr'])
  const glued = lines.find((l) => l.kind === 'joint')
  assert.deepEqual(jointsOfLine(step.joints, glued).map((j) => j.id), ['g1'])
  assert.deepEqual(fastenersOfPart(step.joints, { id: 'boden' }), ['wood_screw'])
})

test('many fastener lines are grouped by what they are; a few stand one by one', () => {
  const line = (label, qty, note) => ({ kind: 'joint', jointType: label, qty, ...(note ? { note } : {}) })
  const labelOf = (l) => l.jointType
  // up to six lines: each its own row, also two of one kind
  const few = [line('bed', 2, 'vorn'), line('bed', 3, 'hinten'), line('glued', 1)]
  assert.equal(FASTENER_LINES_SHOWN, 6)
  assert.deepEqual(fastenerGroups(few, labelOf).map((g) => [g.label, g.qty, g.lines.map((x) => x.index)]), [['bed', 2, [0]], ['bed', 3, [1]], ['glued', 1, [2]]])
  // more: the lines of one kind are one group with their pieces summed; each line keeps its place in the step's list
  const many = [line('bed', 7, 'a'), line('bed', 5, 'b'), line('butt', 6), line('bed', 13, 'c'), line('glued', 1, 'd'), line('butt', 1, 'e'), line('miter', 1, 'f')]
  assert.deepEqual(fastenerGroups(many, labelOf).map((g) => [g.label, g.qty, g.lines.map((x) => x.index)]), [
    ['bed', 25, [0, 1, 3]], ['butt', 7, [2, 5]], ['glued', 1, [4]], ['miter', 1, [6]]
  ])
  assert.equal(fastenerGroups(many, labelOf).reduce((n, g) => n + g.qty, 0), many.reduce((n, l) => n + l.qty, 0), 'no piece is lost')
})

test('the overview filters the steps by what they ask for; a count still being worked out is not 0', async () => {
  const { overviewSteps, overviewCounts, stepFacts, OVERVIEW_FILTERS } = await import('../../src/renderer/src/utils/assemblyLevels.ts')
  assert.deepEqual([...OVERVIEW_FILTERS], ['attention', 'support', 'twoPeople', 'holdPoint', 'all'], 'what needs attention first, every step last')
  const facts = [
    { twoPeople: false, holdPoint: false, parts: 3, fasteners: 0 },
    { twoPeople: true, holdPoint: false, parts: 1, fasteners: 4 },
    { twoPeople: false, holdPoint: true, parts: 2, fasteners: 0 },
    { twoPeople: true, holdPoint: true, parts: 1, fasteners: 2 }
  ]
  const marks = [[], [{ kind: 'support', severity: 'warning' }], [{ kind: 'insert', severity: 'critical' }, { kind: 'support', severity: 'warning' }], [{ kind: 'reach', severity: 'critical' }]]
  assert.deepEqual(overviewSteps('attention', facts, marks), [2, 3], 'a part that cannot be put in, a fastener out of reach')
  assert.deepEqual(overviewSteps('support', facts, marks), [1, 2])
  assert.deepEqual(overviewSteps('twoPeople', facts, marks), [1, 3])
  assert.deepEqual(overviewSteps('holdPoint', facts, marks), [2, 3])
  assert.deepEqual(overviewSteps('all', facts, marks), [0, 1, 2, 3])
  assert.deepEqual(overviewCounts(facts, marks), { attention: 2, support: 2, twoPeople: 2, holdPoint: 2, all: 4 })
  // a way that may be blocked (not known) asks for attention too: never read as "goes in"
  assert.deepEqual(overviewSteps('attention', facts, [[{ kind: 'insert', severity: 'unknown' }], [], [], []]), [0])
  // while the checks of the steps are worked out, what reads them is not known: null, never "no step"
  assert.equal(overviewSteps('attention', facts, null), null)
  assert.equal(overviewSteps('support', facts, null), null)
  assert.deepEqual(overviewCounts(facts, null), { attention: null, support: null, twoPeople: 2, holdPoint: 2, all: 4 })
  // the facts of a step from its check list: two people, a hold point, how much goes in
  const p = project([...carcass(), board('rueck', 600, 700, 8, [0, 0, -8])], [['sl', 'sr', 'boden', 'deckel'], ['rueck']], [screw('j1', 'boden', 'sl'), glue('j2', 'rueck', 'boden')])
  const plan = planAssembly(p)
  assert.deepEqual(stepFacts(stepChecks(p, plan, 0), fastenerLines(plan.steps[0].joints), plan.steps[0].boards.length), { twoPeople: false, holdPoint: false, parts: 4, fasteners: 4 })
  assert.deepEqual(stepFacts(stepChecks(p, plan, 1), fastenerLines(plan.steps[1].joints), 1), { twoPeople: false, holdPoint: true, parts: 1, fasteners: 0 })
})
