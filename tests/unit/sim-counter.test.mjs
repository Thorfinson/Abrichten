// Counter-cases an outside review of an earlier statics change named as still breakable, each translated to this code
// with invented data (a shelf unit "Regal", a carcass with a drawer, a plate on ideal supports). Where the app is right
// the test is a guard; where it was wrong and the fix is small it is fixed (decision 0197); where it is open the test
// states what is wanted, marked todo, with its row in docs/known-defects.md (S53 to S56).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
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
const sim = await import('../../src/renderer/src/services/static-sim.ts')
const { runnerText, carriedByLines, translateFrom } = await import('../../src/renderer/src/services/contactText.ts')
const { serializeProjectContext } = await import('../../src/renderer/src/services/chat.ts')
const { validateProject } = await import('../../src/renderer/src/utils/validateProject.ts')
const { describeLoadChanges, formatLoadChange } = await import('../../src/renderer/src/utils/loadChanges.ts')
const { appValuesPerPart } = await import('../../scripts/check-cases.mjs')
const en = translateFrom(JSON.parse(readFileSync(new URL('../../src/renderer/src/i18n/en.json', import.meta.url), 'utf8')))

const board = (id, w, h, d, pos, extra = {}) => ({ id, name: id, width: w, height: h, depth: d,
  position: { x: pos[0], y: pos[1], z: pos[2] }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex-birke', color: '#fff', ...extra })
const screw = (length = 40, diameter = 4) => [{ id: 's', type: 'wood_screw', diameter, length, quantity: 4, headType: 'countersunk', material: 'steel' }]
const joint = (a, b, type = 'screw', fasteners = type === 'screw' ? screw() : []) => ({ id: `${a}-${b}`, type, boardA: a, boardB: b, position: { x: 0, y: 0, z: 0 }, fasteners })
const run = (boards, joints = [], payloadKg = 0, extra = {}) => { sim.clearStaticCache(); return sim.simulateStatics(boards, { payloadKg, joints, ...extra }) }
const kgTo = (r, to) => r.reactions.filter((x) => x.to === to).reduce((s, x) => s + x.F, 0) / 9.81
const sides = () => [board('links', 18, 720, 300, [0, 0, 0], { grainDirection: 'height' }), board('rechts', 18, 720, 300, [582, 0, 0], { grainDirection: 'height' })]
const shelf = (extra = {}) => board('fach', 564, 18, 300, [18, 340, 0], { grainDirection: 'width', ...extra })

// ── 1. A screw without size ─────────────────────────────────────────────────────────────────────────────────────

test('1. a screw of length 0, of diameter 0, or of both holds nothing; the same joint with a real screw holds', () => {
  const withScrew = (f) => run([...sides(), shelf()], [joint('fach', 'links', 'screw', f), joint('fach', 'rechts', 'screw', f)], 20)
  const real = withScrew(screw(40, 4))
  assert.equal(real.results.get('fach').status, 'ok')
  assert.equal(real.contacts.length, 0)
  for (const [length, diameter] of [[0, 4], [40, 0], [0, 0], [-40, 4]]) {
    const s = withScrew(screw(length, diameter))
    const r = s.results.get('fach')
    // before: any fastener entry made the joint hold, and the shelf read "ok" on a screw that is not there
    assert.equal(r.status, 'unsupported', `length ${length}, diameter ${diameter}`)
    assert.deepEqual(s.contacts.map((c) => [c.kind, c.class, c.why.code]), [['screwless', 'unproven', 'noScrew'], ['screwless', 'unproven', 'noScrew']])
  }
  // the file check lets such a screw through (it loads as entered); the statics is what does not count it
  assert.equal(sim.fastenerHolds({ length: 0, diameter: 4 }), false)
  assert.equal(sim.fastenerHolds({ length: 40, diameter: 4 }), true)
  assert.equal(sim.fastenerHolds({}), true, 'a size that is not given is not judged')
  // one real screw beside one of no size: the joint holds by the real one; a butt joint with only a nail of no length does not
  assert.equal(run([...sides(), shelf()], [joint('fach', 'links', 'screw', [...screw(0, 4), ...screw()]), joint('fach', 'rechts')], 20).results.get('fach').status, 'ok')
  const nail = [{ id: 'n', type: 'nail', diameter: 2, length: 0, quantity: 6, headType: 'countersunk', material: 'steel' }]
  assert.equal(run([...sides(), shelf()], [joint('fach', 'links', 'butt', nail), joint('fach', 'rechts', 'butt', nail)], 20).results.get('fach').status, 'unsupported')
})

// ── 2. A runner that carries by geometry but whose proof is not valid ───────────────────────────────────────────

/** A carcass and a drawer on a runner pair (as tests/unit/sim-runners.test.mjs), with a tray lying in the drawer */
function drawer(runner) {
  const bd = (id, x0, x1, y0, y1, z0, z1, extra = {}) => board(id, x1 - x0, y1 - y0, z1 - z0, [x0, y0, z0], extra)
  const t = 19, W = 600, H = 720, D = 500, s = 16, y0 = 200, h = 150, z0 = 20, z1 = 470, gap = 12.7, x0 = t + gap, x1 = W - t - gap
  const DR = { role: 'drawer' }
  const carcass = [bd('sideL', 0, t, 0, H, 0, D), bd('sideR', W - t, W, 0, H, 0, D), bd('base', t, W - t, 0, t, 0, D), bd('top', t, W - t, H - t, H, 0, D)]
  const box = [bd('boxL', x0, x0 + s, y0, y0 + h, z0, z1, DR), bd('boxR', x1 - s, x1, y0, y0 + h, z0, z1, DR), bd('boxFront', x0 + s, x1 - s, y0, y0 + h, z1 - s, z1, DR), bd('boxBack', x0 + s, x1 - s, y0, y0 + h, z0, z0 + s, DR),
    bd('boxBottom', x0 + s, x1 - s, y0, y0 + 16, z0 + s, z1 - s, { ...DR, hardware: [{ hardwareId: runner.id, quantity: 1 }] }),
    bd('tray', x0 + s + 50, x1 - s - 50, y0 + 16, y0 + 28, z0 + s + 50, z1 - s - 50, { role: 'visible', loadKg: 5 })]
  const joints = [joint('base', 'sideL'), joint('base', 'sideR'), joint('top', 'sideL'), joint('top', 'sideR'), ...['boxBottom', 'boxFront', 'boxBack'].flatMap((id) => [joint(id, 'boxL'), joint(id, 'boxR')])]
  const assemblies = [{ id: 'carcass', name: 'Korpus', visible: true, boards: carcass, joints }, { id: 'drawer', name: 'Schubkasten', visible: true, boards: box, joints: [] }]
  const assemblyOf = Object.fromEntries(assemblies.flatMap((a) => a.boards.map((b) => [b.id, a.id])))
  const project = { id: 'p', name: 'Musterkorpus', displayUnit: 'mm', language: 'en', createdAt: '', updatedAt: '', assemblies, customHardware: [runner] }
  return { s: run([...carcass, ...box], joints, 0, { customHardware: [runner], assemblyOf }), project }
}
const RUNNER = { id: 'auszug', name: 'Auszug 450', nameEn: 'Runner 450', category: 'slides', unitPrice: 20, bridgesMm: [12.5, 13], nominalLengthMm: 450 }

test('2. a runner pair without a capacity: what hangs on it says "not known" and names the runner, in the data, the words, the script and the assistant\'s context', () => {
  const { s, project } = drawer(RUNNER)
  const bottom = s.results.get('boxBottom'), left = s.results.get('boxL')
  // the data the window shows: the pair with its hardware id, bound by geometry, no capacity; the part with the runner unsure
  assert.deepEqual([bottom.runner.state, bottom.runner.hardwareId, bottom.runner.capacityKg], ['carried', 'auszug', undefined])
  assert.deepEqual(bottom.unsure.map((u) => u.reason), ['schiene'])
  // the box side that rests on the runner: the support is the runner pair, its capacity not known, the gap bridged by this hardware
  assert.deepEqual(left.carriedBy.map((c) => [c.to, c.by, c.proof, c.basis, c.hardwareId]), [['sideL', 'runner', 'unknown', 'noCapacity', 'auszug']])
  assert.deepEqual(left.gaps.map((g) => [g.by, g.because, g.hardwareId]), [['sideL', 'hardware', 'auszug']])
  assert.match(runnerText(bottom, en, String, String), /whose load capacity is not entered|not entered/)
  assert.match(carriedByLines(left, en, String, String, true)[0], /on its runner pair – not known/)
  // the script output (scripts/check-cases.mjs appValuesPerPart): the part is marked
  assert.deepEqual(appValuesPerPart(project).parts.get('boxBottom').unsure, ['schiene'])
  // the assistant's context: the pair, and that its capacity is not entered
  const ctx = serializeProjectContext(project, 'en', 0)
  assert.match(ctx, /runner pair: carries the drawer/)
  assert.match(ctx, /on its runner pair – not known/)
  // control: with a capacity the support is proven against what reaches the pair, and nothing is unsure. Before, a box
  // side read "not known" also then: the proof was looked up on the part itself, and the pair is on the bottom
  const valid = drawer({ ...RUNNER, loadCapacityKg: 30 }).s
  const proven = valid.results.get('boxL').carriedBy[0]
  assert.deepEqual([proven.proof, proven.basis, proven.capacityKg, proven.comparedKg, proven.hardwareId], ['proven', 'capacity', 30, valid.results.get('boxBottom').runner.kg, 'auszug'])
  assert.equal(valid.results.get('boxBottom').unsure, undefined)
  // …and over its capacity: exceeded on the box side too, the part with the runner critical
  const over = drawer({ ...RUNNER, loadCapacityKg: 5 }).s
  assert.deepEqual([over.results.get('boxL').carriedBy[0].proof, over.results.get('boxBottom').status], ['exceeded', 'critical'])
})

// Today: the tray lying in the drawer reads a clean "ok", resting on the bottom "assumed"; nothing on it says that all
// it weighs goes through a runner pair whose capacity is not known. The mark stops at the parts of the box.
test('2. a part that rests on the drawer says that its support depends on the runner whose capacity is not known', { todo: 'open, S54: the mark stops at the drawer box' }, () => {
  const { s } = drawer(RUNNER)
  const tray = s.results.get('tray')
  assert.ok(kgTo(tray, 'boxBottom') > 5, 'the tray rests on the drawer bottom')
  assert.ok((tray.unsure ?? []).length > 0 || (tray.carriedBy ?? []).some((c) => c.proof === 'unknown'), 'the tray is marked')
})

// ── 3. One hardware entry, two joints ───────────────────────────────────────────────────────────────────────────

/** A drawer side with one side-mounted runner (a range of 12.5–13 mm), joined to the carcass side beside it across 12.7 mm
 *  and, by a second joint, to a rail that stands 12.7 mm behind its back end: a place the runner is not at */
function oneEntryTwoJoints() {
  const runner = { id: 'seitenauszug', name: 'Seitenauszug', nameEn: 'Side runner', category: 'slides', unitPrice: 10, bridgesMm: [12.5, 13] }
  const boards = [
    board('side', 19, 720, 500, [0, 0, 0], { grainDirection: 'height' }),
    board('rail', 100, 720, 19, [19, 0, 0], { grainDirection: 'height' }),
    board('drawerSide', 16, 150, 440, [19 + 12.7, 200, 19 + 12.7], { role: 'drawer', hardware: [{ hardwareId: 'seitenauszug', quantity: 1 }] })
  ]
  return run(boards, [joint('drawerSide', 'side'), joint('drawerSide', 'rail')], 0, { customHardware: [runner] }).results.get('drawerSide')
}

test('3. control: the joint beside the runner holds across the gap the runner bridges', () => {
  const r = oneEntryTwoJoints()
  assert.ok(r.gaps.some((g) => g.by === 'side' && g.because === 'hardware' && g.hardwareId === 'seitenauszug'))
})

// Today: the one runner entry explains both gaps: a range is bound to the part that carries the hardware, not to a place.
test('3. one runner entry does not explain a second joint at another place of the same part', { todo: 'open, S55: a gap range is bound to a part, not to a place' }, () => {
  const r = oneEntryTwoJoints()
  assert.ok(!(r.gaps ?? []).some((g) => g.by === 'rail'), 'the joint to the rail behind is across air')
  assert.ok((r.air ?? []).some((a) => a.by === 'rail' && a.kind === 'joint'))
})

// ── 4. A hint that travels too far ──────────────────────────────────────────────────────────────────────────────

/** A board on a post at its left end and, at its right end, on a ledge that nothing holds; a box over each end */
function twoSources() {
  const boards = [
    board('post', 40, 400, 300, [0, 0, 0], { materialId: 'fichte', grainDirection: 'height' }),
    board('ledge', 40, 40, 300, [960, 360, 0], { materialId: 'fichte', grainDirection: 'depth' }),
    board('spreader', 1000, 30, 300, [0, 400, 0], { grainDirection: 'width', loadKg: 0 }),
    board('boxA', 40, 100, 300, [0, 430, 0], { materialId: 'fichte', weightKg: 10 }),
    board('boxB', 40, 100, 300, [960, 430, 0], { materialId: 'fichte', weightKg: 10 })
  ]
  return run(boards)
}

test('4. control: the source over the part without support keeps the hint, with the chain and the cause', () => {
  const s = twoSources()
  assert.equal(s.results.get('ledge').status, 'unsupported')
  assert.deepEqual([s.results.get('boxB').loadPath.chain, s.results.get('boxB').loadPath.why], [['spreader', 'ledge'], 'nothing'])
})

// Today: the box that stands right over the post gets the same note, "its load goes via spreader → ledge and ends there":
// the note follows where the spreader hands load, not which share of it comes from which source.
test('4. the source whose share goes to the sound support does not inherit the hint of the other', { todo: 'open, S56: the load path is followed per part, not per share' }, () => {
  assert.equal(twoSources().results.get('boxA').loadPath, undefined)
})

// ── 5. Reactions against an oracle that does not come from the app ──────────────────────────────────────────────
// The oracle: a weightless rigid plate on supports that only press, by the lever law. Where it ends: the app's "line" is a
// strip 2 mm wide and its "point" a post 2 × 2 mm, and a load is a patch 2 × 2 mm; so the values agree to within what 1 mm
// of lever is worth, 0.5 N here, not to the last digit. The plate bends in the app; with supports that leave it
// determinate (two lines, three points) the reactions do not depend on that.

const KG = (N) => N / 9.81
const patch = (id, x, z, N) => ({ id, x: x - 1, z: z - 1, w: 2, d: 2, kg: KG(N) })
const plateOn = (supports, loads) => run([board('plate', 600, 18, 400, [0, 100, 0], { grainDirection: 'width', weightKg: 0, loadKg: 0, loads }), ...supports]).results.get('plate')
const lines = () => [board('lineL', 2, 100, 400, [99, 0, 0], { materialId: 'stahl' }), board('lineR', 2, 100, 400, [499, 0, 0], { materialId: 'stahl' })]
const points = () => [['A', 100, 50], ['B', 500, 50], ['C', 100, 350]].map(([id, x, z]) => board(id, 2, 100, 2, [x - 1, 0, z - 1], { materialId: 'stahl' }))
const N = (r, to) => r.reactions.filter((x) => x.to === to).reduce((s, x) => s + x.F, 0)
const near = (got, want, what, tol = 0.5) => assert.ok(Math.abs(got - want) < tol, `${what}: ${got.toFixed(3)} N, the lever law gives ${want}`)
/** The lever law for three points of which A and C share their x and A and B their z: [A, B, C] */
function threePoints([[xa, za], [xb], [, zc]], loads) {
  const F = loads.reduce((s, l) => s + l.N, 0)
  const B = (loads.reduce((s, l) => s + l.N * l.x, 0) - xa * F) / (xb - xa)
  const C = (loads.reduce((s, l) => s + l.N * l.z, 0) - za * F) / (zc - za)
  return [F - B - C, B, C]
}

test('5. two support lines at x 100 and 500: a load between them, over one of them, and two loads together', () => {
  const mid = plateOn(lines(), [patch('p', 300, 200, 196.2)])
  near(N(mid, 'lineL'), 98.1, 'left'); near(N(mid, 'lineR'), 98.1, 'right')
  assert.ok(Math.abs(mid.totalLoadN - 196.2) < 1e-6, 'the plate weighs nothing: only the load')
  const over = plateOn(lines(), [patch('p', 100, 200, 196.2)])
  near(N(over, 'lineL'), 196.2, 'left'); near(N(over, 'lineR'), 0, 'right')
  const p = plateOn(lines(), [patch('p', 200, 200, 196.2)]), q = plateOn(lines(), [patch('q', 400, 200, 98.1)])
  near(N(p, 'lineL'), 147.15, 'P alone, left'); near(N(p, 'lineR'), 49.05, 'P alone, right')
  near(N(q, 'lineL'), 24.525, 'Q alone, left'); near(N(q, 'lineR'), 73.575, 'Q alone, right')
  const both = plateOn(lines(), [patch('p', 200, 200, 196.2), patch('q', 400, 200, 98.1)])
  near(N(both, 'lineL'), 171.675, 'left'); near(N(both, 'lineR'), 122.625, 'right')
})

test('5. three support points A (100, 50), B (500, 50), C (100, 350) under P at (200, 125) and Q at (300, 110)', () => {
  const r = plateOn(points(), [patch('p', 200, 125, 196.2), patch('q', 300, 110, 98.1)])
  assert.equal(r.status === 'unsupported', false, `the plate is held: ${r.status} ${r.unsupported ?? ''}`)
  const loads = [{ x: 200, z: 125, N: 196.2 }, { x: 300, z: 110, N: 98.1 }]
  // the oracle's own numbers, from the lever law
  assert.deepEqual(threePoints([[100, 50], [500, 50], [100, 350]], loads).map((v) => Math.round(v * 100) / 100), [127.53, 98.1, 68.67])
  // the app: within 1 N of them (0.8 %): the plate, which bends, rests on the inner corner of each 2 mm post, 1 mm from the
  // ideal point each way …
  near(N(r, 'A'), 127.53, 'A', 1); near(N(r, 'B'), 98.1, 'B', 1); near(N(r, 'C'), 68.67, 'C', 1)
  // … and for those corners the lever law gives the app's values to a hundredth of a newton: this is where the oracle ends
  const [a, b, c] = threePoints([[101, 51], [499, 51], [101, 349]], loads)
  near(N(r, 'A'), a, 'A at the corners', 0.02); near(N(r, 'B'), b, 'B at the corners', 0.02); near(N(r, 'C'), c, 'C at the corners', 0.02)
})

// ── 6. Joints across air at parts without a rating ──────────────────────────────────────────────────────────────

test('6. joints across air whose parts are of an unknown material: the parts are not checked, and the air is still said', () => {
  const pair = (materialId) => run([
    board('unten', 400, 100, 300, [0, 0, 0], { materialId }), board('oben', 400, 100, 300, [0, 103, 0], { materialId }),
    board('daneben', 100, 100, 300, [403, 0, 0], { materialId })
  ], [joint('oben', 'unten'), joint('daneben', 'unten')])
  const unknown = pair('gibt-es-nicht')
  assert.equal(unknown.results.get('unten').status, 'notChecked')
  for (const [id, by] of [['oben', 'unten'], ['daneben', 'unten']]) {
    assert.deepEqual(unknown.results.get(id).air.map((a) => [a.kind, a.by, a.mm, a.jointType]), [['joint', by, 3, 'screw']], id)
  }
  assert.deepEqual(unknown.results.get('unten').air.map((a) => a.by).sort(), ['daneben', 'oben'])
  // control: a known material, the same findings
  const known = pair('multiplex-birke')
  assert.deepEqual(known.results.get('oben').air.map((a) => [a.kind, a.by, a.mm]), [['joint', 'unten', 3]])
  // …and in the assistant's context, for the parts that are not checked
  const ctx = serializeProjectContext({ id: 'p', name: 'Muster', displayUnit: 'mm', language: 'en', createdAt: '', updatedAt: '',
    assemblies: [{ id: 'a', name: 'Regal', visible: true, boards: [board('unten', 400, 100, 300, [0, 0, 0], { materialId: 'gibt-es-nicht' }), board('oben', 400, 100, 300, [0, 103, 0], { materialId: 'gibt-es-nicht' })], joints: [joint('oben', 'unten')] }] }, 'en', 0)
  assert.match(ctx, /joint of type screw across 3\.0 mm of air/)
})

// Today: an appliance placeholder gets no result row, and what is said of air is said on rows. A joint across air between
// two placeholders is said nowhere; between a placeholder and a rated part, on the rated part's row only.
test('6. a joint across air between two appliance placeholders is said, though neither gets a row', { todo: 'open, S57: air is reported on result rows only' }, () => {
  // two placeholders standing on the floor side by side, 3 mm apart, with a screw joint between them
  const body = (id, x) => board(id, 500, 300, 500, [x, 0, 0], { materialId: 'stahl', role: 'appliance', weightKg: 20 })
  const s = run([body('ofen', 0), body('spueler', 503)], [joint('spueler', 'ofen')])
  assert.equal(s.results.has('ofen') || s.results.has('spueler'), false, 'placeholders that stand get no row')
  const said = JSON.stringify([...s.results.values()].map((r) => r.air ?? [])) + JSON.stringify(s.contacts) + JSON.stringify(s.airWithoutRow ?? [])
  assert.match(said, /spueler|ofen/)
})

// ── 7. A joint without a place, joints without ids ──────────────────────────────────────────────────────────────

test('7. a joint without a usable position is dropped on loading, and the load report says so', () => {
  const raw = { id: 'p', name: 'Muster', displayUnit: 'mm', language: 'en', createdAt: '', updatedAt: '', assemblies: [{ id: 'a', name: 'Regal', visible: true,
    boards: [...sides(), shelf()], joints: [{ ...joint('fach', 'links'), position: undefined }, { ...joint('fach', 'rechts'), position: { x: 'links', y: 0, z: 0 } }] }] }
  const project = validateProject(structuredClone(raw))
  assert.equal(project.assemblies[0].joints.length, 0)
  const said = describeLoadChanges(raw, project).map((c) => formatLoadChange(c, 'en'))
  assert.equal(said.filter((line) => /joint/i.test(line)).length, 2, said.join(' | '))
})

test('7. the statics takes a joint by its two parts: no id, no position, another storage order or the parts swapped change nothing; a doubled joint is one connection', () => {
  const boards = [...sides(), shelf()]
  const bare = (a, b) => ({ type: 'screw', boardA: a, boardB: b, fasteners: screw() })
  const base = run(boards, [joint('fach', 'links'), joint('fach', 'rechts')], 20)
  const of = (s) => [...s.results.values()].map((r) => [r.boardId, r.status, Math.round(r.uMax * 1e6), r.reactions.map((x) => [x.to, Math.round(x.F * 1e3)])])
  for (const joints of [
    [bare('fach', 'links'), bare('fach', 'rechts')], [bare('fach', 'rechts'), bare('fach', 'links')], [bare('links', 'fach'), bare('rechts', 'fach')],
    [bare('fach', 'links'), bare('fach', 'links'), bare('fach', 'rechts'), bare('rechts', 'fach')]
  ]) assert.deepEqual(of(run(boards, joints, 20)), of(base))
  // a screw joint without its screw and without a position is reported at the part it joins, not at an invented point
  const s = run([...sides(), shelf(), board('deckel', 564, 18, 300, [18, 702, 0], { grainDirection: 'width' })],
    [bare('deckel', 'links'), bare('deckel', 'rechts'), { type: 'screw', boardA: 'fach', boardB: 'links', fasteners: [] }, { type: 'screw', boardA: 'fach', boardB: 'rechts', fasteners: [] }], 20)
  for (const c of s.contacts) {
    assert.equal(c.kind, 'screwless')
    assert.ok(c.at.y >= 340 && c.at.y <= 358, `the report sits at the shelf's end, y ${c.at.y}`)
  }
})
