// Guards the rule for air between boards in the statics (services/static-sim.ts): a gap of
// 0.5 mm or more is a support or a connection only when something explains it — a glued joint up to the glue bed (5 mm), or
// hardware on one of the two boards whose bridgesMm range holds the width. Then its width is
// shown (BoardStatic.gaps), no warning. Anything else is air (BoardStatic.air): it does not
// count, the board is solved without it, and a joint across air is reported (jointAir).
// It replaces the earlier rule (counted anyway, never rated ok), which hid the true state.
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
const { simulateStatics, jointAir, clearStaticCache } = await import('../../src/renderer/src/services/static-sim.ts')
const { bridgingHardware, cleanBridgesMm } = await import('../../src/renderer/src/data/hardware.ts')
const { validateProject } = await import('../../src/renderer/src/utils/validateProject.ts')
const { staticsInWords } = await import('../../src/renderer/src/services/chat.ts')

const board = (id, w, h, d, pos, extra = {}) => ({
  id, name: id, width: w, height: h, depth: d,
  position: { x: pos[0], y: pos[1], z: pos[2] }, rotation: { x: 0, y: 0, z: 0 },
  materialId: 'multiplex-birke', color: '#fff', ...extra
})
// a screw joint holds only with its screw entered (services/static-sim fastenedJoint): the screws are given
const SCREWS = [{ id: 'screw', type: 'wood_screw', diameter: 4, length: 40, quantity: 4, headType: 'countersunk', material: 'steel' }]
const joint = (a, b, type = 'screw') => ({ id: `${a}-${b}`, type, boardA: a, boardB: b, position: { x: 0, y: 0, z: 0 }, fasteners: type === 'screw' ? SCREWS : [] })
/** A beam on two posts; the posts end `gap` mm below it. */
const frame = (gap) => [
  board('postL', 56, 700 - gap, 36, [0, 0, 0], { materialId: 'fichte' }),
  board('postR', 56, 700 - gap, 36, [944, 0, 0], { materialId: 'fichte' }),
  board('beam', 1000, 56, 36, [0, 700, 0], { materialId: 'fichte' })
]
const run = (boards, opts = {}) => { clearStaticCache(); return simulateStatics(boards, { payloadKg: 0, ...opts }) }
const handed = (r, to) => r.reactions.filter((x) => x.to === to).reduce((s, x) => s + x.F, 0)
const runner = (range) => [{ id: 'runner', name: 'Vollauszug', nameEn: 'Runner', category: 'slides', unitPrice: 9, ...(range ? { bridgesMm: range } : {}) }]

test('posts that touch the beam carry it without a remark', () => {
  const r = run(frame(0)).results.get('beam')
  assert.equal(r.gaps, undefined)
  assert.equal(r.air, undefined)
  assert.equal(r.status, 'ok')
})

test('half a millimetre is rounding: the posts still touch', () => {
  const r = run(frame(0.4)).results.get('beam')
  assert.equal(r.air, undefined)
  assert.equal(r.status, 'ok')
})

test('posts 4 mm short do not carry the beam: air, shown with its width, and the beam has no support', () => {
  const r = run(frame(4)).results.get('beam')
  assert.deepEqual(r.air.map((a) => [a.kind, a.mm, a.by]).sort(), [['below', 4, 'postL'], ['below', 4, 'postR']])
  assert.equal(r.gaps, undefined)
  assert.equal(r.status, 'unsupported', 'the true state, not a yellow "maybe"')
  // where: between the post top (696) and the beam bottom (700)
  assert.ok(Math.abs(r.air[0].at.y - 698) < 1e-6)
  assert.equal(jointAir(r), null, 'no joint claims to bridge it')
})

test('a glued joint fills a gap up to the glue bed (5 mm): it carries, its width is shown, no warning', () => {
  const glued = [joint('beam', 'postL', 'glued'), joint('beam', 'postR', 'glued')]
  const r = run(frame(3), { joints: glued }).results.get('beam')
  assert.equal(r.air, undefined)
  assert.deepEqual(r.gaps.map((g) => [g.mm, g.because]).sort(), [[3, 'glued'], [3, 'glued']])
  assert.equal(r.status, 'ok')
  // beyond the glue bed it is air, and the glued joint across it is reported
  const wide = run(frame(6), { joints: glued }).results.get('beam')
  assert.equal(wide.status, 'unsupported')
  assert.deepEqual(wide.air.map((a) => [a.kind, a.mm, a.jointType]).sort(), [['joint', 6, 'glued'], ['joint', 6, 'glued']])
  // a screw explains nothing: 3 mm of air under a screwed beam carries nothing either
  const screwed = run(frame(3), { joints: [joint('beam', 'postL'), joint('beam', 'postR')] }).results.get('beam')
  assert.equal(screwed.status, 'unsupported')
  assert.equal(jointAir(screwed).jointType, 'screw')
  assert.equal(jointAir(screwed).mm, 3)
})

