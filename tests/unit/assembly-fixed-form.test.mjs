// Guards the fixed form of a step (utils/assemblyInstructions stepForm, phaseLines, holdPoint, stepChecksHtml; decision
// 0215): its page says what must hold before, what to do, what to check and the state after, in that order, in the
// window, the printed instruction and the binder alike; no line of the check list is lost on the way. And what the
// check list learnt with it: a step that sets a slab of stone or glass, or installs a part cut to measure, cannot be
// undone and gets a hold point like one that glues; the hold point is printed too; parts that can still be shifted and
// parts that take up a tolerance are named where there is play.
// Invented data: a shelf unit "Regal" with a stone top.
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
const { planAssembly, fastenerLines } = await import('../../src/renderer/src/utils/assemblySteps.ts')
const { stepChecks, buildStates } = await import('../../src/renderer/src/utils/buildStates.ts')
const { checkLines, holdPoint, instructionChecks, lineText, phaseLines, stepChecksHtml, stepForm, STEP_PHASES } = await import('../../src/renderer/src/utils/assemblyInstructions.ts')
const { cannotBeUndone, stepTraits, IRREVERSIBLE } = await import('../../src/renderer/src/utils/assemblyLevels.ts')
const { translateFrom } = await import('../../src/renderer/src/services/contactText.ts')
const deWords = (await import('../../src/renderer/src/i18n/de.json', { with: { type: 'json' } })).default
const enWords = (await import('../../src/renderer/src/i18n/en.json', { with: { type: 'json' } })).default

const board = (id, w, h, d, [x, y, z], extra = {}) => ({
  id, name: id, width: w, height: h, depth: d, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 },
  materialId: 'multiplex-birke', color: '#ccbb99', ...extra
})
const SCREWS = [{ id: 's', type: 'wood_screw', diameter: 4, length: 50, quantity: 2, headType: 'countersunk', material: 'steel' }]
const joint = (a, b, type = 'screw', fasteners = SCREWS) => ({ id: `${a}~${b}`, type, boardA: a, boardB: b, position: { x: 0, y: 0, z: 0 }, fasteners })
// two sides on the floor with a bottom screwed between them; on top a slab of granite on an elastic bed; a loose shelf
// on the bottom's level is left out — the shelf lies on a rail screwed to the sides; a foot under the left side
const BOARDS = [
  board('links', 18, 720, 300, [0, 0, 0]), board('rechts', 18, 720, 300, [582, 0, 0]),
  board('boden', 564, 18, 300, [18, 0, 0]),
  board('leiste', 564, 40, 18, [18, 300, 0]),
  board('fach', 564, 18, 280, [18, 340, 18]),
  board('platte', 600, 30, 300, [0, 720, 0], { materialId: 'granit' }),
  board('blende', 600, 80, 18, [0, 750, 0], { origin: 'survey' })
]
const JOINTS = [
  joint('boden', 'links'), joint('boden', 'rechts'), joint('leiste', 'links'), joint('leiste', 'rechts'),
  joint('fach', 'leiste', 'loose', []), joint('platte', 'links', 'bed', []), joint('platte', 'rechts', 'bed', []),
  joint('blende', 'platte', 'glued', [])
]
const STEPS = [['links', 'rechts', 'boden'], ['leiste', 'fach'], ['platte'], ['blende']]
const project = (boards = BOARDS, joints = JOINTS, steps = STEPS) => ({
  id: 'p', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '', updatedAt: '',
  assemblies: [{ id: 'a', name: 'Regal', visible: true, boards, joints }],
  assemblySteps: steps.map((ids, i) => ({ id: `s${i}`, title: `Schritt ${i + 1}`, boardIds: ids }))
})
const t = translateFrom(deWords)
const name = (id) => id
/** A line's sentence, its parts by their names (utils/assemblyInstructions lineText) */
const say = (l) => lineText(l, name)
const item = (list, kind) => list.items.find((i) => i.kind === kind)

