// A fastener through a third part (decision 0123): a joint names a cladding and a post, which do not touch; its screws go
// from the cladding through a batten between them into the post. The statics hold the cladding to the batten and the
// batten to the post (no joint "across air"), and the drilling list drills the same way: through the cladding and the
// batten, into the post, along the line the three share (utils/fastenerPath, one rule for both). Invented parts.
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
const sim = await import('../../src/renderer/src/services/static-sim.ts')
const { collectDrillings } = await import('../../src/renderer/src/utils/drillings.ts')
const { fastenerPath } = await import('../../src/renderer/src/utils/fastenerPath.ts')

const bd = (id, x0, x1, y0, y1, z0, z1, extra = {}) => ({ id, name: id, width: x1 - x0, height: y1 - y0, depth: z1 - z0,
  position: { x: x0, y: y0, z: z0 }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'fichte', color: '#fff', ...extra })
const screw = (length, extra = {}) => ({ id: 's', type: 'wood_screw', diameter: 4, length, quantity: 3, headType: 'countersunk', material: 'steel', ...extra })
const joint = (a, b, fasteners, extra = {}) => ({ id: `${a}-${b}`, type: 'screw', boardA: a, boardB: b, position: { x: 0, y: 0, z: 0 }, fasteners, ...extra })

// a post on the floor; a batten 40 mm deep screwed onto its front; a 16 mm cladding in front of the batten, 10 mm above
// the floor, screwed through the batten into the post
const post = bd('post', 0, 60, 0, 800, 0, 60, { grainDirection: 'height' })
const batten = bd('batten', 0, 60, 100, 700, 60, 100, { grainDirection: 'height' })
const cladding = bd('cladding', -100, 160, 10, 790, 100, 116, { materialId: 'mdf' })
const boards = [post, batten, cladding]

test('the path: the cladding and the post are apart, the batten between them touches both and fills the gap', () => {
  const p = fastenerPath(cladding, post, boards)
  assert.equal(p.via.id, 'batten')
  assert.equal(p.normal, 'z')
  assert.deepEqual(p.along, [16, 40, 60])
  // two parts between them, or none, are no path
  assert.equal(fastenerPath(cladding, post, [post, cladding]), null)
  const second = bd('second', 0, 60, 100, 700, 60, 100)
  assert.equal(fastenerPath(cladding, post, [...boards, second]), null)
})

test('the statics: a screw through the batten into the post holds the cladding; no joint across air', () => {
  const run = (fasteners) => {
    sim.clearStaticCache()
    return sim.simulateStatics(boards, { payloadKg: 0, joints: [joint('batten', 'post', [screw(60)]), joint('cladding', 'post', fasteners)] })
  }
  const s = run([screw(80)])
  const r = s.results.get('cladding')
  // before: "screw across 40 mm of air", and the cladding, which stands on nothing, was unsupported
  assert.equal(sim.jointAir(r), null)
  assert.notEqual(r.status, 'unsupported')
  assert.ok(r.reactions.every((x) => x.to === 'batten'), 'it hangs on the batten, the batten on the post')
  assert.ok(Math.abs(s.balance.inN - s.balance.floorN) < 0.05)
  // a screw too short to reach through the batten into the post (16 + 40 mm) does not: the joint across air stays reported
  const short = run([screw(50)]).results.get('cladding')
  assert.equal(sim.jointAir(short).mm, 40)
  assert.equal(short.status, 'unsupported')
})

test('the drilling list drills the same path: through the cladding and the batten, into the post for the rest', () => {
  const project = { assemblies: [{ id: 'a', name: 'Regal', visible: true, boards, joints: [joint('cladding', 'post', [screw(80)], { fastenFrom: 'a' })] }], customHardware: [] }
  const plan = collectDrillings(project)
  const of = (id) => plan.byBoard.get(id) ?? []
  assert.equal(plan.notes.filter((n) => n.reason === 'noContact').length, 0, 'not "the parts do not touch"')
  assert.equal(of('cladding').length, 3)
  assert.ok(of('cladding').every((d) => d.kind === 'clearance' && d.through && d.depth === 16 && d.countersink === 8), JSON.stringify(of('cladding')))
  assert.ok(of('batten').every((d) => d.kind === 'clearance' && d.through && d.depth === 40 && d.countersink === undefined), JSON.stringify(of('batten')))
  assert.equal(of('batten').length, 3)
  // the rest of the 80 mm screw: 80 − 16 − 40 = 24 mm, a 2.5 mm pilot (0.6 × 4)
  assert.ok(of('post').every((d) => d.kind === 'pilot' && d.depth === 24 && d.diameter === 2.5), JSON.stringify(of('post')))
  assert.equal(of('post').length, 3)
  // the same places in all three parts, along the line they share (the batten's height, 100–700): each part's drawing
  // counts from its own bottom edge (the post's at 0, the batten's at 100, the cladding's at 10)
  const heights = (id, bottom) => of(id).map((d) => d.y + bottom).sort((p, q) => p - q)
  assert.deepEqual(heights('post', 0), [150, 400, 650])
  assert.deepEqual(heights('batten', 100), heights('post', 0))
  assert.deepEqual(heights('cladding', 10), heights('post', 0))
  assert.ok(plan.places.every((p) => p.firstId === 'cladding' && p.secondId === 'post' && p.firstAlong === 56 && p.placed))
})