test('an end against a board across air is no support: the shelf rests on the other end only', () => {
  const boards = [
    board('left', 18, 720, 300, [0, 0, 0]),
    board('right', 18, 720, 300, [586, 0, 0]),
    board('shelf', 564, 19, 300, [18, 400, 0])   // 4 mm short of the right panel
  ]
  const r = run(boards, { payloadKg: 5 }).results.get('shelf')
  assert.deepEqual(r.air.map((a) => [a.kind, a.mm, a.by]), [['end', 4, 'right']])
  assert.equal(handed(r, 'right'), 0, 'nothing goes into the panel it does not touch')
  assert.notEqual(r.status, 'ok')
})

test('a drawer side on a runner: only hardware that says it bridges 12.7 mm explains the gap', () => {
  const side = board('side', 18, 720, 500, [0, 0, 0])
  const drawer = board('drawerSide', 12, 150, 450, [30.7, 100, 0], { hardware: [{ hardwareId: 'runner', quantity: 1 }] })
  const joints = [joint('side', 'drawerSide')]
  // the runner with its range: the screwed joint holds across the 12.7 mm, shown, no remark
  const ok = run([side, drawer], { joints, customHardware: runner([12.5, 13]) }).results.get('drawerSide')
  assert.equal(ok.air, undefined)
  const g = ok.gaps.find((x) => x.kind === 'joint')
  assert.equal(g.because, 'hardware')
  assert.equal(g.hardwareId, 'runner')
  assert.equal(Math.round(g.mm * 10) / 10, 12.7)
  assert.equal(jointAir(ok), null)
  // a slide without a range (or with one that does not hold 12.7 mm) explains nothing: a
  // screw across 12.7 mm of air is reported and does not connect
  for (const hw of [runner(undefined), runner([10, 12])]) {
    const r = run([side, drawer], { joints, customHardware: hw }).results.get('drawerSide')
    assert.equal(r.gaps, undefined)
    assert.equal(jointAir(r).jointType, 'screw')
    assert.equal(Math.round(jointAir(r).mm * 10) / 10, 12.7)
    assert.equal(r.status, 'unsupported')
  }
  // without the hardware on either board, nothing explains it either
  const bare = run([side, { ...drawer, hardware: [] }], { joints, customHardware: runner([12.5, 13]) }).results.get('drawerSide')
  assert.equal(jointAir(bare).mm > 12, true)
})

test('a joint between boards far apart is reported, not silently dropped (the 15 mm allowance is gone)', () => {
  const a = board('a', 18, 720, 300, [0, 0, 0])
  const b = board('b', 18, 720, 300, [118, 0, 0])   // 100 mm of air between them
  const sim = run([a, b], { joints: [joint('a', 'b', 'dowel')] })
  for (const id of ['a', 'b']) {
    const r = sim.results.get(id)
    assert.equal(jointAir(r).jointType, 'dowel')
    assert.equal(jointAir(r).mm, 100)
  }
})

