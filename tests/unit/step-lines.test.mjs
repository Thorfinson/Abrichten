// Guards the lines of a step as structure (utils/assemblyInstructions StepLine, decision 0322): a line carries its
// state, a short lead, the ids of the parts it is about and the rest of its sentence — never a part's name; one
// function (lineText) writes the sentence for the print, the list of findings and the tests; lines that say the same
// about several parts are one line; every line of the check list stays in exactly one phase; counts are counted as
// each language counts them.
// Invented data: a shelf unit "Musterregal" on feet, with a stone top.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { app, translator, WORDS } from '../../scripts/lib/app.mjs'

globalThis.performance ??= { now: () => Date.now() }
const { planAssembly } = await app('renderer/src/utils/assemblySteps.ts')
const { stepChecks, buildStates } = await app('renderer/src/utils/buildStates.ts')
const { insertionPaths } = await app('renderer/src/utils/insertionPaths.ts')
const {
  buildStateLines, checkLines, compensationLines, goesInBefore, goesInBeforeLine, holdPoint, insertionLines, insertionOrderLines, insertionProblemLines,
  insertionWayLines, lineParts, lineSummaries, lineText, lineWarns, needSupportLine, notCheckedLine, partsMark, phaseLines, reachLines, segments, sortedParts, stepForm,
  stepLine, wallFixingLines, STEP_PHASES
} = await app('renderer/src/utils/assemblyInstructions.ts')
const { collectFindings } = await app('renderer/src/utils/findings.ts')
const de = await translator('de')
const en = await translator('en')

const board = (id, name, w, h, d, [x, y, z], extra = {}) => ({
  id, name, width: w, height: h, depth: d, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 },
  materialId: 'multiplex-birke', color: '#ccbb99', ...extra
})
const SCREWS = [{ id: 's', type: 'wood_screw', diameter: 4, length: 50, quantity: 2, headType: 'countersunk', material: 'steel' }]
const joint = (a, b, type = 'screw', fasteners = SCREWS) => ({ id: `${a}~${b}`, type, boardA: a, boardB: b, position: { x: 0, y: 0, z: 0 }, fasteners })
const FOOT = { kind: 'foot', axis: 'y', minusMm: 5, plusMm: 15 }
const BOARDS = [
  board('f1', 'Musterfuß vorn links', 40, 30, 40, [0, -30, 0], { compensation: FOOT }),
  board('f2', 'Musterfuß vorn rechts', 40, 30, 40, [560, -30, 0], { compensation: FOOT }),
  board('f3', 'Musterfuß hinten', 40, 30, 40, [280, -30, 260], { compensation: { ...FOOT, plusMm: 20 } }),
  board('links', 'Musterseite links', 18, 720, 300, [0, 0, 0]),
  board('rechts', 'Musterseite rechts', 18, 720, 300, [582, 0, 0]),
  board('boden', 'Musterboden', 564, 18, 300, [18, 0, 0]),
  board('platte', 'Musterplatte aus Stein', 600, 30, 300, [0, 720, 0], { materialId: 'granit', weightKg: 40 }),
  board('blende', 'Musterblende (nach Aufmaß)', 600, 80, 18, [0, 750, 0], { origin: 'survey' })
]
const JOINTS = [
  joint('boden', 'links'), joint('boden', 'rechts'), joint('platte', 'links', 'bed', []), joint('platte', 'rechts', 'bed', []),
  joint('blende', 'platte', 'glued', [])
]
const STEPS = [['f1', 'f2', 'f3'], ['links', 'rechts', 'boden'], ['platte'], ['blende']]
const project = (boards = BOARDS, joints = JOINTS, steps = STEPS) => ({
  id: 'p', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '', updatedAt: '',
  assemblies: [{ id: 'a', name: 'Musterregal', shortName: 'Regal', visible: true, boards: boards.map((b, i) => ({ ...b, partNo: i + 1 })), joints }],
  assemblySteps: steps.map((ids, i) => ({ id: `s${i}`, title: `Schritt ${i + 1}`, boardIds: ids }))
})
const title = (p) => (id) => { const b = p.assemblies[0].boards.find((x) => x.id === id); return b ? `Regal ${b.partNo} ${b.name}` : id }
const partsOf = (l) => l.body.filter((s) => typeof s !== 'string').map((s) => s.parts)
const words = (l) => [l.lead ?? '', ...l.body.filter((s) => typeof s === 'string')].join(' ')

