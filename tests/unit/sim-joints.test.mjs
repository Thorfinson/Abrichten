// Guards the joint-based load path of the load simulation (services/static-sim.ts):
// a joint (Assembly.joints) is a fastened connection over the contact region of its two
// boards; it holds in both directions, braces a standing panel against buckling, and
// carries the load of the board farther from the floor to the one nearer to it.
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
const { simulateStatics } = await import('../../src/renderer/src/services/static-sim.ts')
const { GRAVITY } = await import('../../src/renderer/src/services/static-calc.ts')
const { getMaterialById } = await import('../../src/renderer/src/data/materials.ts')

const board = (id, w, h, d, pos, extra = {}) => ({
  id, name: id, width: w, height: h, depth: d,
  position: { x: pos[0], y: pos[1], z: pos[2] }, rotation: { x: 0, y: 0, z: 0 },
  materialId: 'spanplatte', color: '#fff', ...extra
})
const weightN = (b) => (b.width * b.height * b.depth / 1e9) * getMaterialById(b.materialId).density * GRAVITY
// a screw joint holds only with its screw entered (services/static-sim fastenedJoint): the screws are given
const SCREWS = [{ id: 'screw', type: 'wood_screw', diameter: 4, length: 100, quantity: 4, headType: 'countersunk', material: 'steel' }]
const joint = (a, b, type = 'screw', fasteners = type === 'screw' ? SCREWS : []) => ({ id: `${a}-${b}`, type, boardA: a, boardB: b, position: { x: 0, y: 0, z: 0 }, fasteners })
// a butt joint holds only with fasteners: nailed, it is a connection
const nail = { id: 'n', type: 'nail', diameter: 2, length: 30, quantity: 6, headType: 'countersunk' }
const nailed = (a, b) => joint(a, b, 'butt', [nail])
const run = (boards, joints = [], payloadKg = 20, customHardware) => simulateStatics(boards, { payloadKg, joints, customHardware })
const near = (a, b, rel, msg = '') => assert.ok(Math.abs(a - b) <= rel * Math.max(Math.abs(b), 1e-9), `${msg} ${a} ≠ ${b}`)
const handed = (r, to) => r.reactions.filter((x) => x.to === to).reduce((s, x) => s + x.F, 0)

/** A frame of two 40 × 60 posts and two battens, with a 3 mm MDF cladding nailed to it. */
function cladFrame(cladY = 50) {
  const timber = { materialId: 'fichte', grainDirection: 'height' }
  const boards = [
    board('postL', 40, 900, 60, [0, 0, 0], timber),
    board('postR', 40, 900, 60, [652, 0, 0], timber),
    board('battenLow', 612, 40, 24, [40, 100, 36], { materialId: 'fichte', grainDirection: 'width' }),
    board('battenHigh', 612, 40, 24, [40, 760, 36], { materialId: 'fichte', grainDirection: 'width' }),
    board('clad', 692, 873, 3, [0, cladY, 60], { materialId: 'mdf' })
  ]
  const joints = [
    joint('battenLow', 'postL'), joint('battenLow', 'postR'), joint('battenHigh', 'postL'), joint('battenHigh', 'postR'),
    nailed('clad', 'postL'), nailed('clad', 'postR'), nailed('clad', 'battenLow'), nailed('clad', 'battenHigh')
  ]
  return { boards, joints }
}

test('a cladding nailed to a frame does not buckle under its own weight; its weight goes into the frame at the nails', () => {
  const { boards, joints } = cladFrame()
  // without the nails it is a free 3 mm panel standing on nothing: no support at all
  assert.notEqual(run(boards).results.get('clad').status, 'ok')
  const sim = run(boards, joints)
  const clad = sim.results.get('clad')
  assert.equal(clad.status, 'ok')
  assert.ok(clad.uMax < 0.05, `cladding ${clad.uMax}`)
  // its whole weight is handed to posts and battens, where it is nailed
  near(clad.totalLoadN, weightN(boards[4]), 1e-9)
  near(clad.reactions.reduce((s, x) => s + x.F, 0), clad.totalLoadN, 1e-9, 'Σ reactions')
  for (const r of clad.reactions) assert.ok(['postL', 'postR', 'battenLow', 'battenHigh'].includes(r.to), r.to)
  assert.ok(handed(clad, 'postL') > 0 && handed(clad, 'postR') > 0)
  // the frame carries it: posts on the floor end up with everything
  const total = boards.reduce((s, b) => s + weightN(b), 0)
  near(sim.results.get('postL').totalLoadN + sim.results.get('postR').totalLoadN, total, 1e-6, 'the load reaches the floor through the posts')
  // it hangs on the battens as well as on the posts, the battens rest on the posts' ends
  assert.ok(handed(clad, 'battenLow') > 0 && handed(clad, 'battenHigh') > 0)
  assert.equal(sim.results.get('battenHigh').status, 'ok')
})