test('the range a hardware item bridges: one helper, cleaned on load and in the store', () => {
  const hw = runner([12.5, 13])
  const b = { hardware: [{ hardwareId: 'runner', quantity: 2 }] }
  assert.equal(bridgingHardware(b, 12.7, { customHardware: hw }), 'runner')
  assert.equal(bridgingHardware(b, 12.5, { customHardware: hw }), 'runner', 'inclusive')
  assert.equal(bridgingHardware(b, 13, { customHardware: hw }), 'runner', 'inclusive at the top too')
  assert.equal(bridgingHardware(b, 13.2, { customHardware: hw }), undefined)
  assert.equal(bridgingHardware({ hardware: [{ hardwareId: 'runner', quantity: 0 }] }, 12.7, { customHardware: hw }), undefined, 'none fitted')
  // a catalogue item has no range of its own; the project gives it one (Project.hardwareBridges)
  const pin = { hardware: [{ hardwareId: 'shelf-pin-5mm', quantity: 4 }] }
  assert.equal(bridgingHardware(pin, 1, {}), undefined)
  assert.equal(bridgingHardware(pin, 1, { hardwareBridges: { 'shelf-pin-5mm': [0, 3] } }), 'shelf-pin-5mm')
  assert.deepEqual(cleanBridgesMm([13, 12.5]), [12.5, 13], 'sorted')
  for (const bad of [[-1, 2], [1, 500], ['12', 13], [12], null, 'x', [NaN, 1]]) assert.equal(cleanBridgesMm(bad), undefined, String(bad))
  const p = validateProject({
    id: 'p', name: 'p', assemblies: [],
    customHardware: [{ id: 'h1', name: 'A', category: 'slides', unitPrice: 1, bridgesMm: [13, 12.5] }, { id: 'h2', name: 'B', category: 'slides', unitPrice: 1, bridgesMm: [1, 'x'] }]
  })
  assert.deepEqual(p.customHardware[0].bridgesMm, [12.5, 13])
  assert.equal('bridgesMm' in p.customHardware[1], false, 'an unusable range is dropped')
  const q = validateProject({ id: 'p', name: 'p', assemblies: [], hardwareBridges: { 'shelf-pin-5mm': [3, 0], bad: [1, 'x'], also: 7 } })
  assert.deepEqual(q.hardwareBridges, { 'shelf-pin-5mm': [0, 3] })
  assert.equal(validateProject({ id: 'p', name: 'p', assemblies: [], hardwareBridges: { bad: null } }).hardwareBridges, undefined)
  assert.equal(validateProject({ id: 'p', name: 'p', assemblies: [], hardwareBridges: [[1, 2]] }).hardwareBridges, undefined, 'a list is no map')
})

test('the AI is told about air: why a part has no support, and a joint that connects nothing', () => {
  const project = (boards, joints = []) => ({
    id: 'p', name: 'p', displayUnit: 'mm', language: 'de', createdAt: '', updatedAt: '',
    // numbered parts: the AI names them by their label, as every list does
    assemblies: [{ id: 'a', name: 'Rahmen', shortName: 'Rahmen', visible: true, joints, boards: boards.map((b, i) => ({ ...b, partNo: i + 1 })) }]
  })
  const ctx = staticsInWords(project(frame(4)), 'de')
  assert.match(ctx, /"Rahmen \d+ beam": kein ausreichendes Auflager[^\n]*Luft 4\.0 mm zu "Rahmen \d+ postL", kein Auflager/)
  const side = board('side', 18, 720, 500, [0, 0, 0])
  const drawer = board('drawerSide', 12, 150, 450, [30.7, 100, 0])
  const ctx2 = staticsInWords(project([side, drawer], [joint('side', 'drawerSide')]), 'de')
  assert.match(ctx2, /Verbindung vom Typ screw über 12\.7 mm Luft zu "Rahmen \d+ (side|drawerSide)" – verbindet nicht/)
})

test('a top on an elastic bed rests on it across the bed and is unsure; the bed holds nothing down and braces nothing', () => {
  // a slate top laid on a cork bed 3 mm thick on two posts: entered as 'bed', not as 'glued'
  const top = board('top', 1000, 30, 36, [0, 700, 0], { materialId: 'schiefer' })
  const posts = frame(3).slice(0, 2)
  const bedded = run([...posts, top], { joints: [joint('top', 'postL', 'bed'), joint('top', 'postR', 'bed')], payloadKg: 10 }).results
  const r = bedded.get('top')
  assert.notEqual(r.status, 'unsupported', 'it rests on the posts across the bed')
  assert.deepEqual(r.gaps.map((g) => [g.by, g.kind, g.because]).sort(), [['postL', 'below', 'bed'], ['postR', 'below', 'bed']])
  assert.deepEqual(r.unsure.map((u) => [u.reason, u.withId]), [['bett', 'postL'], ['bett', 'postR']])
  assert.equal(r.field.held.some((v) => v === 2), false, 'no joint holds it: it rests')
  // glued it is a connection: no remark about a bed, and its supports are joints
  const glued = run([...posts, top], { joints: [joint('top', 'postL', 'glued'), joint('top', 'postR', 'glued')], payloadKg: 10 }).results.get('top')
  assert.equal(glued.unsure, undefined)
  assert.ok(glued.field.held.some((v) => v === 2))
  // beyond the bed (5 mm) it is air, as with glue
  assert.equal(run([...frame(6).slice(0, 2), { ...top, position: { x: 0, y: 700, z: 0 } }], { joints: [joint('top', 'postL', 'bed'), joint('top', 'postR', 'bed')] }).results.get('top').status, 'unsupported')
  // a bed holds no end: a top whose ends only meet the posts on a bed has no support
  const between = run([board('pL', 56, 760, 36, [0, 0, 0], { materialId: 'fichte' }), board('pR', 56, 760, 36, [1056, 0, 0], { materialId: 'fichte' }), board('slab', 1000, 30, 36, [56, 700, 0], { materialId: 'schiefer' })],
    { joints: [joint('slab', 'pL', 'bed'), joint('slab', 'pR', 'bed')] })
  assert.equal(between.results.get('slab').status, 'unsupported')
  assert.deepEqual(between.contacts.map((c) => [c.kind, c.class, c.why.code]), [['bed', 'movable', 'bed'], ['bed', 'movable', 'bed']])
})