test('a line holds ids, never a part\'s name; its sentence is derived from it by one function', () => {
  const p = project()
  const plan = planAssembly(p)
  const states = buildStates(p)
  const names = p.assemblies[0].boards.map((b) => b.name)
  const all = plan.steps.flatMap((s, i) => {
    const list = stepChecks(p, plan, i, states[i], states[i - 1])
    const hold = holdPoint(list, de)
    return [
      ...buildStateLines(states[i], de), ...checkLines(list, de, 'de'), ...insertionLines(insertionPaths(p), i, de), ...insertionWayLines(insertionPaths(p), i, de),
      ...wallFixingLines(s.boards.map((x) => x.board), de, 'de'), ...(hold ? [...hold.intro, ...hold.items] : [])
    ]
  })
  assert.ok(all.length > 20)
  for (const l of all) {
    assert.ok(names.every((n) => !words(l).includes(n)), `a name in the words of a line: ${words(l)}`)
    assert.ok(!/[-]/.test(words(l)), 'no mark of a list of parts is left in the words')
    assert.ok(lineParts(l).every((id) => p.assemblies[0].boards.some((b) => b.id === id)), 'its parts are ids of the project')
  }
  // the sentence, with the names by the caller's function, in the order of the names
  const level = checkLines(stepChecks(p, plan, 1, states[1], states[0]), de, 'de').find((l) => l.kind === 'level')
  assert.deepEqual([level.lead, partsOf(level), level.state], ['Waage', [['boden']], undefined])
  assert.equal(lineText(level, title(p)), 'Waage: Regal 6 Musterboden – Wasserwaage längs und quer')
  const plumb = checkLines(stepChecks(p, plan, 1, states[1], states[0]), en, 'en').find((l) => l.kind === 'plumb')
  assert.equal(lineText(plumb, title(p)), 'Plumb: Regal 4 Musterseite links, Regal 5 Musterseite rechts – a spirit level on two faces of each')
  // the words of a language decide where the parts stand: a mark in the sentence, cut again into pieces
  assert.deepEqual(segments(`vor ${partsMark(['a', 'b'])} und nach ${partsMark(['c'])}.`), ['vor ', { parts: ['a', 'b'] }, ' und nach ', { parts: ['c'] }, '.'])
  assert.deepEqual(stepLine('level', 'warning', 'Lead', `x ${partsMark(['a'])}`), { kind: 'level', state: 'warning', lead: 'Lead', body: ['x ', { parts: ['a'] }] })
  assert.deepEqual(sortedParts(['b10', 'b2'], (id) => (id === 'b10' ? 'Regal 10' : 'Regal 2')), ['b2', 'b10'], '"Regal 2" before "Regal 10"')
  // the print writes a list of parts its own way through the same function
  assert.equal(lineText(plumb, title(p), (ids) => `${ids.length} parts`), 'Plumb: 2 parts – a spirit level on two faces of each')
})