test('a cladding standing on the floor beside the frame is braced by it, and neither carries the other', () => {
  const { boards, joints } = cladFrame(0)
  const sim = run(boards, joints)
  const clad = sim.results.get('clad')
  near(clad.totalLoadN, weightN(boards[4]), 1e-9, 'it carries only itself')
  assert.deepEqual([...new Set(clad.reactions.map((x) => x.to))], [null], 'into the floor')
  assert.ok(clad.uMax < 0.05, `braced: ${clad.uMax}`)
  for (const id of ['battenLow', 'battenHigh']) {
    assert.deepEqual([...new Set(sim.results.get(id).reactions.map((x) => x.to))].sort(), ['postL', 'postR'], id)
  }
})

test('a nailed panel is braced: its buckling length is the gap between the nails, not its height', () => {
  // a tall, thin MDF panel standing on the floor under a load on its top edge
  const panel = board('panel', 600, 2000, 6, [0, 0, 100], { materialId: 'mdf', loadKg: 15 })
  const free = run([panel]).results.get('panel')
  const battens = [300, 800, 1300, 1800].map((y, k) => board(`b${k}`, 600, 40, 24, [0, y, 76], { materialId: 'fichte' }))
  // the battens run on to a post beside the panel, screwed to it; the panel is nailed to them
  const posts = [board('p', 40, 2100, 40, [740, 0, 60], { materialId: 'fichte' })]
  const reach = battens.map((b) => ({ ...b, width: 740 }))
  const joints = [...battens.map((b) => joint(b.id, 'p')), ...battens.map((b) => nailed('panel', b.id))]
  const sim = run([panel, ...reach, ...posts], joints).results
  const braced = sim.get('panel')
  for (const b of battens) assert.equal(sim.get(b.id).status, 'ok', b.id)
  assert.equal(free.governing, 'buckling')
  assert.ok(braced.uMax < free.uMax / 4, `braced ${braced.uMax} vs free ${free.uMax}`)
})

