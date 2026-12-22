// Guards "carriers before what rests on them" (utils/restingOn, utils/assemblySteps supportGraph, standingNeeds,
// measureOf, betterVariant; decision 0339): a part is never suggested after a part that rests on it, the parts built as
// one piece go in one step, a plan is measured by the parts it installs after what rests on them, and a step whose part
// rests on a part that is not there does not read "stands on its own". Before, the second batten of a doubled beam and
// the batten beside a cross beam were suggested after the board lying on them — the statics has them hang on the
// board, which stands on its rails without them — and the build state of the board's step read "stands on its own".
// Invented models: the trestle "Musterbock" (tests/e2e/order-carriers-fixture.ts), the frame "Musterregal"
// (tests/e2e/step-order-fixture.ts), the row of cabinets "Musterzeile" (tests/e2e/large-fixture.ts).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { app, translator } from '../../scripts/lib/app.mjs'

globalThis.performance ??= { now: () => Date.now() }
const { suggestSteps, suggestVariants, supportGraph, betterVariant, plainRoleOrder, standingNeeds, needsSupport, builtStatics, finishedStatics, planAssembly } = await app('renderer/src/utils/assemblySteps.ts')
const { restingOn, builtAsOne, partsAfterTheirLoad, restingOnMissing } = await app('renderer/src/utils/restingOn.ts')
const { buildStates, proppedIds, stepChecks } = await app('renderer/src/utils/buildStates.ts')
const { buildStateLines } = await app('renderer/src/utils/assemblyInstructions.ts')
const { measurePlan } = await app('renderer/src/utils/planMeasure.ts')
const { suggestionLine } = await app('renderer/src/utils/assemblyOrderState.ts')
const { validateProject } = await app('renderer/src/utils/validateProject.ts')
const { findingsOfProject, DEFAULT_FINDINGS_SETTINGS } = await app('renderer/src/utils/findingsDocument.ts')
const { musterbock, boardFirstSteps, SECOND_BATTENS, PIECES } = await import('../e2e/order-carriers-fixture.ts')
const { musterregal } = await import('../e2e/step-order-fixture.ts')
const { largeKitchen } = await import('../e2e/large-fixture.ts')
const de = await translator('de'), en = await translator('en')

const title = (kind, path, bay) => [kind, path, bay].filter((x) => x !== undefined).join(' ')
const suggested = (p, options) => { let n = 0; return suggestSteps(p, title, () => `s${++n}`, options) }
const asSteps = (order) => order.map((d, i) => ({ id: `s${i + 1}`, title: '', boardIds: d.boardIds }))
const at = (steps, id) => steps.findIndex((s) => s.boardIds.includes(id))
const pairs = (m) => [...m].map(([id, on]) => [id, [...on].sort()]).sort((p, q) => (p[0] < q[0] ? -1 : 1))
const GRADES = ['unknown', 'C24', 'C16', undefined]

// ── What rests on what, as geometry and joints say it ───────────────────────────

const board = (id, [width, height, depth], [x, y, z], extra = {}) => ({ id, name: id, width, height, depth, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'fichte', color: '#fff', ...extra })
const screws = (quantity = 2) => [{ id: 'f', type: 'wood_screw', diameter: 5, length: 60, quantity, headType: 'countersunk', material: 'steel' }]
const joint = (a, b, extra = {}) => ({ id: `${a}~${b}`, type: 'screw', boardA: a, boardB: b, position: { x: 0, y: 0, z: 0 }, fasteners: screws(), ...extra })
const model = (boards, joints = [], extra = {}) => ({ id: 'm', name: 'Muster', displayUnit: 'mm', language: 'de', createdAt: '', updatedAt: '', assemblies: [{ id: 'a', name: 'Muster', visible: true, boards, joints }], ...extra })
/** Two blocks on the floor, 600 apart: what the parts of these models lie on */
const blocks = [board('bockL', [40, 100, 400], [0, 0, 0]), board('bockR', [40, 100, 400], [560, 0, 0])]

