// Guards which contacts are supports (services/static-sim.ts, as a structural engineer and a cabinetmaker
// treat them): a board lying on another rests on it; an end face that only touches holds
// nothing unless a joint, shelf pins or a groove holds it; a butt joint without fasteners only presses across
// its seam. Every end contact that is no support is reported (BoardStatic.unproven) with what would make it one,
// one report per contact (StaticSimulation.contacts) with what it means.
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
const { simulateStatics, fastenedJoint } = await import('../../src/renderer/src/services/static-sim.ts')

const board = (id, w, h, d, pos, extra = {}) => ({
  id, name: id, width: w, height: h, depth: d,
  position: { x: pos[0], y: pos[1], z: pos[2] }, rotation: { x: 0, y: 0, z: 0 },
  materialId: 'spanplatte', color: '#fff', ...extra
})
const fastener = (type) => ({ id: type, type, diameter: 4, length: 40, quantity: 2, headType: 'countersunk' })
// a screw joint holds only with its screw entered (services/static-sim fastenedJoint): the screws are given
const SCREWS = [{ id: 'screw', type: 'wood_screw', diameter: 4, length: 40, quantity: 4, headType: 'countersunk', material: 'steel' }]
const joint = (a, b, type = 'screw', fasteners = type === 'screw' ? SCREWS : []) => ({ id: `${a}-${b}`, type, boardA: a, boardB: b, position: { x: 0, y: 0, z: 0 }, fasteners })
const run = (boards, joints = []) => simulateStatics(boards, { payloadKg: 20, joints })
const PINS = { hardware: [{ hardwareId: 'shelf-pin-5mm', quantity: 4 }] }
const MX = { materialId: 'multiplex-birke' }
// birch plywood differs along and across its face grain (data/materials): the sides are cut with the grain upright,
// the shelf with it along its length, as a cabinet is built (without, the check rates a part only where both ways agree)
const sides = [board('left', 18, 720, 300, [0, 0, 0], { ...MX, grainDirection: 'height' }), board('right', 18, 720, 300, [582, 0, 0], { ...MX, grainDirection: 'height' })]
const shelf = (extra = {}, x = 18, w = 564) => board('shelf', w, 19, 300, [x, 400, 0], { ...MX, grainDirection: 'width', ...extra })
const kinds = (r) => (r.unproven ?? []).map((u) => [u.by, u.kind])

test('an end face that only touches is no support: the shelf falls, both ends are reported', () => {
  const sim = run([...sides, shelf()])
  const r = sim.results.get('shelf')
  assert.equal(r.status, 'unsupported')
  assert.deepEqual(kinds(r), [['left', 'end'], ['right', 'end']])
  assert.deepEqual(r.reactions, [])
  // two contacts, each needed: with a connection the shelf would be carried
  assert.equal(sim.unprovenCount, 2)
  assert.deepEqual(sim.contacts.map((c) => [c.a, c.b, c.class, c.why.code, c.why.with]), [['shelf', 'left', 'unproven', 'joinHelps', 'ok'], ['shelf', 'right', 'unproven', 'joinHelps', 'ok']])
  assert.deepEqual(sim.contactCounts, { problem: 0, unproven: 2, unknown: 0, movable: 0, harmless: 0 })
  // the sides carry nothing of it
  assert.equal(sim.results.get('left').reactions.reduce((s, x) => s + x.F, 0) < 0.2 * 9.81 * 20, true)
})

test('held ends are supports and nothing is reported: shelf pins, a groove, a screw, a butt joint with fasteners', () => {
  const cases = {
    pins: run([...sides, shelf(PINS)]),
    // 6 mm into each side, in the grooves of dado joints with the sides as hosts (utils/machining jointGroove)
    groove: run([...sides, shelf({}, 12, 576)], [joint('left', 'shelf', 'dado'), joint('right', 'shelf', 'dado')]),
    screw: run([...sides, shelf()], [joint('shelf', 'left', 'screw', [fastener('wood_screw')]), joint('shelf', 'right', 'screw', [fastener('wood_screw')])]),
    dowel: run([...sides, shelf()], [joint('shelf', 'left', 'dowel'), joint('shelf', 'right', 'dowel')]),
    bracket: run([...sides, shelf()], [joint('shelf', 'left', 'butt', [fastener('angle_bracket')]), joint('shelf', 'right', 'butt', [fastener('angle_bracket')])])
  }
  for (const [name, sim] of Object.entries(cases)) {
    const r = sim.results.get('shelf')
    assert.equal(r.status, 'ok', name)
    assert.equal(r.unproven, undefined, name)
    assert.deepEqual([...new Set(r.reactions.map((x) => x.to))].sort(), ['left', 'right'], name)
    assert.equal(sim.unprovenCount, 0, name)
  }
})