test('a shelf screwed to two side panels rests on them as on its ends, but the screws also pull', () => {
  const sides = [
    board('left', 18, 720, 300, [0, 0, 0], { materialId: 'multiplex-birke' }),
    board('right', 18, 720, 300, [582, 0, 0], { materialId: 'multiplex-birke' })
  ]
  const shelf = board('shelf', 564, 19, 300, [18, 400, 0])
  // its end faces only touching hold nothing; a butt joint without fasteners neither
  const loose = run([...sides, shelf]).results.get('shelf')
  assert.equal(loose.status, 'unsupported')
  assert.deepEqual(loose.unproven.map((u) => [u.by, u.kind]), [['left', 'end'], ['right', 'end']])
  const butt = run([...sides, shelf], [joint('shelf', 'left', 'butt'), joint('right', 'shelf', 'butt')]).results.get('shelf')
  assert.equal(butt.status, 'unsupported')
  assert.deepEqual(butt.unproven.map((u) => [u.by, u.kind]), [['left', 'butt'], ['right', 'butt']])
  // screwed it rests on its ends: the clear width is its span, each side takes half
  const screwed = run([...sides, shelf], [joint('shelf', 'left'), joint('right', 'shelf')]).results.get('shelf')
  assert.equal(screwed.unproven, undefined)
  assert.equal(screwed.cantilever, false)
  near(screwed.spanMm, 564, 0.02, 'span between the sides')
  near(handed(screwed, 'left'), screwed.totalLoadN / 2, 1e-6)
  // a butt joint with screws is the same connection
  const screw = { id: 's', type: 'wood_screw', diameter: 4, length: 50, quantity: 2, headType: 'countersunk' }
  const buttScrewed = run([...sides, shelf], [joint('shelf', 'left', 'butt', [screw]), joint('right', 'shelf', 'butt', [screw])]).results.get('shelf')
  near(buttScrewed.uMax, screwed.uMax, 1e-9, 'butt joint with screws = screw joint')
  // both directions: a plank on two rails with a heavy load on its overhang tips off them;
  // screwed down it holds
  const rails = [0, 580].map((x, k) => board(`r${k}`, 40, 400, 300, [x, 0, 0], { materialId: 'fichte' }))
  const plank = board('plank', 1000, 19, 300, [0, 400, 0], { loads: [{ id: 'p', x: 880, z: 100, kg: 30, w: 100, d: 100 }] })
  assert.equal(run([...rails, plank], [], 0).results.get('plank').status, 'unsupported', 'resting: it tips')
  const fixed = run([...rails, plank], rails.map((r) => joint('plank', r.id)), 0).results.get('plank')
  assert.notEqual(fixed.status, 'unsupported')
  // the screws hold it down (joint nodes held both ways), as hinges: the lever law. The rail under the overhang
  // gets more than the plank's load, the screws at the far rail pull, and that pull is shown and handed on
  assert.ok(fixed.field.held.some((v) => v === 2), 'held at its joints')
  near(fixed.reactions.reduce((s, x) => s + x.F, 0), fixed.totalLoadN, 1e-9, 'Σ reactions')
  const plankN = weightN(plank), loadN = 30 * GRAVITY
  // supports at the rails' middles (x 20 and 600): moments about the far one
  const lever = (plankN * (500 - 20) + loadN * (930 - 20)) / (600 - 20)
  near(handed(fixed, 'r1'), lever, 0.03, 'the rail under the overhang: the lever law')
  near(handed(fixed, 'r0'), fixed.totalLoadN - lever, 0.08, 'the far rail is pulled up')
  assert.ok(handed(fixed, 'r0') < 0)
  assert.deepEqual(fixed.pulls.map((p) => p.to), ['r0'])
  near(fixed.pulls[0].kg, -handed(fixed, 'r0') / GRAVITY, 0.02, 'the pull in the screws, in kg')
  // the far rail is pulled up off the floor: it stands only if held down there, which the model does not check
  const sim = run([...rails, plank], rails.map((r) => joint('plank', r.id)), 0)
  assert.deepEqual(sim.results.get('r0').unsure.map((u) => u.reason), ['kippen'])
  assert.ok(Math.abs(sim.balance.inN - sim.balance.floorN) < 0.05, 'the balance still closes')
})

test('a shelf screwed at one end only hangs as a cantilever: the moment in the fasteners and in the side is not checked', () => {
  // a side panel standing alone, a shelf screwed to it at one end: neither reads a clean ok
  const side = board('side', 18, 720, 300, [0, 0, 0], { materialId: 'multiplex-birke' })
  const shelf = board('shelf', 400, 19, 300, [18, 400, 0], { materialId: 'multiplex-birke' })
  const sim = run([side, shelf], [joint('shelf', 'side')], 5)
  const s = sim.results.get('shelf'), p = sim.results.get('side')
  assert.notEqual(s.status, 'unsupported')
  assert.deepEqual(s.unsure.map((u) => [u.reason, u.withId]), [['eingespannt', 'side']])
  assert.deepEqual(p.unsure.map((u) => [u.reason, u.withId]), [['einspannung', 'shelf']])
})