test('every line of the check list stands in exactly one phase of the form: none is lost, none is said twice', () => {
  const p = project()
  const plan = planAssembly(p)
  const states = buildStates(p)
  for (const [i] of plan.steps.entries()) {
    const lines = checkLines(stepChecks(p, plan, i, states[i], states[i - 1]), t, 'de')
    assert.ok(lines.every((l) => l.kind), `step ${i + 1}: a line without what it is about`)
    const placed = STEP_PHASES.flatMap((phase) => phaseLines(lines, phase))
    assert.deepEqual(placed.map(say).sort(), lines.map(say).sort(), `step ${i + 1}`)
  }
  // who does it and what it builds on come before, the joints and the level under check, what follows after
  const second = checkLines(stepChecks(p, plan, 1, states[1], states[0]), t, 'de')
  assert.deepEqual(phaseLines(second, 'before').map((l) => l.kind), ['earlier', 'crew'])
  assert.deepEqual(phaseLines(second, 'check').map((l) => l.kind), ['joints', 'level', 'square', 'play'])
  assert.ok(phaseLines(checkLines(stepChecks(p, plan, 0, states[0]), t, 'de'), 'after').some((l) => l.kind === 'later'))
})

test('a slab of stone or glass and a part cut to measure cannot be undone either: a hold point each, in the print too', () => {
  const p = project()
  const plan = planAssembly(p)
  // the granite top: brittle, on an elastic bed
  const slab = stepChecks(p, plan, 2)
  assert.deepEqual(item(slab, 'brittle'), { kind: 'brittle', ids: ['platte'] })
  const traits = stepTraits(slab, fastenerLines(plan.steps[2].joints))
  assert.ok(traits.includes('brittle') && cannotBeUndone(traits))
  const hold = holdPoint(slab, t)
  assert.deepEqual(hold.reasons, ['brittle'])
  assert.match(hold.intro.map(say).join(' '), /ein Teil aus Stein, Keramik oder Glas ab \(platte\)/)
  assert.deepEqual(hold.intro[0].body.filter((s) => typeof s !== 'string'), [{ parts: ['platte'] }], 'the part by its id, not by its name')
  assert.ok(hold.items.some((x) => /Auflager ist eben, sauber und vollständig/.test(say(x))))
  assert.ok(hold.ifNot.some((x) => /im Ganzen gleichmäßig abheben/.test(say(x))), 'what if it does not fit: its own list (the window keeps it a click away)')
  assert.ok(![...hold.items, ...hold.ifNot].some((x) => /Leim/.test(say(x))), 'no word about glue where nothing is glued')
  // before the slab is set down there is nothing yet to hold a spirit level to (decision 0472)
  assert.ok(!hold.items.some((x) => /Waage/.test(say(x))), 'what is level is checked after, not before')
  // a light glass shelf that is only laid in can be lifted out again: no hold point; a heavy slab has one without a bed
  const glass = (extra) => project([...BOARDS.slice(0, 5), board('glas', 564, 6, 280, [18, 500, 18], { materialId: 'esg', ...extra })],
    [...JOINTS.slice(0, 5), joint('glas', 'links', 'loose', [])], [STEPS[0], STEPS[1], ['glas']])
  const light = glass({})
  assert.equal(item(stepChecks(light, planAssembly(light), 2), 'brittle'), undefined)
  assert.equal(holdPoint(stepChecks(light, planAssembly(light), 2), t), null)
  const heavy = glass({ weightKg: 40 })
  assert.deepEqual(item(stepChecks(heavy, planAssembly(heavy), 2), 'brittle'), { kind: 'brittle', ids: ['glas'] })
  // the facing strip: cut to measure after a survey, and glued
  const strip = stepChecks(p, plan, 3)
  assert.deepEqual(item(strip, 'toMeasure'), { kind: 'toMeasure', ids: ['blende'] })
  // in the order of the work: measured and cut first, then glued (decision 0472)
  assert.deepEqual(holdPoint(strip, t).reasons, ['toMeasure', 'glue'])
  assert.deepEqual(holdPoint(strip, t).items.map((x) => say(x).slice(0, 12)), ['Am Bau messe', 'Die Teile er'])
  assert.deepEqual([...IRREVERSIBLE], ['glue', 'brittle', 'toMeasure'])
  // a step that only screws has none
  assert.equal(holdPoint(stepChecks(p, plan, 0), t), null)
  assert.ok(!cannotBeUndone(stepTraits(stepChecks(p, plan, 0), fastenerLines(plan.steps[0].joints))))
  // the print carries the hold point, before the step is done, with boxes to tick
  const html = stepChecksHtml(p, plan, 2, instructionChecks(p, plan), t, 'de', name)
  assert.match(html, /data-phase="before">Vorher<\/h3>.*data-block="hold">Haltepunkt: dieser Schritt ist nicht rückgängig zu machen<\/h4>.*<ul class="fx" data-hold-point><li>☐ /s)
  assert.ok(html.indexOf('data-hold-point') < html.indexOf('data-phase="do"'), 'the hold point comes before what is done')
  assert.doesNotMatch(stepChecksHtml(p, plan, 0, instructionChecks(p, plan), t, 'de', name), /data-hold-point/)
  // both languages have the words
  for (const words of [deWords, enWords]) for (const k of ['introBrittle', 'introMeasure', 'bearing', 'measure', 'ifNotBrittle', 'ifNotMeasure']) assert.equal(typeof words.montage.hold[k], 'string', k)
})