test('glue explains only the gap of the glued pair, and only up to the glue bed', () => {
  // the beam is glued to postL only: postR's 3 mm stays air
  const r = run(frame(3), { joints: [joint('beam', 'postL', 'glued'), joint('beam', 'postR')] }).results.get('beam')
  assert.deepEqual(r.gaps.map((g) => [g.by, g.because]), [['postL', 'glued']])
  assert.deepEqual(r.air.map((a) => [a.by, a.kind, a.jointType]), [['postR', 'joint', 'screw']])
  // a glued joint between other boards explains nothing here
  const other = [...frame(3), board('x', 100, 18, 36, [2000, 0, 0]), board('y', 100, 18, 36, [2000, 18, 0])]
  const r2 = run(other, { joints: [joint('x', 'y', 'glued')] }).results.get('beam')
  assert.equal(r2.status, 'unsupported')
  // 5.5 mm is beyond the glue bed
  const wide = run(frame(5.5), { joints: [joint('beam', 'postL', 'glued'), joint('beam', 'postR', 'glued')] }).results.get('beam')
  assert.equal(wide.status, 'unsupported')
})

test('a joint replaces the contact of its pair: one note per pair, not two', () => {
  const r = run(frame(3), { joints: [joint('beam', 'postL'), joint('beam', 'postR')] }).results.get('beam')
  assert.deepEqual(r.air.map((a) => [a.by, a.kind]).sort(), [['postL', 'joint'], ['postR', 'joint']])
})

test('hardware on either board of a joint explains the gap', () => {
  const side = board('side', 18, 720, 500, [0, 0, 0], { hardware: [{ hardwareId: 'runner', quantity: 1 }] })
  const drawer = board('drawerSide', 12, 150, 450, [30.7, 100, 0])
  for (const joints of [[joint('side', 'drawerSide')], [joint('drawerSide', 'side')]]) {
    const r = run([side, drawer], { joints, customHardware: runner([12.5, 13]) }).results.get('drawerSide')
    assert.equal(r.air, undefined)
    assert.equal(r.gaps[0].hardwareId, 'runner')
  }
})

test('the limits hold against float noise in the positions (0.5 mm, 5 mm glue bed)', () => {
  // carcass top at 720.3 + 18.4 = 738.7 (in floats 738.6999…), a top 5.0 mm above on a glued bed
  const carcass = board('carcass', 600, 720.3, 600, [0, 0, 0])
  const base = board('base', 600, 18.4, 600, [0, 720.3, 0])
  const top = board('top', 600, 20, 600, [0, 743.7, 0], { materialId: 'fichte' })   // 743.7 − 738.6999… = 5.0000000000001
  const r = run([carcass, base, top], { joints: [joint('top', 'base', 'glued')] }).results.get('top')
  assert.equal(r.air, undefined, String(top.position.y - (base.position.y + base.height)))
  assert.equal(r.gaps[0].because, 'glued')
  // exactly 0.5 mm in floats is still touching
  const shelf = board('shelf', 600, 18, 600, [0, 739.2, 0])   // 739.2 − 738.6999… = 0.5000000000001
  const r2 = run([carcass, base, shelf]).results.get('shelf')
  assert.equal(r2.air, undefined)
  assert.equal(r2.status, 'ok')
})