test('a board hanging under another by a joint passes its load up to it', () => {
  const sides = [
    board('left', 18, 720, 300, [0, 0, 0], { materialId: 'multiplex-birke' }),
    board('right', 18, 720, 300, [582, 0, 0], { materialId: 'multiplex-birke' })
  ]
  const shelf = board('shelf', 564, 19, 300, [18, 400, 0], { materialId: 'multiplex-birke' })
  const hanging = board('hanging', 300, 16, 200, [150, 384, 50], { loadKg: 5 })
  const shelfHeld = [joint('shelf', 'left'), joint('shelf', 'right')]
  const alone = run([...sides, shelf, hanging], shelfHeld, 0).results
  assert.equal(alone.get('hanging').status, 'unsupported', 'nothing holds it without the joint')
  const sim = run([...sides, shelf, hanging], [...shelfHeld, joint('hanging', 'shelf')], 0).results
  const h = sim.get('hanging')
  assert.equal(h.status, 'ok')
  near(handed(h, 'shelf'), h.totalLoadN, 1e-9, 'all of it goes up into the shelf')
  near(sim.get('shelf').totalLoadN, weightN(shelf) + h.totalLoadN, 1e-9, 'the shelf carries it')
})

test('joints are directed from the floor up: a chain and a loop of joints have no cycle', () => {
  // chain: post on the floor → arm → bracket → tag, each held only by its joint (the
  // bracket hangs from the arm's side face, the tag under the bracket; meeting the arm along its edge only, the bracket
  // would hold nothing, decision 0406)
  const chain = [
    board('post', 40, 800, 40, [0, 0, 0], { materialId: 'fichte' }),
    board('arm', 400, 40, 40, [40, 700, 0], { materialId: 'fichte' }),
    board('bracket', 40, 240, 40, [400, 500, 40], { materialId: 'fichte' }),
    board('tag', 200, 19, 100, [380, 481, 40])
  ]
  const links = [joint('arm', 'post'), joint('bracket', 'arm'), joint('tag', 'bracket')]
  const sim = run(chain, links, 0).results
  assert.deepEqual(sim.get('tag').reactions.map((r) => r.to).filter((v, i, a) => a.indexOf(v) === i), ['bracket'])
  assert.deepEqual([...new Set(sim.get('bracket').reactions.map((r) => r.to))], ['arm'])
  assert.deepEqual([...new Set(sim.get('arm').reactions.map((r) => r.to))], ['post'])
  const all = chain.reduce((s, b) => s + weightN(b), 0)
  near(sim.get('post').totalLoadN, all, 1e-6, 'everything reaches the post')
  // loop: two posts with a top and a bottom rail, and a plate joined to the faces of both rails
  const loop = [
    board('pL', 40, 800, 40, [0, 0, 0], { materialId: 'fichte' }),
    board('pR', 40, 800, 40, [540, 0, 0], { materialId: 'fichte' }),
    board('top', 500, 40, 40, [40, 700, 0], { materialId: 'fichte' }),
    board('low', 500, 40, 40, [40, 200, 0], { materialId: 'fichte' }),
    board('plate', 500, 540, 6, [40, 200, 40], { materialId: 'mdf' })
  ]
  const ring = [joint('top', 'pL'), joint('pR', 'top'), joint('low', 'pL'), joint('low', 'pR'), nailed('plate', 'top'), nailed('low', 'plate')]
  const r = run(loop, ring, 0).results
  for (const id of ['top', 'low', 'plate']) assert.equal(r.get(id).status, 'ok', id)
  const total = loop.reduce((s, b) => s + weightN(b), 0)
  near(r.get('pL').totalLoadN + r.get('pR').totalLoadN, total, 1e-6, 'no load lost or counted twice in the loop')
})

test('a 40 × 60 timber screwed onto a plinth is a beam: a load over its edge does not bend it across', () => {
  // the kitchen's front rail: it bears on the plinth over 40 of its 60 mm, a side panel
  // stands on the free 20 mm; plate bending across a member this deep (and across the
  // grain, f/60) would call it close to breaking
  const timber = { materialId: 'fichte', grainDirection: 'width' }
  const plinth = board('plinth', 1000, 60, 40, [0, 0, 20], timber)
  const sill = board('sill', 1000, 40, 60, [0, 60, 0], { ...timber, loads: [{ id: 'l', x: 480, z: 0, kg: 80, w: 20, d: 20 }] })
  const r = run([plinth, sill], [joint('sill', 'plinth')], 0).results.get('sill')
  assert.equal(r.status, 'ok')
  assert.ok(r.uMax < 0.1, `u ${r.uMax}`)
  near(handed(r, 'plinth'), r.totalLoadN, 1e-9, 'all of it goes into the plinth')
})