test('lines that say the same about several parts are one line', () => {
  const p = project()
  const plan = planAssembly(p)
  // two feet take up the same, the third more: two lines, not three
  const feet = checkLines(stepChecks(p, plan, 0), de, 'de').filter((l) => l.kind === 'adjust')
  assert.deepEqual(feet.map(partsOf), [[['f1', 'f2']], [['f3']]])
  assert.match(lineText(feet[0], title(p)), /^Ausgleich hier einstellen: Regal 1 Musterfuß vorn links, Regal 2 Musterfuß vorn rechts \(.*−5 \/ \+15 mm\)$/)
  assert.deepEqual(compensationLines([{ id: 'x', compensation: FOOT }, { id: 'y', compensation: FOOT }], de, 'de').map(partsOf), [[['x', 'y']]])
  // parts that need a temporary support until the same step share a line
  const state = { step: 0, installed: [], needSupport: [{ id: 'a', until: 2 }, { id: 'b', until: 2 }, { id: 'c', until: 3 }, { id: 'd' }], pathBroken: [], tips: [], held: [], notChecked: [], noLoadYet: [], temporarySupport: true }
  assert.deepEqual(buildStateLines(state, de).map((l) => [l.kind, l.state, partsOf(l)]), [
    ['needSupport', 'warning', [['a', 'b']]], ['needSupport', 'warning', [['c']]], ['needSupport', 'warning', [['d']]]
  ])
  assert.equal(lineText(buildStateLines(state, de)[0], (id) => id), 'Braucht eine Hilfsstütze: a, b – jetzt ohne Auflager, im fertigen Möbel getragen (bis Schritt 3)')
  // the wall fixings of two parts with the same fixing
  const fix = { id: 'w', kind: 'antiTip', quantity: 1, capacityKg: 60, heightMm: 1700 }
  const fixed = wallFixingLines([{ ...BOARDS[3], wallFixings: [fix] }, { ...BOARDS[4], wallFixings: [fix] }], de, 'de')
  assert.deepEqual(fixed.map(partsOf), [[['links', 'rechts']]])
  assert.match(lineText(fixed[0], (id) => id), /^links, rechts: 1 × Kippsicherung/)
  // two fasteners of one kind that the same part is in the way of: one line, the pieces summed
  const reach = [
    { step: 1, jointId: 'j1', fastenerType: 'wood_screw', throughId: 'a', blockerId: 'x', blockerStep: 0, sameStep: false, count: 2 },
    { step: 1, jointId: 'j2', fastenerType: 'wood_screw', throughId: 'b', blockerId: 'x', blockerStep: 0, sameStep: false, count: 3 },
    { step: 1, jointId: 'j3', fastenerType: 'wood_screw', throughId: 'c', blockerId: 'y', blockerStep: 1, sameStep: true, count: 1 },
    { step: 2, jointId: 'j4', fastenerType: 'wood_screw', throughId: 'd', blockerId: 'x', blockerStep: 0, sameStep: false, count: 1 }
  ]
  const lines = reachLines(reach, 1, de)
  assert.deepEqual(lines.map((l) => [l.state, partsOf(l)]), [['critical', [['a', 'b'], ['x']]], ['warning', [['c'], ['y']]]])
  assert.match(lineText(lines[0], (id) => id), /durch a, b: x \(Schritt 1\) ist im Weg \(5 Stück\)/)
  // in short, for the overview of many steps: the lead and the parts it is about; lines of one kind and state together
  const behind = reachLines([...reach.slice(0, 2), { ...reach[0], jointId: 'j9', throughId: 'e', blockerId: 'z' }], 1, de)
  assert.equal(behind.length, 2, 'two parts in the way: two lines in the step')
  assert.deepEqual(lineSummaries(behind, 'Nicht erreichbar'), [{ kind: 'reach', state: 'critical', lead: 'Nicht erreichbar', body: [{ parts: ['a', 'b', 'e'] }] }])
  assert.deepEqual(lineSummaries(lines, 'Nicht erreichbar').map((l) => [l.state, partsOf(l)]), [['critical', [['a', 'b']]], ['warning', [['c']]]], 'another state stays its own line')
})