test('catalogue shelf pins explain an end gap once the project gives them a range', () => {
  const pins = { hardware: [{ hardwareId: 'shelf-pin-5mm', quantity: 4 }] }
  const boards = [
    board('left', 18, 720, 300, [0, 0, 0]),
    board('right', 18, 720, 300, [584, 0, 0]),
    board('shelf', 564, 19, 300, [19, 400, 0], pins)   // 1 mm short at each end
  ]
  const without = run(boards, { payloadKg: 10 }).results.get('shelf')
  assert.equal(without.status, 'unsupported')
  assert.deepEqual(without.air.map((a) => [a.kind, a.mm]).sort(), [['end', 1], ['end', 1]])
  const withRange = run(boards, { payloadKg: 10, hardwareBridges: { 'shelf-pin-5mm': [0, 3] } }).results.get('shelf')
  assert.equal(withRange.air, undefined)
  assert.notEqual(withRange.status, 'unsupported')
  assert.deepEqual(withRange.gaps.map((g) => [g.kind, g.hardwareId]), [['end', 'shelf-pin-5mm'], ['end', 'shelf-pin-5mm']])
})

test('an appliance resting only on air does not lose its weight silently: it is without support', () => {
  const shelf = board('shelf', 600, 18, 560, [0, 400, 0])
  const sides = [board('l', 18, 900, 560, [-18, 0, 0]), board('r', 18, 900, 560, [600, 0, 0])]
  const oven = board('oven', 590, 590, 540, [2, 420, 0], { materialId: 'stahl', role: 'appliance', weightKg: 35 })   // 2 mm above the shelf
  const sim = run([...sides, shelf, oven], { payloadKg: 0 })
  const r = sim.results.get('oven')
  assert.equal(r.status, 'unsupported')
  assert.deepEqual(r.air.map((a) => [a.kind, a.mm, a.by]), [['below', 2, 'shelf']])
  // an appliance standing on it is not rated and hands its weight on, as before; its row says so (decision 0411)
  const on = run([...sides, shelf, { ...oven, position: { x: 2, y: 418, z: 0 } }], { payloadKg: 0 })
  assert.equal(on.results.get('oven').appliance, true)
  assert.equal(on.results.get('oven').status, 'ok')
  assert.ok(on.results.get('shelf').totalLoadN > r.totalLoadN * 0 + 300, 'the shelf carries the oven')
})

test('a glue bed of 4 mm carries a rail on edge too (the joint acts on the rail, not in the air)', () => {
  const posts = [board('pL', 56, 696, 36, [0, 0, 0], { materialId: 'fichte' }), board('pR', 56, 696, 36, [944, 0, 0], { materialId: 'fichte' })]
  const rail = board('rail', 1000, 56, 36, [0, 700, 0], { materialId: 'fichte' })   // on edge: 56 high, 36 deep
  const r = run([...posts, rail], { joints: [joint('rail', 'pL', 'glued'), joint('rail', 'pR', 'glued')] }).results.get('rail')
  assert.notEqual(r.status, 'unsupported')
  assert.equal(r.gaps.length, 2)
})

test('levelling shims with a range explain a gap up to 5 mm, also to the floor', () => {
  const shims = { hardware: [{ hardwareId: 'shim', quantity: 4 }] }
  const hw = [{ id: 'shim', name: 'Unterlegplättchen', nameEn: 'Shims', category: 'other', unitPrice: 0.4, bridgesMm: [1, 5] }]
  const base = board('base', 600, 100, 560, [0, 0, 0])
  const box = board('box', 600, 18, 560, [0, 103, 0], shims)   // 3 mm above the base
  const r = run([base, box], { customHardware: hw }).results.get('box')
  assert.notEqual(r.status, 'unsupported')
  assert.equal(r.gaps[0].mm, 3)
  const onFloor = run([board('plinth', 600, 100, 60, [0, 3, 0], shims)], { customHardware: hw }).results.get('plinth')
  assert.notEqual(onFloor.status, 'unsupported')
  assert.deepEqual(onFloor.gaps.map((g) => [g.kind, g.mm, g.by]), [['floor', 3, null]])
  // without the shims' range the 3 mm are air
  const bare = run([base, { ...box, hardware: [] }], { customHardware: hw }).results.get('box')
  assert.equal(bare.status, 'unsupported')
  assert.deepEqual(bare.air.map((a) => [a.kind, a.mm]), [['below', 3]])
})