test('a part rests on what it lies on from above with contact, or is fastened down onto', () => {
  // a board on two blocks; 3 mm above it two strips, one loose and one screwed down onto it; and a board far above
  const p = model([...blocks, board('brett', [600, 18, 400], [0, 100, 0]), board('lose', [600, 18, 190], [0, 121, 0]), board('fest', [600, 18, 190], [0, 121, 210]), board('fern', [600, 18, 400], [0, 300, 0])],
    [joint('fest', 'brett')])
  // 3 mm of air carry nothing, unless a joint reaches across
  assert.deepEqual(pairs(restingOn(p)), [['brett', ['bockL', 'bockR']], ['fest', ['brett']]])
  // a joint that does not hold reaches across nothing: a butt joint without fasteners
  assert.equal(restingOn(model([...blocks, board('brett', [600, 18, 400], [0, 100, 0]), board('fest', [600, 18, 190], [0, 121, 210])], [joint('fest', 'brett', { type: 'butt', fasteners: [] })])).has('fest'), false)
  // a part sunk 3 mm into the one below still rests on it (the statics' limit); one 8 mm deep is let into it, not laid on it
  const sunk = model([...blocks, board('brett', [600, 18, 190], [0, 97, 0]), board('tief', [600, 18, 190], [0, 92, 210])])
  assert.deepEqual(pairs(restingOn(sunk)), [['brett', ['bockL', 'bockR']]])
  // beside each other in plan: nothing rests
  assert.deepEqual(pairs(restingOn(model([blocks[0], board('daneben', [40, 18, 400], [40, 100, 0])]))), [])
  // a part turned at an angle is not judged, neither as what rests nor as what is rested on
  const turned = model([...blocks, { ...board('schraeg', [600, 18, 400], [0, 100, 0]), rotation: { x: 0, y: 30, z: 0 } }])
  assert.deepEqual(pairs(restingOn(turned)), [])
})

test('nothing rests on a part that carries nothing: a plinth strip under a floor can go in last', () => {
  const strip = (extra) => model([...blocks, board('blende', [520, 100, 12], [40, 0, 388], extra), board('brett', [600, 18, 400], [0, 100, 0])])
  assert.deepEqual(pairs(restingOn(strip({}))), [['brett', ['blende', 'bockL', 'bockR']]])
  assert.deepEqual(pairs(restingOn(strip({ carriesNothing: true }))), [['brett', ['bockL', 'bockR']]])
})

test('a part below that nothing else holds hangs on the part above: that one does not rest on it', () => {
  // a beam on two blocks, and under it a batten glued to it, between the blocks, held by nothing else
  const beam = board('balken', [600, 60, 40], [0, 100, 0]), under = board('darunter', [400, 40, 40], [100, 60, 0])
  const glued = joint('darunter', 'balken', { type: 'glued', fasteners: [] })
  const hanging = model([...blocks, beam, under], [glued])
  assert.deepEqual(pairs(restingOn(hanging)), [['balken', ['bockL', 'bockR']]], 'the batten cannot be there first')
  assert.deepEqual(partsAfterTheirLoad(hanging, [{ id: 'a', title: '', boardIds: ['bockL', 'bockR', 'balken'] }, { id: 'b', title: '', boardIds: ['darunter'] }]), [])
  // the support graph keeps what the statics says: the batten hangs on the beam — and the two, glued along the batten's
  // length, are one piece, so each waits for the other
  assert.deepEqual([...supportGraph(hanging).carriers.get('darunter')], ['balken'])
  assert.deepEqual(builtAsOne(hanging), [['balken', 'darunter']])
  // the same batten is there first once something else holds it: joined to a block, standing on the floor, hung on a
  // wall, lying on a part itself
  const held = (boards, joints, extra) => pairs(restingOn(model(boards, joints, extra))).find(([id]) => id === 'balken')[1]
  assert.deepEqual(held([...blocks, beam, under], [glued, joint('darunter', 'bockL')]), ['bockL', 'bockR', 'darunter'])
  assert.deepEqual(held([...blocks, beam, board('darunter', [400, 100, 40], [100, 0, 0])], [glued]), ['bockL', 'bockR', 'darunter'])
  assert.deepEqual(held([...blocks, beam, { ...under, wallFixings: [{ kind: 'anchor' }] }], [glued]), ['bockL', 'bockR', 'darunter'])
  assert.deepEqual(held([...blocks, beam, { ...under, wallFixings: [{ kind: 'antiTip' }] }], [glued]), ['bockL', 'bockR'], 'an anti-tip fixing carries nothing')
  assert.deepEqual(held([...blocks, beam, under, board('stuetze', [40, 60, 40], [280, 0, 0])], [glued]), ['bockL', 'bockR', 'darunter'])
})