test('putting in: what is wrong by the parts in the way, the order within the step in groups, one line per way', () => {
  const part = (id, step, extra = {}) => ({
    id, step, state: 'free',
    ways: Object.fromEntries(['front', 'top', 'left', 'right', 'back'].map((w) => [w, { state: 'blocked', by: [{ id: 'wand', step: 0 }], sameStep: [] }])),
    ...extra
  })
  const free = (sameStep = []) => ({ state: 'free', by: [], sameStep })
  const withWay = (p, way, sameStep) => ({ ...p, ways: { ...p.ways, [way]: free(sameStep) } })
  // a goes in from above past b and c; b from above past c; c and d are free from the front
  const list = [
    withWay(part('a', 1, { orderInStep: true }), 'top', ['b', 'c']),
    withWay(part('b', 1, { orderInStep: true }), 'top', ['c']),
    withWay(part('c', 1), 'front', []),
    withWay(part('d', 1), 'front', []),
    // two parts of another step that the same parts shut in, and one that may be
    part('e', 2, { state: 'blocked', closedAt: 1, closedBy: ['d', 'c'] }),
    part('f', 2, { state: 'blocked', closedAt: 1, closedBy: ['c', 'd'] }),
    { ...part('g', 2, { state: 'unknown' }), ways: { ...part('g', 2).ways, left: { state: 'unknown', by: [{ id: 'schraeg', step: 0 }], sameStep: [] } } }
  ]
  assert.deepEqual(goesInBefore(list[0]), ['b', 'c'])
  assert.deepEqual(goesInBefore(list[2]), [], 'a part with a way past no part of its step waits for nothing')
  // a first, then b: one line per group, no sentence per part that names every part after it
  const order = insertionOrderLines(list, 1, de)
  assert.deepEqual(order.map((l) => [l.kind, l.lead, partsOf(l)]), [['order', 'Zuerst einsetzen', [['a']]], ['order', 'Dann', [['b']]]])
  assert.equal(lineText(order[0], (id) => id), 'Zuerst einsetzen: a – vor den anderen Teilen dieses Schritts, die sonst im Weg wären')
  // the one part's own place, for its hand move
  assert.equal(lineText(goesInBeforeLine(list[0], en), (id) => id), 'Goes in before: b, c of the same step')
  assert.equal(goesInBeforeLine(list[2], en), null)
  // parts that wait for each other: no order can be given, they are one group
  const circle = [withWay(part('x', 3, { orderInStep: true }), 'top', ['y']), withWay(part('y', 3, { orderInStep: true }), 'front', ['x'])]
  assert.deepEqual(insertionOrderLines(circle, 3, de).map(partsOf), [[['x', 'y']]])
  // the ways: one line each
  assert.deepEqual(insertionWayLines(list, 1, en).map((l) => [l.kind, l.lead, partsOf(l)]), [['way', 'From the front', [['c', 'd']]], ['way', 'From above', [['a', 'b']]]])
  // shut in by the same parts at the same step: one critical line; not known is its own state
  const wrong = insertionProblemLines(list, 2, en)
  assert.deepEqual(wrong.map((l) => [l.kind, l.state, l.lead, partsOf(l)]), [
    ['blocked', 'critical', 'No straight way in any more', [['e', 'f'], ['c', 'd']]],
    ['unknownWay', 'unknown', 'Not known whether it can be put in', [['g'], ['schraeg']]]
  ])
  assert.equal(lineText(wrong[0], (id) => id), 'No straight way in any more: e, f – blocked on every side. Before step 2 a straight way was still free (closed there by: c, d). Tilting it in is not checked')
  assert.deepEqual(insertionLines(list, 2, en).map((l) => l.kind), ['blocked', 'unknownWay'])
})