test('a range has no direction: a runner beside a drawer side does not make it rest on what is 12.7 mm below or above', () => {
  const hw = runner([12.5, 13])
  const onRunner = { hardware: [{ hardwareId: 'runner', quantity: 1 }] }
  // a drawer side 12.7 mm above the carcass bottom, and 12.7 mm above the floor
  const bottom = board('bottom', 600, 18, 500, [0, 0, 0])
  const side = board('side', 12, 150, 450, [100, 30.7, 0], onRunner)
  const r = run([bottom, side], { customHardware: hw }).results.get('side')
  assert.equal(r.gaps, undefined)
  assert.equal(r.status, 'unsupported')
  const above = run([board('side', 12, 150, 450, [100, 12.7, 0], onRunner)], { customHardware: hw }).results.get('side')
  assert.equal(above.gaps, undefined, 'no stand on the floor across 12.7 mm')
  // a rail 12.7 mm above the drawer side does not rest on it
  const rail = board('rail', 600, 20, 40, [0, 30.7 + 150 + 12.7, 0])
  const r2 = run([bottom, side, rail], { customHardware: hw }).results.get('rail')
  assert.ok(!(r2.gaps ?? []).some((g) => g.by === 'side'))
})

test('an appliance above everything has no support, with the air below it when it is near (the cache keeps them apart)', () => {
  const sides = [board('l', 18, 900, 560, [-18, 0, 0]), board('r', 18, 900, 560, [600, 0, 0])]
  const oven = board('oven', 590, 590, 540, [2, 420, 0], { materialId: 'stahl', role: 'appliance', weightKg: 35 })
  // the shelf is screwed to the sides (an end face that only touches holds nothing)
  const joints = ['l', 'r'].map((id) => ({ id: `shelf-${id}`, type: 'screw', boardA: 'shelf', boardB: id, position: { x: 0, y: 0, z: 0 }, fasteners: SCREWS }))
  clearStaticCache()
  const far = simulateStatics([...sides, board('shelf', 600, 18, 560, [0, 390, 0]), oven], { payloadKg: 0, joints })   // 12 mm below
  // floating far above everything it is no silent weight in the balance: it has no support
  assert.equal(far.results.get('oven')?.status, 'unsupported')
  assert.equal(far.results.get('oven').air, undefined)
  assert.equal(far.unsupported, 1)
  const near = simulateStatics([...sides, board('shelf', 600, 18, 560, [0, 400, 0]), oven], { payloadKg: 0, joints })   // 2 mm below, cache kept
  assert.equal(near.results.get('oven')?.status, 'unsupported')
  assert.deepEqual(near.results.get('oven').air.map((a) => a.mm), [2])
  assert.equal(near.unsupported, 1)
})

test('a runner on a board: no end contact across 12.7 mm, but its runner pair carries it across the gap it bridges', () => {
  // a drawer bottom with its runner, 12.7 mm from each carcass side, no joints. An end across 12.7 mm of air is still no
  // contact; since decision 0121 the runner pair binds the bottom to both sides across the gap the runner bridges and
  // carries it there (before, it was unsupported: a runner was no support, decision 0052)
  const boards = [
    board('wallL', 19, 700, 540, [0, 0, 0]),
    board('wallR', 19, 700, 540, [582.4, 0, 0]),
    board('bottom', 538, 12, 500, [31.7, 105, 20], { hardware: [{ hardwareId: 'runner', quantity: 1 }] })
  ]
  const r = run(boards, { customHardware: runner([12.5, 13]) }).results.get('bottom')
  assert.notEqual(r.status, 'unsupported')
  assert.equal(r.air, undefined)
  assert.deepEqual(r.gaps.map((g) => [g.by, Math.round(g.mm * 10) / 10, g.because, g.hardwareId]), [['wallL', 12.7, 'hardware', 'runner'], ['wallR', 12.7, 'hardware', 'runner']])
  assert.deepEqual([r.runner.state, r.runner.sides], ['carried', [['wallL'], ['wallR']]])
  // a range that does not hold the 12.7 mm binds nothing: the bottom is not carried, and says why
  const far = run(boards, { customHardware: runner([1, 5]) }).results.get('bottom')
  assert.equal(far.status, 'unsupported')
  assert.equal(far.gaps, undefined)
  assert.deepEqual([far.runner.state, far.runner.sides], ['noSide', [null, null]])
})