test('a butt joint without fasteners is no connection: it is reported as such', () => {
  const r = run([...sides, shelf()], [joint('shelf', 'left', 'butt'), joint('shelf', 'right', 'miter')]).results.get('shelf')
  assert.equal(r.status, 'unsupported')
  assert.deepEqual(kinds(r), [['left', 'butt'], ['right', 'butt']])
  assert.equal(fastenedJoint({ type: 'butt', fasteners: [] }), false)
  assert.equal(fastenedJoint({ type: 'butt', fasteners: [fastener('nail')] }), true)
  for (const type of ['dado', 'dowel', 'glued', 'rabbet', 'dovetail', 'biscuit', 'lap']) assert.equal(fastenedJoint({ type, fasteners: [] }), true, type)
  // a screw joint holds only with its screw entered; a joint without a type counts as a butt joint
  for (const type of ['screw', 'pocket_screw', undefined]) {
    assert.equal(fastenedJoint({ type, fasteners: [] }), false, String(type))
    assert.equal(fastenedJoint({ type, fasteners: [fastener('wood_screw')] }), true, String(type))
  }
})

test('all joints of a pair count together, whatever their order in the file', () => {
  // a butt joint without fasteners and a screwed one between the same boards: the screwed one holds, in either order
  const loose = joint('shelf', 'left', 'butt'), held = joint('left', 'shelf', 'screw')
  for (const order of [[loose, held], [held, loose]]) {
    const sim = run([...sides, shelf()], [...order, joint('shelf', 'right')])
    assert.equal(sim.results.get('shelf').status, 'ok')
    assert.equal(sim.results.get('shelf').unproven, undefined)
    assert.equal(sim.contacts.length, 0, 'nothing to report: the pair is held')
  }
  // two joints of a pair that hold neither: one report, named the same in either order
  const a = run([...sides, shelf()], [joint('shelf', 'left', 'butt'), joint('shelf', 'left', 'screw', []), joint('shelf', 'right')])
  const b = run([...sides, shelf()], [joint('shelf', 'left', 'screw', []), joint('shelf', 'left', 'butt'), joint('shelf', 'right')])
  assert.deepEqual(a.contacts.map((c) => [c.a, c.b, c.kind]), [['shelf', 'left', 'screwless']])
  assert.deepEqual(b.contacts, a.contacts)
})

test('a dado or rabbet joint holds only where the board reaches into the other', () => {
  // drawn as a dado but the shelf only touches the side panels: no groove holds it
  const touching = run([...sides, shelf()], [joint('shelf', 'left', 'dado'), joint('shelf', 'right', 'dado')])
  assert.equal(touching.results.get('shelf').status, 'unsupported')
  assert.deepEqual(kinds(touching.results.get('shelf')), [['left', 'dado'], ['right', 'dado']])
  // 6 mm into each side it holds, in the groove the joint asks of its host (boardA, the side: utils/machining jointGroove);
  // with a screw it holds also when it only touches
  assert.equal(run([...sides, shelf({}, 12, 576)], [joint('left', 'shelf', 'dado'), joint('right', 'shelf', 'dado')]).results.get('shelf').status, 'ok')
  const screwed = [joint('shelf', 'left', 'dado', [fastener('wood_screw')]), joint('shelf', 'right', 'dado', [fastener('wood_screw')])]
  assert.equal(run([...sides, shelf()], screwed).results.get('shelf').status, 'ok')
})