test('a line\'s state: what asks for attention, what is not known, what is only not checked', () => {
  const p = project()
  const plan = planAssembly(p)
  const kinds = (i, t = de) => Object.fromEntries(checkLines(stepChecks(p, plan, i), t, 'de').map((l) => [l.kind, l.state]))
  // the stone top: too heavy for one, set once; the strip: glued, cut to measure
  assert.equal(kinds(2).brittle, 'warning')
  assert.deepEqual([kinds(3).glue, kinds(3).toMeasure], ['warning', 'warning'])
  assert.equal(kinds(1).plumb, undefined, 'a line that only says what to check has no state')
  // a weight that is not known is not known, never a warning's amber and never ok
  const unknown = { items: [], heaviestKg: 0, weightUnknown: ['x'] }
  assert.deepEqual(checkLines(unknown, de, 'de').map((l) => [l.kind, l.state]), [['weightUnknown', 'unknown']])
  const wall = { items: [{ kind: 'wall', pieces: 2, unknownCapacity: 1 }], heaviestKg: 0, weightUnknown: [] }
  assert.deepEqual(checkLines(wall, de, 'de').map((l) => [l.kind, l.state]), [['wall', 'unknown']])
  assert.equal(checkLines({ ...wall, items: [{ kind: 'wall', pieces: 2, unknownCapacity: 0 }] }, de, 'de')[0].state, undefined)
  // not checked informs: its own state, its parts as a count to unfold, and it is no warning
  const many = notCheckedLine(['a', 'b', 'c'], de)
  assert.deepEqual([many.state, many.fold, lineWarns(many), partsOf(many)], ['notChecked', '3 Teile', false, [['a', 'b', 'c']]])
  assert.equal(notCheckedLine(['a'], en).fold, '1 part')
  assert.equal(lineText(many, (id) => id), 'In diesem Schritt nicht geprüft: a, b, c')
  assert.ok(lineWarns(needSupportLine(['a'], undefined, de)))
  const state = { step: 0, installed: [], needSupport: [], pathBroken: [], tips: [], held: [['a', 'b']], notChecked: [], noLoadYet: [], temporarySupport: false }
  assert.deepEqual(buildStateLines(state, de).map((l) => [l.kind, l.state]), [['held', 'unknown']])
  assert.deepEqual(buildStateLines({ ...state, installed: ['a'], held: [] }, de).map((l) => [l.kind, l.state]), [['stands', undefined]])
  assert.deepEqual(buildStateLines({ ...state, held: [] }, de), [], 'nothing stands yet: nothing is said to stand')
})

test('counts are counted as the language counts them: no "(s)", no "(en)"', () => {
  const joints = (j, f, t) => lineText(checkLines({ items: [{ kind: 'joints', joints: j, fasteners: f }], heaviestKg: 0, weightUnknown: [] }, t, 'de')[0], (id) => id)
  assert.equal(joints(1, 2, de), '1 Verbindung, 2 Verbindungsmittel: alle gesetzt, jede Fuge ohne Spalt geschlossen – mit Auge und Fühlerlehre prüfen')
  assert.equal(joints(48, 0, en), '48 joints, no fasteners: each joint closed without a gap – check by eye and with a feeler')
  assert.equal(joints(1, 1, en), '1 joint, 1 fastener: every fastener in, each joint closed without a gap – check by eye and with a feeler')
  const glue = (n, t) => checkLines({ items: [{ kind: 'glue', joints: n }], heaviestKg: 0, weightUnknown: [] }, t, 'de')[0].lead
  assert.deepEqual([glue(1, de), glue(12, de), glue(1, en), glue(12, en)], ['1 verleimte Verbindung', '12 verleimte Verbindungen', '1 glued joint', '12 glued joints'])
  const wall = (n, t) => lineText(checkLines({ items: [{ kind: 'wall', pieces: n, unknownCapacity: 0 }], heaviestKg: 0, weightUnknown: [] }, t, 'en')[0], (id) => id)
  assert.equal(wall(1, en), 'Wall fixing: 1 piece – check the wall and the plugs on site')
  assert.equal(wall(3, en), 'Wall fixing: 3 pieces – check the wall and the plugs on site')
  // no word of the assembly workspace writes a plural in brackets
  const texts = (o) => Object.values(o).flatMap((v) => (typeof v === 'string' ? [v] : texts(v)))
  for (const [lang, w] of Object.entries(WORDS)) {
    const bad = texts(w.montage).filter((v) => /\((s|n|e|en|er)\)/.test(v))
    assert.deepEqual(bad, [], `${lang}: a plural in brackets`)
  }
})