test('which outer part the screw goes in through: the joint names it, or a dowel says it cannot go through', () => {
  // both outer parts touch the batten with their faces here: without fastenFrom it is not drilled, and said so
  const one = (j) => collectDrillings({ assemblies: [{ id: 'a', name: 'Regal', visible: true, boards, joints: [j] }], customHardware: [] })
  assert.deepEqual(one(joint('cladding', 'post', [screw(80)])).notes.map((n) => n.reason), ['directionMissing'])
  const dowel = one(joint('cladding', 'post', [{ id: 'd', type: 'dowel_pin', diameter: 8, length: 40, quantity: 2, headType: 'countersunk', material: 'steel' }], { type: 'dowel' }))
  assert.deepEqual(dowel.notes.map((n) => n.reason), ['throughPart'])
})

// where the two branches meet (decisions 0123, 0130): on the way through a third part each fastener's own direction
// counts before the joint's, as on a joint whose parts touch; a screw fixed into each part never goes through one
test('through a third part, a fastener\'s own direction comes before the joint\'s', () => {
  const one = (j) => collectDrillings({ assemblies: [{ id: 'a', name: 'Regal', visible: true, boards, joints: [j] }], customHardware: [] })
  // the joint names no direction; the screw says it goes in from the cladding (a)
  const own = one(joint('cladding', 'post', [screw(80, { fastenFrom: 'a' })]))
  assert.equal(own.notes.filter((n) => n.reason === 'directionMissing').length, 0)
  assert.equal(own.places.length, 3)
  assert.ok(own.places.every((p) => p.firstId === 'cladding' && p.placed), JSON.stringify(own.places))
  assert.ok((own.byBoard.get('post') ?? []).every((d) => d.kind === 'pilot' && d.depth === 24))
  // the screw's own direction over the joint's: in from the post (b), through the batten into the cladding
  const turned = one(joint('cladding', 'post', [screw(110, { fastenFrom: 'b' })], { fastenFrom: 'a' }))
  assert.ok(turned.places.length === 3 && turned.places.every((p) => p.firstId === 'post' && p.secondId === 'cladding'), JSON.stringify(turned.places))
  assert.ok((turned.byBoard.get('post') ?? []).every((d) => d.kind === 'clearance' && d.through && d.depth === 60))
})

test('a screw fixed into each part does not go through a third part: said, not drilled, and it holds nothing across', () => {
  const each = collectDrillings({ assemblies: [{ id: 'a', name: 'Regal', visible: true, boards,
    joints: [joint('cladding', 'post', [screw(80, { fastenFrom: 'each' })], { fastenFrom: 'a' })] }], customHardware: [] })
  assert.deepEqual(each.notes.map((n) => n.reason), ['throughPart'])
  assert.equal(each.places.length, 0)
  assert.equal([...each.byBoard.values()].flat().length, 0)
  // the statics read the same rule: no way through, the joint stays one across air
  sim.clearStaticCache()
  const s = sim.simulateStatics(boards, { payloadKg: 0, joints: [joint('batten', 'post', [screw(60)]), joint('cladding', 'post', [screw(80, { fastenFrom: 'each' })])] })
  assert.equal(sim.jointAir(s.results.get('cladding')).mm, 40)
})

// the reach check (utils/drillingReach) reads the same places as the drilling list: a screw through a third part is
// driven from the outer face of the part it goes in through, and a part installed before in front of it is in the way
test('a screw through a third part is checked for its reach like any other', async () => {
  const { reachProblems } = await import('../../src/renderer/src/utils/drillingReach.ts')
  const { fastenerBodies } = await import('../../src/renderer/src/utils/drillingBodies.ts')
  // a door 50 mm in front of the cladding, installed before it
  const door = bd('door', -100, 160, 0, 800, 166, 184)
  const project = (joints) => ({ assemblies: [{ id: 'a', name: 'Regal', visible: true, boards: [...boards, door], joints }], customHardware: [],
    assemblySteps: [{ id: 's1', title: 'Pfosten', boardIds: ['post', 'batten', 'door'] }, { id: 's2', title: 'Verkleidung', boardIds: ['cladding'] }] })
  const through = joint('cladding', 'post', [screw(80, { fastenFrom: 'a' })])
  const problems = reachProblems(project([joint('batten', 'post', [screw(60)]), through]))
  const of = problems.filter((p) => p.jointId === through.id)
  assert.equal(of.length, 1, JSON.stringify(problems))
  assert.deepEqual([of[0].throughId, of[0].blockerId, of[0].count, of[0].sameStep], ['cladding', 'door', 3, false])
  // the bodies in 3D are brackets and plates only (data/fasteners body); neither goes through a part, so the way through
  // has none to draw, and the drilling list says why
  const bracket = { id: 'w', type: 'angle_bracket', diameter: 20, length: 40, quantity: 2, headType: 'countersunk', material: 'steel' }
  assert.deepEqual(fastenerBodies(joint('cladding', 'post', [bracket], { type: 'screw' }), cladding, post), [])
  const plan = collectDrillings({ assemblies: [{ id: 'a', name: 'Regal', visible: true, boards, joints: [joint('cladding', 'post', [bracket], { type: 'screw' })] }], customHardware: [] })
  assert.deepEqual(plan.notes.map((n) => n.reason), ['throughPart'])
})