test('parts glued along their length, face to face, are built as one piece; screws alone leave two parts', () => {
  const a = board('a', [40, 40, 600], [0, 0, 0])
  const one = (b, j) => builtAsOne(model([a, b], [j]))
  const beside = board('b', [40, 40, 600], [40, 0, 0])
  assert.deepEqual(one(beside, joint('a', 'b', { type: 'glued', fasteners: [] })), [['a', 'b']], 'glued side by side')
  assert.deepEqual(one(beside, joint('a', 'b', { type: 'glued', fasteners: screws(4) })), [['a', 'b']], 'glued and screwed')
  assert.deepEqual(one(beside, joint('a', 'b', { fasteners: screws(4) })), [], 'screwed only, however closely: two parts, one may wait for a fastener of the other')
  assert.deepEqual(one(board('b', [40, 40, 600], [0, 40, 0]), joint('a', 'b', { type: 'glued', fasteners: [] })), [['a', 'b']], 'one glued on the other')
  assert.deepEqual(one(board('b', [40, 40, 600], [0, 40, 0]), joint('a', 'b', { fasteners: screws(4) })), [], 'screwed one on the other')
  assert.deepEqual(one(board('b', [40, 40, 600], [0, 0, 600]), joint('a', 'b', { type: 'glued', fasteners: [] })), [], 'end to end')
  assert.deepEqual(one(board('b', [600, 40, 40], [40, 0, 0]), joint('a', 'b', { type: 'glued', fasteners: [] })), [], 'across each other')
  assert.deepEqual(one(board('b', [40, 40, 300], [40, 0, 0]), joint('a', 'b', { type: 'glued', fasteners: [] })), [['a', 'b']], 'a shorter one over all of its length')
  assert.deepEqual(one(board('b', [40, 40, 600], [40, 0, 300]), joint('a', 'b', { type: 'glued', fasteners: [] })), [], 'over half its length only')
  assert.deepEqual(one(board('b', [18, 400, 600], [40, 0, 0]), joint('a', 'b', { type: 'glued', fasteners: [] })), [], 'a batten glued to a panel is not level with it')
  // like parts only: of one material and one role, and no appliance
  const glue = joint('a', 'b', { type: 'glued', fasteners: [] })
  assert.deepEqual(one({ ...beside, materialId: 'multiplex-birke' }, glue), [], 'another material')
  assert.deepEqual(builtAsOne(model([{ ...a, role: 'substructure' }, { ...beside, role: 'worktop' }], [glue])), [], 'another role')
  assert.deepEqual(builtAsOne(model([{ ...a, role: 'substructure' }, { ...beside, role: 'substructure' }], [glue])), [['a', 'b']])
  assert.deepEqual(builtAsOne(model([{ ...a, role: 'appliance' }, { ...beside, role: 'appliance' }], [glue])), [], 'two devices')
  // without a joint that holds nothing is one piece; three in a row are one
  assert.deepEqual(builtAsOne(model([a, beside])), [])
  assert.deepEqual(builtAsOne(model([a, beside, board('c', [40, 40, 600], [80, 0, 0])], [joint('b', 'c', { type: 'glued', fasteners: screws(2) }), joint('a', 'b', { type: 'glued', fasteners: [] })])), [['a', 'b', 'c']])
})

// ── The trestle: battens under a board that lies on other parts too ─────────────