test('a drawer hangs on its runners: the joint bridges the 12.7 mm gap, a rail its bottom touches does not carry it', () => {
  // drawer box (bottom glued between two sides) on side-mounted runners between two cabinet
  // sides; its bottom touches a rail at the front edge only (5 mm gap), where it would tip.
  // The runner on each drawer side says it bridges 12.5–13 mm
  const ply = { materialId: 'multiplex-birke' }
  const onRunner = { ...ply, hardware: [{ hardwareId: 'runner', quantity: 1 }] }   // one rail on each drawer side
  const customHardware = [{ id: 'runner', name: 'Auszug', nameEn: 'Runner', category: 'slides', unitPrice: 9, bridgesMm: [12.5, 13] }]
  const boards = [
    board('wallL', 19, 700, 540, [0, 0, 0], ply),
    board('wallR', 19, 700, 540, [582.4, 0, 0], ply),
    board('rail', 600, 100, 60, [0, 0, 480], { materialId: 'fichte' }),
    board('bottom', 538, 12, 500, [31.7, 105, 20], ply),
    board('sideL', 15, 68, 500, [31.7, 117, 20], onRunner),
    board('sideR', 15, 68, 500, [554.7, 117, 20], onRunner)
  ]
  const joints = [joint('bottom', 'sideL', 'glued'), joint('bottom', 'sideR', 'glued'), joint('sideL', 'wallL'), joint('sideR', 'wallR')]
  const sim = run(boards, joints, 20, customHardware).results
  const bottom = sim.get('bottom')
  assert.notEqual(bottom.status, 'unsupported')
  const onRunners = handed(sim.get('sideL'), 'wallL') + handed(sim.get('sideR'), 'wallR')
  assert.ok(onRunners > 0.5 * bottom.totalLoadN, `runners carry ${onRunners} of ${bottom.totalLoadN}`)
  assert.ok(handed(bottom, 'sideL') > 0 && handed(bottom, 'sideR') > 0, 'the bottom hangs on the sides')
})

test('a glue line in a panel\'s own plane does not brace it: two panels glued edge to edge buckle together', () => {
  // two thin MDF panels standing side by side under a load on their top edges, their tops held by the wall
  const held = { wallFixings: [{ id: 'w', kind: 'antiTip', quantity: 1 }] }
  const a = board('a', 600, 2000, 6, [0, 0, 100], { materialId: 'mdf', loadKg: 15, ...held })
  const b = board('b', 600, 2000, 6, [600, 0, 100], { materialId: 'mdf', loadKg: 15, ...held })
  const loose = run([a, b]).results.get('a')
  const glued = run([a, b], [joint('a', 'b', 'glued')]).results.get('a')
  assert.equal(loose.governing, 'buckling')
  assert.equal(glued.governing, 'buckling')
  near(glued.uMax, loose.uMax, 0.02, 'the joint in its plane holds nothing sideways')
  // a batten across its face does brace it (the nailed panel case above), and so does a panel across its edge (its end
  // against the panel's face; meeting it along an edge line only, the glue would hold nothing, decision 0406)
  const side = board('side', 6, 2000, 300, [600, 0, 100], { materialId: 'mdf' })
  const corner = run([a, side], [joint('a', 'side', 'glued')]).results.get('a')
  assert.ok(corner.uMax < loose.uMax, `across its edge: ${corner.uMax} vs ${loose.uMax}`)
})