test('one groove depth: the statics reads the groove the outputs cut, and an end in a side without a groove holds nothing', () => {
  // the shelf as the joint's host: the groove would go through the shelf, the cut list says so, and it holds nothing
  const wrongHost = run([...sides, shelf({}, 12, 576)], [joint('shelf', 'left', 'dado'), joint('shelf', 'right', 'dado')])
  assert.equal(wrongHost.results.get('shelf').status, 'unsupported')
  assert.deepEqual(kinds(wrongHost.results.get('shelf')), [['left', 'grooveFault'], ['right', 'grooveFault']])
  // 6 mm into each side with no dado or rabbet drawn: the workshop output has no groove there (decision 0090)
  const noJoint = run([...sides, shelf({}, 12, 576)])
  assert.equal(noJoint.results.get('shelf').status, 'unsupported')
  assert.deepEqual(kinds(noJoint.results.get('shelf')), [['left', 'overlap'], ['right', 'overlap']])
  assert.ok(noJoint.contacts.every((c) => c.class === 'unproven' && c.remedies.some((r) => r.remedy === 'dado' && r.fits)))
  // a groove deeper than the 25 mm the statics looked for before: 30 mm into 40 mm posts, held by the dado's groove
  const posts = [board('left', 40, 720, 300, [0, 0, 0], { ...MX, grainDirection: 'height' }), board('right', 40, 720, 300, [600, 0, 0], { ...MX, grainDirection: 'height' })]
  const deep = board('shelf', 620, 19, 300, [10, 400, 0], { ...MX, grainDirection: 'width' })
  const held = run([...posts, deep], [joint('left', 'shelf', 'dado'), joint('right', 'shelf', 'dado')]).results.get('shelf')
  assert.equal(held.status, 'ok')
  assert.deepEqual([...new Set(held.reactions.map((x) => x.to))].sort(), ['left', 'right'])
})

test('a shelf laid in loose on purpose: no support at its ends, and what carries it is pins, a cleat or a groove, never a screw', () => {
  const sim = run([...sides, shelf()], [joint('shelf', 'left', 'loose'), joint('shelf', 'right', 'loose')])
  assert.equal(sim.results.get('shelf').status, 'unsupported')
  assert.deepEqual(kinds(sim.results.get('shelf')), [['left', 'loose'], ['right', 'loose']])
  for (const c of sim.contacts) {
    assert.deepEqual([c.kind, c.class, c.why.code, c.why.board], ['loose', 'movable', 'loose', 'shelf'])
    assert.deepEqual(c.remedies.map((x) => x.remedy), ['pins', 'cleat', 'dado'].filter((r) => c.remedies.some((x) => x.remedy === r)))
    assert.equal(c.remedies.some((x) => ['screw', 'bracket', 'dowel'].includes(x.remedy)), false)
  }
  // on shelf pins it is carried, and nothing is reported
  const pinned = run([...sides, shelf(PINS)], [joint('shelf', 'left', 'loose'), joint('shelf', 'right', 'loose')])
  assert.equal(pinned.results.get('shelf').status, 'ok')
  assert.equal(pinned.contacts.length, 0)
  // loose and bed joints are no connection, whatever is entered as fastener
  assert.equal(fastenedJoint({ type: 'loose', fasteners: [fastener('wood_screw')] }), false)
  assert.equal(fastenedJoint({ type: 'bed', fasteners: [] }), false)
})

test('a board lying on something rests on it, joint or not: a shelf on two cleats', () => {
  const cleats = [board('cleatL', 20, 20, 300, [18, 380, 0], { materialId: 'fichte' }), board('cleatR', 20, 20, 300, [562, 380, 0], { materialId: 'fichte' })]
  const sim = run([...sides, ...cleats, shelf()], [joint('cleatL', 'left'), joint('cleatR', 'right')])
  const r = sim.results.get('shelf')
  assert.equal(r.status, 'ok')
  assert.deepEqual([...new Set(r.reactions.map((x) => x.to))].sort(), ['cleatL', 'cleatR'])
  // its end faces still only touch the sides: reported, but the board is carried by what it lies on
  assert.deepEqual(kinds(r), [['left', 'end'], ['right', 'end']])
})

test('one end held, the other only touching: the touching end is reported, the board hangs on the held one', () => {
  const r = run([...sides, shelf()], [joint('shelf', 'left')]).results.get('shelf')
  assert.deepEqual(kinds(r), [['right', 'end']])
  assert.deepEqual([...new Set(r.reactions.map((x) => x.to))], ['left'])
})