test('the battens under the board are there before it, and the parts of a piece wait for each other', () => {
  const p = musterbock({ grade: 'unknown' })
  assert.deepEqual([...restingOn(p).get('platte')].sort(), ['klotz', 'querA', 'querB', 'riegelH', 'riegelV', 'traegerA', 'traegerB'])
  assert.deepEqual(builtAsOne(p), PIECES)
  const { carriers } = supportGraph(p)
  // the board needs everything it lies on; no batten waits for the board (the statics has the second battens hang on it)
  assert.deepEqual([...carriers.get('platte')].sort(), ['klotz', 'querA', 'querB', 'riegelH', 'riegelV', 'traegerA', 'traegerB'])
  for (const [id, on] of carriers) assert.ok(!on.has('platte'), `${id} does not wait for the board`)
  assert.deepEqual([...carriers.get('traegerB')], ['traegerA'])
  assert.deepEqual([...carriers.get('traegerA')].sort(), ['riegelH', 'traegerB'])
  // the batten beside the cross beam is only screwed to it: it hangs on it, and the cross beam does not wait for it
  assert.deepEqual([...carriers.get('querB')], ['querA'])
  assert.ok(!carriers.get('querA').has('querB'))
  // the same whatever the statics can rate
  for (const grade of GRADES) assert.deepEqual(pairs(supportGraph(musterbock({ grade })).carriers), pairs(carriers), `strength class ${grade}`)
})

test('the suggested order of the trestle: the frame with the glued beam in one step, the screwed batten once its screws are in, then the board', () => {
  for (const grade of GRADES) {
    const p = musterbock({ grade })
    const steps = suggested(p)
    assert.deepEqual(steps.map((s) => [s.title, s.boardIds]), [
      // the two battens of the doubled beam, glued, in one step
      ['substructure', ['pfostenHL', 'pfostenHR', 'pfostenVL', 'pfostenVR', 'riegelH', 'riegelV', 'traegerA', 'traegerB', 'klotz', 'querA']],
      // the batten beside the cross beam lies in the path of the two screws into the block: it waits for them, within
      // its kind of work
      ['substructure (2)', ['querB']],
      ['worktop', ['platte']]
    ], `strength class ${grade}`)
    // before: the second battens after the board, one of them shut out by it, two changes of kind
    assert.deepEqual(measurePlan({ ...p, assemblySteps: steps }), {
      steps: 3, kindChanges: 1, withSupport: 0, outOfReach: 0, cannotPutIn: 0, wayUnknown: 0, partsShutOut: 0, partsAfterTheirLoad: 0,
      fastenersOutOfReach: 0, fastenersLeftToStep: 0
    }, `strength class ${grade}`)
    assert.ok(buildStates({ ...p, assemblySteps: steps }).every((s) => !s.temporarySupport && s.restsOnMissing.length === 0))
  }
})

// ── No part after what rests on it: the guard on every invented model ───────────

/** A plan keeps the rule: every part is in a step before, or in the step of, each part that rests on it */
function assertCarriersFirst(p, steps, name) {
  assert.deepEqual(partsAfterTheirLoad(p, steps), [], name)
  for (const [upper, lowers] of restingOn(p)) for (const lower of lowers) assert.ok(at(steps, lower) <= at(steps, upper), `${name}: ${lower} before ${upper}, which rests on it`)
}

test('guard: no suggested order installs a part after a part that rests on it, graded or not; a piece built as one is in one step', () => {
  const models = [
    ...GRADES.map((grade) => [`Musterbock ${grade}`, musterbock({ grade })]),
    ...GRADES.map((grade) => [`Musterregal ${grade}`, musterregal({ grade })]),
    ['Musterzeile', validateProject(largeKitchen({ cabinets: 4, wall: 2 }))]
  ]
  for (const [name, p] of models) {
    assert.ok(restingOn(p).size > 0, `${name}: something rests on something`)
    for (const v of suggestVariants(p)) {
      const steps = asSteps(v.order)
      assertCarriersFirst(p, steps, `${name}, ${v.wishes}`)
      assert.equal(v.afterLoad, 0, `${name}, ${v.wishes}`)
      for (const piece of builtAsOne(p)) assert.equal(new Set(piece.map((id) => at(steps, id))).size, 1, `${name}, ${v.wishes}: ${piece.join(' + ')} in one step`)
    }
    assertCarriersFirst(p, suggested(p), name)
  }
  // the rule is not empty on the frame: its pads carry the sills that lie on them, also the pad a wish sends behind the carcass
  const frame = musterregal({ grade: 'unknown' }), steps = suggested(frame)
  assert.deepEqual([...restingOn(frame).get('schwelle0')].sort(), ['fuss0h', 'fuss0m', 'fuss0v'])
  assert.ok(at(steps, 'fuss0m') < at(steps, 'schwelle0'))
  // the plain order of the roles, which knows nothing of what carries what, breaks it: the guard can fail
  assert.ok(partsAfterTheirLoad(frame, asSteps(plainRoleOrder(frame))).length > 0)
})