test('the hold point does not list again what the step\'s own lines say with their parts', () => {
  const p = project()
  const plan = planAssembly(p)
  // the stone top: two people (it weighs more than one lifts)
  const slab = stepChecks(p, plan, 2)
  assert.ok(slab.twoPeople, 'the slab needs two people')
  const hold = holdPoint(slab, de)
  assert.deepEqual(hold.intro.map(partsOf), [[['platte']]], 'the slab that is set is named, by id')
  assert.ok([...hold.items, ...hold.ifNot].every((l) => lineParts(l).length === 0 && l.kind === 'hold'), 'the tick list names no part again')
  // what to do before, and what if it does not fit, are two lists: the print has both, the window folds the second
  assert.deepEqual(hold.ifNot.map((l) => lineText(l, (id) => id).slice(0, 21)), ['Wenn es nicht passt: '])
  assert.ok(hold.items.every((l) => !/^Wenn /.test(lineText(l, (id) => id))))
  assert.ok(hold.items.some((l) => lineText(l, (id) => id) === 'Zwei Personen sind da (oben genannt).'))
  // glued corners: what is square and level is checked before the glue sets, by its lead (decision 0472: only there)
  const glued = holdPoint({ items: [{ kind: 'glue', joints: 4 }, { kind: 'level', ids: ['a'] }, { kind: 'square', ids: ['a', 'b', 'c', 'd'], widthMm: 500, heightMm: 500, diagonalMm: 707 }], heaviestKg: 1, weightUnknown: [] }, de)
  assert.ok(glued.items.some((l) => lineText(l, (id) => id) === 'Prüfen, bevor er abbindet: Winkel, Waage – wie unter „Prüfen“ aufgeführt.'))
  // the strip cut to measure stands under "Before" with its part; the hold point says why and what to do
  const strip = holdPoint(stepChecks(p, plan, 3), en)
  assert.deepEqual(strip.intro.map((l) => [lineText(l, (id) => id), lineParts(l)]), [
    ['It installs a part that is cut to measure (named above). Before the cut:', []], ['It glues. Before the glue goes on:', []]
  ])
  const before = phaseLines(checkLines(stepChecks(p, plan, 3), en, 'en'), 'before').find((l) => l.kind === 'toMeasure')
  assert.deepEqual(partsOf(before), [['blende']])
  // and the form still puts every line in one phase, the hold point under "before"
  const form = stepForm({ list: stepChecks(p, plan, 3), step: 3 }, en, 'en')
  assert.deepEqual(STEP_PHASES.map((phase) => form[phase].map((b) => b.id)), [['lines', 'hold'], ['lines'], ['lines'], []])
})

test('the list of findings says a step\'s line in the line\'s own sentence', () => {
  const p = project()
  const name = title(p)
  const insertion = [{
    id: 'boden', step: 1, state: 'blocked', closedAt: 1, closedBy: ['links', 'rechts'],
    ways: Object.fromEntries(['front', 'top', 'left', 'right', 'back'].map((w) => [w, { state: 'blocked', by: [], sameStep: [] }]))
  }]
  const states = [{ step: 0, installed: [], needSupport: [{ id: 'platte', until: 2 }], pathBroken: [], tips: [], held: [], notChecked: ['f1', 'f2'], noLoadYet: [], temporarySupport: true }]
  const found = collectFindings(p, { t: en, lang: 'en', unit: 'mm', part: name }, { steps: { states, insertion, reach: [] } })
  const text = (key) => found.findings.find((f) => f.key === key)?.text
  assert.equal(text('insertion:boden'), lineText(insertionProblemLines(insertion, 1, en)[0], name))
  assert.match(text('insertion:boden'), /^No straight way in any more: Regal 6 Musterboden – /)
  assert.equal(text('build:s0:support:platte'), lineText(needSupportLine(['platte'], 2, en), name))
  assert.equal(text('build:s0:notChecked'), 'Not checked at this step: Regal 1 Musterfuß vorn links, Regal 2 Musterfuß vorn rechts')
})