test('shelf pins hold only in a standing board: two halves on pins do not hold each other at their seam', () => {
  const halves = [board('A', 282, 19, 300, [18, 400, 0], { ...MX, ...PINS }), board('B', 282, 19, 300, [300, 400, 0], { ...MX, ...PINS })]
  const sim = run([...sides, ...halves])
  for (const [id, other] of [['A', 'B'], ['B', 'A']]) {
    assert.equal(sim.results.get(id).status, 'unsupported', id)
    assert.deepEqual(kinds(sim.results.get(id)), [[other, 'end']], id)
  }
  assert.equal(sim.balance.droppedN, 0, 'no loop')
})

test('the remedies: what the dimensions allow first, among them what the boards already use; nothing changed', () => {
  // between side panels: everything but a board below fits; an angle bracket on another joint of the shelf comes first
  const back = board('back', 600, 720, 8, [0, 0, 300], MX)
  const shelfBoards = [...sides, back, shelf()]
  const used = run(shelfBoards, [joint('shelf', 'back', 'butt', [fastener('angle_bracket')])]).results.get('shelf')
  const left = used.unproven.find((u) => u.by === 'left')
  // a board below is no connection and never recognised as fitting: it is only advised where a connection does not mend the load path
  // a lying board between standing ones: first what carries it and leaves it removable, then what fastens it;
  // among what fits, what the boards already use comes first (the bracket on the shelf's other joint)
  assert.deepEqual(left.remedies.map((x) => x.remedy), ['bracket', 'pins', 'cleat', 'dado', 'screw', 'dowel'])
  assert.deepEqual(left.remedies.map((x) => x.fits), [true, true, true, true, true, true])
  assert.equal(left.remedies[0].inUse, true)
  // with shelf pins elsewhere in the model, they come first
  const pinned = run([...shelfBoards, board('other', 564, 19, 300, [18, 100, 0], { ...MX, ...PINS })]).results.get('shelf')
  assert.deepEqual(pinned.unproven[0].remedies.slice(0, 1).map((x) => [x.remedy, x.inUse]), [['pins', true]])
  // a rail meeting the edge of a lying board of its own height (one rest butting into the side of another):
  // no shelf pins, no groove, no cleat and no bracket leg; a screw through the 50 mm board fits
  const rest = board('rest', 50, 20, 700, [0, 400, 50], { materialId: 'fichte' })
  const along = board('along', 730, 20, 50, [30, 400, 0], { materialId: 'fichte' })
  const post = board('post', 30, 420, 30, [0, 0, 750], { materialId: 'fichte' })
  const corner = run([rest, along, post, board('postA', 30, 420, 30, [760, 0, 0], { materialId: 'fichte' })],
    [joint('rest', 'post', 'butt', [fastener('angle_bracket'), fastener('wood_screw')]), joint('along', 'postA')]).results.get('rest')
  const u = corner.unproven.find((x) => x.by === 'along')
  assert.equal(u.kind, 'end')
  const fit = u.remedies.filter((x) => x.fits).map((x) => x.remedy)
  assert.deepEqual(fit, ['screw', 'dowel'])
  assert.equal(u.remedies[0].remedy, 'screw')
  assert.equal(u.remedies[0].inUse, true, 'a wood screw is already used on this board')
  assert.equal(u.remedies.some((x) => x.remedy === 'below'), false)
})

test('a butt joint without fasteners that is no end contact is reported too: a front hung on a side panel', () => {
  // a drawer front in front of a carcass side, above the floor, joined only by a butt joint
  const side = board('side', 18, 720, 500, [0, 0, 0], MX)
  const front = board('front', 600, 300, 18, [0, 100, -18], MX)
  const loose = run([side, front], [joint('front', 'side', 'butt')]).results
  assert.equal(loose.get('front').status, 'unsupported')
  const u = loose.get('front').unproven
  assert.deepEqual(u.map((x) => [x.by, x.kind]), [['side', 'butt']])
  assert.ok(u[0].remedies.some((x) => x.remedy === 'screw' && x.fits), JSON.stringify(u[0].remedies))
  assert.equal(loose.get('side').unproven, undefined, 'the side stands on the floor: it needs nothing from the front')
  // screwed on, it hangs on the side and nothing is reported
  const held = run([side, front], [joint('front', 'side', 'butt', [fastener('wood_screw')])]).results
  assert.notEqual(held.get('front').status, 'unsupported')
  assert.equal(held.get('front').unproven, undefined)
})