// ── A plan is measured by it, and a step says it ────────────────────────────────

test('a plan by hand with the board before its battens: counted, and the step of the board does not read "stands on its own"', () => {
  const p = { ...musterbock({ grade: 'unknown' }), assemblySteps: boardFirstSteps() }
  assert.deepEqual(partsAfterTheirLoad(p, p.assemblySteps), SECOND_BATTENS)
  const m = measurePlan(p)
  assert.equal(m.partsAfterTheirLoad, 2)
  assert.equal(m.withSupport, 1, 'the step of the board')
  const states = buildStates(p)
  // the statics alone finds the board carried: it lies on its rails and on the two first battens
  assert.deepEqual(states.map((s) => [s.needSupport.length, s.pathBroken.length, s.tips.length]), [[0, 0, 0], [0, 0, 0], [0, 0, 0]])
  // but it is laid on two battens that are not there, until the third step brings them
  assert.deepEqual(states.map((s) => s.restsOnMissing), [[], [{ id: 'platte', on: ['querB', 'traegerB'], until: 2 }], []])
  assert.deepEqual(states.map((s) => s.temporarySupport), [false, true, false])
  // a prop is not what is missing: the check list asks for none
  assert.deepEqual(proppedIds(states[1]), [])
  assert.equal(stepChecks(p, planAssembly(p), 1, states[1]).items.some((x) => x.kind === 'support'), false)
  for (const [t, lead, words] of [[de, 'Liegt auf etwas, das noch fehlt', 'noch nicht eingebaut (bis Schritt 3)'], [en, 'Rests on what is not there yet', 'not installed yet (until step 3)']]) {
    const lines = buildStateLines(states[1], t).filter((l) => l.kind === 'restsOnMissing')
    assert.equal(lines.length, 1)
    assert.equal(lines[0].lead, lead)
    assert.equal(lines[0].state, 'warning')
    assert.ok(lines[0].body.some((x) => typeof x === 'string' && x.includes(words)))
    // the parts it names: the board, and the two battens that are missing
    assert.deepEqual(lines[0].body.flatMap((x) => (typeof x === 'string' ? [] : [x.parts])), [['platte'], ['querB', 'traegerB']])
    assert.equal(buildStateLines(states[0], t).filter((l) => l.kind === 'restsOnMissing').length, 0)
  }
  // the findings list says what the step list marks: one build-state finding at the step of the board
  const found = findingsOfProject(p, de, 'de', DEFAULT_FINDINGS_SETTINGS, null)
  const laid = (Array.isArray(found) ? found : found.findings).filter((f) => f.kind === 'buildState' && f.severity === 'warning')
  assert.deepEqual(laid.map((f) => [f.key, f.step, f.partIds]), [['build:hand2:restsOn:platte', 1, ['platte', 'querB', 'traegerB']]])
  assert.equal(laid[0].text, 'Liegt auf etwas, das noch fehlt: Musterplatte – liegt auf Beilatte, Träger 2, noch nicht eingebaut (bis Schritt 3)')
  // standingNeeds says it only where it is given the parts put in last (a caller without them reads the statics alone)
  const installed = p.assemblySteps.slice(0, 2).flatMap((s) => s.boardIds)
  const now = builtStatics(p, new Set(installed)), finished = finishedStatics(p)
  assert.equal(needsSupport(standingNeeds(now, finished, installed)), false)
  assert.equal(needsSupport(standingNeeds(now, finished, installed, { project: p, placed: ['platte'] })), true)
  assert.equal(needsSupport(standingNeeds(now, finished, installed, { project: p, placed: ['riegelH'] })), false)
  assert.deepEqual(restingOnMissing(p, new Set(installed)), [{ id: 'platte', on: ['querB', 'traegerB'] }])
  // it is said at the step that lays the part, not again at every step until the missing part comes
  const long = { ...p, assemblySteps: [p.assemblySteps[0], p.assemblySteps[1], { id: 'x', title: '', boardIds: ['traegerB'] }, { id: 'y', title: '', boardIds: ['querB'] }] }
  assert.deepEqual(buildStates(long).map((s) => s.restsOnMissing), [[], [{ id: 'platte', on: ['querB', 'traegerB'], until: 3 }], [], []])
  assert.equal(measurePlan(long).withSupport, 1)
  assert.equal(measurePlan(long).partsAfterTheirLoad, 2)
})