test('a joint braces a panel only where it holds it in that direction: a groove alone does not hold its host', () => {
  // two tall 16 mm chipboard sides with 10 kg on each top edge, held by the wall there, and a shelf at mid height let 6 mm into a dado of each side
  // (the sides are the hosts). The shelf's end meets each side across the side's thickness: bracing it sideways means
  // holding a pull across the seam, which the groove alone does not (the shelf comes out of it); screws in the dado do
  const held = { wallFixings: [{ id: 'w', kind: 'antiTip', quantity: 1 }] }
  const sides = [
    board('left', 16, 2400, 400, [0, 0, 0], { loadKg: 10, ...held }),
    board('right', 16, 2400, 400, [784, 0, 0], { loadKg: 10, ...held })
  ]
  const shelf = board('shelf', 780, 19, 400, [10, 1200, 0])
  const dado = (fasteners) => [joint('left', 'shelf', 'dado', fasteners), joint('right', 'shelf', 'dado', fasteners)]
  const free = run(sides, [], 0).results.get('left')
  const grooved = run([...sides, shelf], dado([]), 0).results
  const screwed = run([...sides, shelf], dado(SCREWS), 0).results.get('left')
  assert.equal(free.governing, 'buckling')
  assert.notEqual(grooved.get('shelf').status, 'unsupported', 'the groove holds the shelf up')
  // unbraced, it buckles over its full height, now with the shelf's weight on it too (before: braced, 27 % of free)
  assert.ok(grooved.get('left').uMax >= free.uMax, `the groove alone does not brace its host: ${grooved.get('left').uMax} vs ${free.uMax}`)
  assert.ok(screwed.uMax < free.uMax / 2, `screwed in the dado it braces the side: ${screwed.uMax} vs ${free.uMax}`)
  // a top on the sides' edges, glued: it meets them across their height, so it braces them in shear (here at their ends,
  // which are taken as pinned anyway: nothing changes the stretch between)
  const top = board('top', 800, 19, 400, [0, 2400, 0])
  const capped = run([...sides, shelf, top], [...dado(SCREWS), joint('top', 'left', 'glued'), joint('top', 'right', 'glued')], 0).results.get('left')
  assert.ok(capped.uMax < free.uMax / 2, 'still braced at mid height by the screwed dado')
})

test('every standing board is checked for buckling, also one a millimetre wider than it is high', () => {
  // the same slender panel 999, 1000 and 1001 mm wide: buckling governs all three, no jump at the square
  const at = (w) => run([board('p', w, 1000, 4, [0, 0, 0], { materialId: 'hdf', loadKg: 30 })]).results.get('p')
  const [narrow, square, wide] = [999, 1000, 1001].map(at)
  for (const r of [narrow, square, wide]) assert.equal(r.governing, 'buckling')
  near(wide.uMax, narrow.uMax, 0.01, 'one millimetre changes nothing much')
  assert.equal(wide.status, narrow.status)
})

test('R06: a groove engaged and screwed holds the shelf as the groove alone does, a line; only the screws brace the host (decision 0161)', () => {
  // a 19 mm chipboard shelf let 6 mm into a dado of each 18 mm side panel, 20 kg on it
  const sides = [board('left', 18, 720, 300, [0, 0, 0]), board('right', 18, 720, 300, [582, 0, 0])]
  const shelf = board('shelf', 576, 19, 300, [12, 400, 0])
  const dado = (fasteners) => [joint('left', 'shelf', 'dado', fasteners), joint('right', 'shelf', 'dado', fasteners)]
  const alone = run([...sides, shelf], dado([])).results.get('shelf')
  const screwed = run([...sides, shelf], dado(SCREWS)).results.get('shelf')
  // no rotational stiffness is known for either: both hold the end as a line, a hinge, so the span is checked on the safe side
  near(screwed.uMax, alone.uMax, 1e-6, 'the same stress')
  near(screwed.deflectionMm, alone.deflectionMm, 1e-6, 'the same sag')
  assert.equal(screwed.status, alone.status)
  // a ventilation gap behind the shelf (10 mm to a back panel): apart, no air finding, no contact, no support from it
  const back = board('back', 600, 720, 12, [0, 0, -22])   // z -22 to -10: 10 mm behind the shelf and the sides
  const vented = run([...sides, shelf, back], dado(SCREWS)).results.get('shelf')
  assert.equal(vented.air, undefined, 'a 10 mm gap is apart: no air note')
  assert.ok(!(vented.unproven ?? []).some((u) => u.by === 'back'), 'and no contact report')
  assert.ok(!vented.reactions.some((r) => r.to === 'back'), 'and no support')
})