test('a butt joint without fasteners between a board and what it lies on is no case: it rests', () => {
  const sim = run([...sides, board('cleat', 564, 20, 20, [18, 380, 0], MX), shelf({}, 18, 564)],
    [joint('cleat', 'left'), joint('cleat', 'right'), joint('shelf', 'left'), joint('shelf', 'right'), joint('shelf', 'cleat', 'butt')])
  assert.equal(sim.results.get('shelf').unproven, undefined)
  assert.equal(sim.results.get('cleat').unproven, undefined)
})

// ── what a contact means (StaticContact.class), from the model data only ──

const FRONT = { role: 'visible', hardware: [{ hardwareId: 'griff-bar-128', quantity: 1 }] }
const SLIDES = { role: 'drawer', hardware: [{ hardwareId: 'blum-tandem-450', quantity: 1 }] }

test('a contact is one report with both its parts, not one per side: two worktops butted on a carcass', () => {
  // both lie on the carcass top and butt against each other: each reports the other, the seam is one contact, harmless
  const base = board('top', 1200, 19, 600, [0, 700, 0], MX)
  const legs = [board('l', 19, 700, 600, [0, 0, 0], MX), board('m', 19, 700, 600, [590, 0, 0], MX), board('r', 19, 700, 600, [1181, 0, 0], MX)]
  const glued = (a, b) => joint(a, b, 'glued')
  const sim = run([...legs, base, board('wa', 600, 38, 600, [0, 719, 0], MX), board('wb', 600, 38, 600, [600, 719, 0], MX)],
    [glued('top', 'l'), glued('top', 'm'), glued('top', 'r'), joint('wa', 'wb', 'butt')])
  assert.deepEqual(kinds(sim.results.get('wa')), [['wb', 'butt']])
  assert.deepEqual(kinds(sim.results.get('wb')), [['wa', 'butt']])
  assert.equal(sim.contacts.length, 1)
  assert.deepEqual([sim.contacts[0].a, sim.contacts[0].b, sim.contacts[0].class, sim.contacts[0].why.code], ['wa', 'wb', 'harmless', 'carried'])
  assert.deepEqual(sim.contacts[0].remedies, [], 'nothing needed')
  assert.equal(sim.results.get('wa').unproven[0].class, 'harmless')
})

test('a statical problem: the shelf needs its ends, and even screwed there it stays critical: a board below is advised', () => {
  const s2 = [board('left', 18, 720, 300, [0, 0, 0]), board('right', 18, 720, 300, [1618, 0, 0])]
  const sim = run([...s2, board('shelf', 1600, 16, 300, [18, 400, 0], { loadKg: 20 })])
  assert.deepEqual(sim.contacts.map((c) => [c.class, c.why.code, c.why.without, c.why.with]), [['problem', 'stillFails', 'unsupported', 'critical'], ['problem', 'stillFails', 'unsupported', 'critical']])
  assert.deepEqual(sim.contacts[0].remedies.map((x) => x.remedy), ['below'])
})

test('a moving part: the front of a pull-out against the fixed bottom gets no screw, bracket or dowel', () => {
  // the front carries a handle, is drawn with a butt joint to the cabinet bottom and touches two rests at its ends
  const bottom = board('bottom', 600, 19, 500, [0, 0, 0], MX)
  const restL = board('restL', 19, 40, 500, [0, 400, 0], MX), restR = board('restR', 19, 40, 500, [581, 400, 0], MX)
  const front = board('front', 600, 440, 19, [0, 19, -19], { ...MX, ...FRONT })
  const sim = run([bottom, board('sideL', 19, 440, 500, [-19, 0, 0], MX), restL, restR, front], [joint('front', 'bottom', 'butt')])
  const mine = sim.contacts.filter((c) => c.a === 'front' || c.b === 'front')
  assert.ok(mine.length >= 1)
  for (const c of mine) {
    // a handle alone is a hint, no proof that it moves (a fixed front has one too): the class is unknown, and still
    // no screw, bracket or dowel is advised; enter the fitting that carries it
    assert.equal(c.class, 'unknown', `${c.a}–${c.b}`)
    assert.deepEqual(c.why, { code: 'handleOnly', board: 'front' })
    assert.deepEqual(c.remedies.map((x) => x.remedy), ['fitting'], 'enter the fitting that carries it')
    assert.equal(c.remedies.some((x) => ['screw', 'bracket', 'dowel'].includes(x.remedy)), false)
  }
  // with a runner on it: check the runner
  const onRunner = run([bottom, front].map((b) => (b.id === 'front' ? { ...b, hardware: [...FRONT.hardware, ...SLIDES.hardware] } : b)), [joint('front', 'bottom', 'butt')])
  assert.deepEqual(onRunner.contacts.map((c) => [c.class, c.why.by, c.remedies.map((x) => x.remedy)]), [['movable', 'slides', ['runner']]])
})