test('a part after what rests on it ranks with a part that cannot be put in: the worst, before fasteners out of reach', () => {
  const v = (shutOut, afterLoad, reach, withSupport, kindChanges) => ({ shutOut, afterLoad, reach, withSupport, kindChanges })
  assert.ok(betterVariant(v(0, 0, 90, 9, 9), v(0, 1, 0, 0, 0)), 'one such part outweighs every fastener, support and change of kind')
  assert.ok(!betterVariant(v(0, 1, 0, 0, 0), v(0, 0, 90, 9, 9)))
  // counted together with the parts shut out: one of each kind is as bad as the other, and what follows decides
  assert.ok(betterVariant(v(1, 0, 3, 0, 0), v(0, 1, 4, 0, 0)))
  assert.ok(betterVariant(v(0, 1, 3, 0, 0), v(1, 0, 4, 0, 0)))
  assert.ok(betterVariant(v(1, 0, 9, 9, 9), v(1, 1, 0, 0, 0)))
  assert.ok(!betterVariant(v(1, 1, 5, 0, 0), v(1, 1, 5, 0, 0)), 'equal is not better')
  // numbers from before the count was there read as none
  assert.ok(betterVariant({ shutOut: 0, reach: 1, kindChanges: 2 }, { shutOut: 0, afterLoad: 1, reach: 0, kindChanges: 0 }))
})

test('a suggestion from a kept step that has the board already counts the battens it must put under it, and the result line says so', () => {
  const p = { ...musterbock({ grade: 'unknown' }), assemblySteps: boardFirstSteps() }
  // the first two steps stay: the frame and the board. What is left can only come after the board
  const variants = suggestVariants(p, { keep: 2 })
  for (const v of variants) {
    assert.equal(v.afterLoad, 2, v.wishes)
    assert.deepEqual(v.order.map((d) => d.boardIds), [['traegerB', 'querB']], v.wishes)
  }
  // nothing kept: none
  assert.ok(suggestVariants(p).every((v) => v.afterLoad === 0))
  const line = (t, now, before) => suggestionLine(t, now, before)
  // said for both sides as soon as one has any, like the parts that cannot be put in; not said where neither has
  assert.equal(line(de, { steps: 2, withSupport: 0, partsShutOut: 0, partsAfterTheirLoad: 0 }, { steps: 3, withSupport: 1, partsShutOut: 0, partsAfterTheirLoad: 2 }),
    'Vorschlag: 2 Schritte · 0 mit Stütze · 0 Teile nach dem, was auf ihnen liegt · vorher 3 Schritte · 1 mit Stütze · 2 Teile nach dem, was auf ihnen liegt')
  assert.equal(line(en, { steps: 3, withSupport: 1, partsShutOut: 0, partsAfterTheirLoad: 1 }),
    'Suggestion: 3 steps · 1 with a support · 1 part after what rests on it')
  assert.equal(line(de, { steps: 3, withSupport: 1, partsShutOut: 1, partsAfterTheirLoad: 1 }),
    'Vorschlag: 3 Schritte · 1 mit Stütze · 1 Teil ohne geraden Weg hinein · 1 Teil nach dem, was auf ihm liegt')
  assert.equal(line(de, { steps: 2, withSupport: 0, partsShutOut: 0, partsAfterTheirLoad: 0 }, { steps: 3, withSupport: 0, partsShutOut: 0, partsAfterTheirLoad: 0 }),
    'Vorschlag: 2 Schritte · 0 mit Stütze · vorher 3 Schritte · 0 mit Stütze')
})