test('where there is play: parts whose joints made here only press, and parts that take up a tolerance', () => {
  const p = project()
  const plan = planAssembly(p)
  // the shelf is laid in loose on its rail; the rail is screwed
  assert.deepEqual(item(stepChecks(p, plan, 1), 'play'), { kind: 'play', ids: ['fach'] })
  // a board on an elastic bed can still be shifted; a slab of stone on one is set in one move and named as that, not as
  // something to push about (decision 0472)
  const wood = project(BOARDS.map((b) => (b.id === 'platte' ? { ...b, materialId: 'multiplex-birke' } : b)))
  assert.deepEqual(item(stepChecks(wood, planAssembly(wood), 2), 'play'), { kind: 'play', ids: ['platte'] })
  assert.equal(item(stepChecks(p, plan, 2), 'play'), undefined)
  assert.equal(item(stepChecks(p, plan, 0), 'play'), undefined, 'screwed parts have none')
  // a shelf that is laid in loose and screwed as well has none
  const fixed = project(BOARDS, [...JOINTS, joint('fach', 'links')])
  assert.equal(item(stepChecks(fixed, planAssembly(fixed), 1), 'play'), undefined)
  // a foot that takes up a tolerance is set in its step, in the words of its part
  const foot = { kind: 'foot', axis: 'y', minusMm: 5, plusMm: 15 }
  const withFoot = project([...BOARDS, board('fuss', 40, 30, 40, [0, -30, 0], { compensation: foot })], JOINTS, [['fuss'], ...STEPS])
  const list = stepChecks(withFoot, planAssembly(withFoot), 0)
  assert.deepEqual(item(list, 'adjust'), { kind: 'adjust', parts: [{ id: 'fuss', compensation: foot }] })
  const line = checkLines(list, t, 'de').find((l) => l.kind === 'adjust')
  assert.match(say(line), /Ausgleich hier einstellen: fuss \(.*−5 \/ \+15 mm\)/)
  assert.deepEqual(phaseLines(checkLines(list, t, 'de'), 'check').map((l) => l.kind).slice(-1), ['adjust'])
})

test('the printed block of a step is ordered before, do, check, after; the build state closes it', () => {
  const p = project()
  const plan = planAssembly(p)
  const checks = instructionChecks(p, plan)
  const html = stepChecksHtml(p, plan, 1, checks, t, 'de', name)
  const at = STEP_PHASES.map((phase) => html.indexOf(`data-phase="${phase}"`))
  assert.ok(at.every((x) => x >= 0), 'each phase has its heading')
  assert.deepEqual([...at].sort((a, b) => a - b), at, 'in the order of the form')
  // how the parts come in is under "do", the level under "check", the state under "after"
  const part = (phase) => html.slice(html.indexOf(`data-phase="${phase}"`), phase === 'after' ? undefined : html.indexOf(`data-phase="${STEP_PHASES[STEP_PHASES.indexOf(phase) + 1]}"`))
  assert.match(part('before'), /Vorher fertig und geprüft: Schritt 1/)
  assert.match(part('do'), /data-block="insert">Einsetzen<\/h4>/)
  assert.match(part('check'), /Waage: fach /)
  assert.match(part('check'), /Spiel: fach/)
  assert.match(part('after'), /ist getragen und kippt nicht/)
  assert.match(part('after'), /Nicht geprüft: ob es seitlich schwankt und ob die Schrauben halten/)
  // the same form as data, for the window: the blocks of each phase
  const form = stepForm({ state: checks.states[1], list: checks.lists[1], insertion: checks.insertion, step: 1 }, t, 'de')
  assert.deepEqual(STEP_PHASES.map((phase) => form[phase].map((b) => b.id)), [['lines'], ['insert'], ['lines'], ['state', 'lines']])
  // what the design module says at the step stays its own block below the form
  const design = stepChecksHtml(p, plan, 1, { ...checks, design: [[], [{ body: ['E-1: Fach 18 mm'] }]] }, t, 'de', name)
  assert.ok(design.indexOf('<h3>Entwurf an diesem Schritt</h3>') > design.indexOf('data-phase="after"'))
})