test('a drawer box and its own front are one part: their joint is judged like a fixed one, else the model cannot tell', () => {
  // a drawer side with runners touching its front: the box hangs on its runners only, which the statics do not count
  const side = board('dside', 12, 150, 450, [0, 100, 19], { materialId: 'multiplex-birke', ...SLIDES })
  const dfront = board('dfront', 400, 180, 19, [0, 90, 0], { ...MX, ...FRONT })
  const one = simulateStatics([side, dfront], { payloadKg: 20, joints: [], assemblyOf: { dside: 'drawer', dfront: 'drawer' } })
  assert.deepEqual(one.contacts.map((c) => [c.class, c.why.code]), [['unknown', 'onFitting']])
  // stored apart: two moving parts, no fastener between them
  const two = simulateStatics([side, dfront], { payloadKg: 20, joints: [], assemblyOf: { dside: 'drawer', dfront: 'front' } })
  // stored apart, two moving parts may still be one (a front screwed to its box): not "no fastener", but unknown
  assert.deepEqual(two.contacts.map((c) => [c.class, c.why.code]), [['unknown', 'unitUnknown']])
  // where the boards are stored is not given: not guessed
  assert.deepEqual(run([side, dfront]).contacts.map((c) => [c.class, c.why.code]), [['unknown', 'unitUnknown']])
})

test('a joint of type screw with no screw entered holds nothing, and is reported: which screw is not known', () => {
  const sim = run([...sides, shelf()], [joint('shelf', 'left', 'screw', []), joint('shelf', 'right', 'screw', [fastener('wood_screw')])])
  // not held at the left end it would swing about the right one: it is not carried as if the screw were there
  assert.notEqual(sim.results.get('shelf').status, 'ok')
  assert.deepEqual(kinds(sim.results.get('shelf')), [['left', 'screwless']])
  assert.deepEqual(sim.contacts.map((c) => [c.a, c.b, c.kind, c.class, c.why.code, c.remedies.map((x) => x.remedy)]), [['shelf', 'left', 'screwless', 'unproven', 'noScrew', ['screw']]])
  assert.deepEqual([sim.contacts[0].why.with], ['ok'], 'with its screw it would be carried')
  // a screw joint without its screw between boards that do not need it is still named, as harmless
  const cleat = board('cleat', 564, 20, 20, [18, 380, 0], MX)
  const resting = run([...sides, cleat, shelf()], [joint('cleat', 'left'), joint('cleat', 'right'), joint('shelf', 'left'), joint('shelf', 'right'), joint('shelf', 'cleat', 'screw', [])])
  assert.deepEqual(resting.contacts.map((c) => [c.kind, c.class]), [['screwless', 'harmless']])
})