test('a sheet laid into rabbets is no bearing for what only touches its edge: a carcass does not wait for its back panel', () => {
  // a carcass "Musterschrank": two sides, a bottom and a top between them, and a thin back panel standing on the
  // bottom and reaching up to the top's underside
  const sides = [board('seiteL', [18, 720, 300], [0, 0, 0]), board('seiteR', [18, 720, 300], [582, 0, 0])]
  const bottom = board('boden', [564, 18, 300], [18, 0, 0]), top = board('deckel', [564, 18, 300], [18, 702, 0])
  const back = board('rueckwand', [564, 684, 8], [18, 18, 0])
  const box = [joint('boden', 'seiteL'), joint('boden', 'seiteR'), joint('deckel', 'seiteL'), joint('deckel', 'seiteR')]
  const rabbet = (a, b, extra = {}) => joint(a, b, { type: 'rabbet', fasteners: [], ...extra })
  const rabbeted = model([...sides, bottom, top, back], [...box, rabbet('rueckwand', 'seiteL'), rabbet('rueckwand', 'seiteR')])
  // the back stands on the bottom; the top touches the back's edge and does not rest on it
  assert.deepEqual(pairs(restingOn(rabbeted)), [['rueckwand', ['boden']]])
  // so the back may come last: no part is installed after what rests on it
  assert.deepEqual(partsAfterTheirLoad(rabbeted, [{ id: 'a', title: '', boardIds: ['seiteL', 'seiteR', 'boden', 'deckel'] }, { id: 'b', title: '', boardIds: ['rueckwand'] }]), [])
  // which part a joint names first does not matter: the sheet is the thinner one
  assert.deepEqual(pairs(restingOn(model([...sides, bottom, top, back], [...box, rabbet('seiteL', 'rueckwand'), rabbet('seiteR', 'rueckwand')]))), [['rueckwand', ['boden']]])
  // in a groove (a dado joint) the back must be in before the top closes the groove: the top rests on it
  const dado = (a, b) => joint(a, b, { type: 'dado', fasteners: [] })
  assert.deepEqual(pairs(restingOn(model([...sides, bottom, top, back], [...box, dado('rueckwand', 'seiteL'), dado('rueckwand', 'seiteR')]))), [['deckel', ['rueckwand']], ['rueckwand', ['boden']]])
  // fastened down onto the back, the top rests on it, rabbets or not
  assert.deepEqual(pairs(restingOn(model([...sides, bottom, top, back], [...box, rabbet('rueckwand', 'seiteL'), rabbet('rueckwand', 'seiteR'), joint('deckel', 'rueckwand')]))),
    [['deckel', ['rueckwand']], ['rueckwand', ['boden']]])
  // a sheet lying in rabbets (a thin bottom let into the sides, screwed) is a bearing: a divider standing on it rests on it
  const lying = board('einlage', [564, 8, 300], [18, 100, 0]), divider = board('steg', [18, 200, 300], [291, 108, 0])
  assert.deepEqual(pairs(restingOn(model([...sides, lying, divider], [rabbet('einlage', 'seiteL', { fasteners: screws() }), rabbet('einlage', 'seiteR', { fasteners: screws() })]))), [['steg', ['einlage']]])
  // and the suggestion keeps the carcass in one step, the back panel after it
  const roles = { seiteL: 'carcass', seiteR: 'carcass', boden: 'carcass', deckel: 'carcass', rueckwand: 'back' }
  const withRoles = model([...sides, bottom, top, back].map((b) => ({ ...b, role: roles[b.id] })), [...box, rabbet('rueckwand', 'seiteL'), rabbet('rueckwand', 'seiteR')])
  const order = suggested(withRoles)
  assert.deepEqual(order.map((s) => [...s.boardIds].sort()), [['boden', 'deckel', 'seiteL', 'seiteR'], ['rueckwand']])
})