test('window, AI context and outside scripts read the same boards and joints (utils/activeParts staticInputs)', async () => {
  const { staticInputs } = await import('../../src/renderer/src/utils/activeParts.ts')
  const { serializeProjectContext } = await import('../../src/renderer/src/services/chat.ts')
  const { staticSimulation, clearStaticCache } = { ...(await import('../../src/renderer/src/store/useStaticStore.ts')), ...(await import('../../src/renderer/src/services/static-sim.ts')) }
  // an unticked variant with a shelf that only touches: it counts nowhere; the joint stored there between counting boards counts
  const project = {
    name: 'p', assemblies: [
      { id: 'a', name: 'A', visible: true, boards: [...sides, shelf()], joints: [] },
      { id: 'v', name: 'V', visible: false, boards: [board('loose', 564, 19, 300, [18, 200, 0], MX)], joints: [joint('shelf', 'left', 'screw', [fastener('wood_screw')])] }
    ]
  }
  const { boards, options } = staticInputs(project)
  assert.deepEqual(boards.map((b) => b.id), ['left', 'right', 'shelf'])
  assert.deepEqual(options.assemblyOf, { left: 'a', right: 'a', shelf: 'a' })
  clearStaticCache()
  const direct = simulateStatics(boards, { payloadKg: 20, ...options })
  const win = staticSimulation(project.assemblies, 20)
  assert.deepEqual(win.contacts, direct.contacts)
  assert.deepEqual(win.contactCounts, direct.contactCounts)
  const ctx = serializeProjectContext(project, 'de', 20)
  assert.match(ctx, new RegExp(`Kontakte ohne Nachweis \\(${direct.contacts.length}: `))
  assert.match(ctx, /shelf – right: Tragfähigkeit nicht nachgewiesen\./)
  assert.doesNotMatch(ctx, /loose –|– loose/)
})

test('a file keeps the joint types bed and loose; a type this build does not know is reported, not hidden', async () => {
  const { validateProject } = await import('../../src/renderer/src/utils/validateProject.ts')
  const { describeLoadChanges } = await import('../../src/renderer/src/utils/loadChanges.ts')
  const file = (type) => ({ id: 'p', name: 'p', assemblies: [{ id: 'a', name: 'Regal', visible: true, boards: [...sides, shelf()],
    joints: [{ id: 'j', type, boardA: 'shelf', boardB: 'left', position: { x: 0, y: 0, z: 0 }, fasteners: [] }] }] })
  for (const type of ['bed', 'loose']) {
    const p = validateProject(file(type))
    assert.equal(p.assemblies[0].joints[0].type, type)
    assert.deepEqual(describeLoadChanges(file(type), p), [], `${type}: loads without a report`)
  }
  const unknown = validateProject(file('cork'))
  assert.equal(unknown.assemblies[0].joints[0].type, 'butt')
  assert.deepEqual(describeLoadChanges(file('cork'), unknown).map((c) => [c.kind, c.before, c.after]), [['changed', 'cork', 'butt']])
})

test('a board rated ok whose load ends in a part without support says so, apart from its rating', async () => {
  const { serializeProjectContext } = await import('../../src/renderer/src/services/chat.ts')
  // the cabinet stands on a base that floats: the shelf itself is fine, but its load never reaches the floor
  const base = board('base', 600, 19, 300, [0, 100, 0], MX)
  const lifted = [board('left', 18, 720, 300, [0, 119, 0], MX), board('right', 18, 720, 300, [582, 119, 0], MX), board('shelf', 564, 19, 300, [18, 519, 0], MX)]
  const joints = [joint('shelf', 'left'), joint('shelf', 'right')]
  const sim = run([base, ...lifted], joints)
  assert.equal(sim.results.get('base').status, 'unsupported')
  const shelf = sim.results.get('shelf')
  assert.equal(shelf.status, 'ok', 'its own use is fine')
  assert.deepEqual(shelf.loadPath, { endsIn: ['base'], chain: ['left', 'base'], why: 'nothing' }, 'its load path is not')
  assert.deepEqual(sim.results.get('left').loadPath, { endsIn: ['base'], chain: ['base'], why: 'nothing' })
  assert.equal(sim.results.get('base').loadPath, undefined, 'the base says it itself: no support')
  assert.equal(sim.pathBroken, 3)
  // the same cabinet on the floor: nothing to say
  const grounded = run(lifted.map((b) => ({ ...b, position: { ...b.position, y: b.position.y - 119 } })), joints)
  assert.equal(grounded.pathBroken, 0)
  const ctx = serializeProjectContext({ id: 'p', name: 'p', displayUnit: 'mm', language: 'de', createdAt: '', updatedAt: '',
    assemblies: [{ id: 'a', name: 'a', visible: true, joints, boards: [base, ...lifted] }] }, 'de')
  // the chain to where it ends, and why it ends there (decision 0164)
  assert.match(ctx, /"shelf": Lastweg unterbrochen: die Last geht über left → base und endet dort: nichts hält base./)
  assert.match(ctx, /"base": kein ausreichendes Auflager .*kein ausreichendes Auflager: nichts hält base/)
})

test('whether a board needs a contact is computed for that board alone, never with the fixes of other boards', () => {
  // shelf A lies loose between the sides; board B lies on A and touches the left side with its end. Screwing A's
  // ends would carry B through A; that must not make B's own end contact look like the fix for B
  const A = shelf()
  const B = board('B', 282, 19, 300, [18, 419, 0], MX)
  const sim = run([...sides, A, B])
  const byPair = new Map(sim.contacts.map((c) => [`${c.a}|${c.b}`, c]))
  assert.deepEqual(['shelf|left', 'shelf|right'].map((k) => [byPair.get(k)?.class, byPair.get(k)?.why.code]), [['unproven', 'joinHelps'], ['unproven', 'joinHelps']])
  const b = byPair.get('B|left')
  assert.ok(b, JSON.stringify(sim.contacts.map((c) => [c.a, c.b])))
  assert.notEqual(b.class, 'unproven', 'B is not carried by a screw at its own end: it lies on the loose shelf')
  assert.deepEqual(sim.results.get('B').loadPath, { endsIn: ['shelf'], chain: ['shelf'], why: 'nothing' })
})

test('a hardware range bridges only what that hardware bridges: a runner no gap below, shelf pins only the end play', () => {
  const hw = [{ id: 'runner', name: 'Auszug', nameEn: 'Runner', category: 'slides', unitPrice: 9, bridgesMm: [1, 5] },
    { id: 'shim', name: 'Unterlage', nameEn: 'Shim', category: 'other', unitPrice: 1, bridgesMm: [1, 5] }]
  const on = (id) => ({ hardware: [{ hardwareId: id, quantity: 1 }] })
  const base = board('base', 600, 100, 300, [0, 0, 0], MX)
  // 3 mm above the base: shims explain it, a runner does not (it bridges the gap beside a drawer side, through a joint)
  const lid = (extra) => board('lid', 600, 19, 300, [0, 103, 0], { ...MX, ...extra })
  assert.notEqual(simulateStatics([base, lid(on('shim'))], { payloadKg: 0, customHardware: hw }).results.get('lid').status, 'unsupported')
  assert.equal(simulateStatics([base, lid(on('runner'))], { payloadKg: 0, customHardware: hw }).results.get('lid').status, 'unsupported')
  // a shelf 2 mm short at one end on a runner range: no end play explained; with shelf pins' range it is
  const short = (extra) => [...sides, board('shelf', 562, 19, 300, [18, 400, 0], { ...MX, ...PINS, ...extra })]
  const pins = simulateStatics(short({}), { payloadKg: 0, hardwareBridges: { 'shelf-pin-5mm': [0, 3] } }).results.get('shelf')
  assert.equal(pins.air, undefined)
  const runner = simulateStatics(short({ hardware: [...PINS.hardware, { hardwareId: 'runner', quantity: 1 }] }), { payloadKg: 0, customHardware: hw }).results.get('shelf')
  assert.deepEqual(runner.air.map((a) => [a.kind, a.mm]), [['end', 2]])
})

test('reports have a stable key; ids several boards share are named; the AI is told what is not checked', async () => {
  const { serializeProjectContext } = await import('../../src/renderer/src/services/chat.ts')
  const sim = run([...sides, shelf()])
  assert.deepEqual(sim.contacts.map((c) => c.key), ['left|shelf|end', 'right|shelf|end'])
  assert.deepEqual(sim.duplicateIds, [])
  // two parts with one id: the results are keyed by id, only one of them can be computed, and that is said
  const twice = run([...sides, shelf(), { ...shelf(), position: { x: 18, y: 200, z: 0 } }])
  assert.deepEqual(twice.duplicateIds, ['shelf'])
  const ctx = serializeProjectContext({ id: 'p', name: 'p', displayUnit: 'mm', language: 'de', createdAt: '', updatedAt: '',
    assemblies: [{ id: 'a', name: 'a', visible: true, joints: [], boards: [...sides, shelf()] }] }, 'de')
  assert.match(ctx, /Nicht geprüft: Kippen über eine Ecke/)
})
