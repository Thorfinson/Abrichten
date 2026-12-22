// Parts falsely "unsupported" on a timber-frame kitchen, rebuilt with invented parts of the same construction: end panels
// hung on posts, cladding, battens on angles, removable shelves on loose joints, appliances in a niche, drawers on
// runners. Where the model has the connection, the part is carried; where it truly lacks it, the part says exactly what
// is missing: the parts it touches with no joint drawn ('face' contacts) and the fittings the statics reads no
// connection from (BoardStatic.fittingsNotRead).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { readFileSync } from 'node:fs'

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
const { contactText, fittingsText, loadPathText, translateFrom, unsupportedText } = await import('../../src/renderer/src/services/contactText.ts')
const en = translateFrom(JSON.parse(readFileSync(new URL('../../src/renderer/src/i18n/en.json', import.meta.url), 'utf8')))

const bd = (id, x0, x1, y0, y1, z0, z1, extra = {}) => ({ id, name: id, width: x1 - x0, height: y1 - y0, depth: z1 - z0,
  position: { x: x0, y: y0, z: z0 }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'fichte', color: '#fff', ...extra })
const F = (type, extra = {}) => ({ id: type, type, diameter: 4, length: 100, quantity: 4, headType: 'countersunk', material: 'steel', ...extra })
const j = (a, b, type = 'screw', fasteners = type === 'screw' ? [F('wood_screw')] : []) => ({ id: `${a}-${b}`, type, boardA: a, boardB: b, position: { x: 0, y: 0, z: 0 }, fasteners })
const GY = { grainDirection: 'height' }, GX = { grainDirection: 'width' }, GZ = { grainDirection: 'depth' }
/** An invented push-on fitting of the project (category of its own: the app keeps it as "other") */
const HOOK = { id: 'hook', name: 'Einhängebeschlag', nameEn: 'Push-on fitting', category: 'other', unitPrice: 3 }

/** A bay of a timber frame: four posts on the floor, front and back rails on top */
const frame = () => [
  bd('postFL', 0, 60, 0, 860, 0, 60, GY), bd('postBL', 0, 60, 0, 860, 540, 600, GY), bd('postFR', 900, 960, 0, 860, 0, 60, GY), bd('postBR', 900, 960, 0, 860, 540, 600, GY),
  bd('railF', 0, 960, 860, 900, 0, 60, GX), bd('railB', 0, 960, 860, 900, 540, 600, GX)
]
const frameJoints = () => [j('railF', 'postFL'), j('railF', 'postFR'), j('railB', 'postBL'), j('railB', 'postBR')]
const run = (boards, joints, opts = {}) => { sim.clearStaticCache(); return sim.simulateStatics(boards, { payloadKg: 20, joints, ...opts }) }

test('an end panel hung on the posts by a fitting the model has no joint for: unsupported, and it says what is missing', () => {
  const panel = bd('endPanel', -19, 0, 20, 900, 0, 600, { materialId: 'multiplex-birke', grainDirection: 'height', hardware: [{ hardwareId: 'hook', quantity: 4 }] })
  const s = run([...frame(), panel], frameJoints(), { customHardware: [HOOK] })
  const r = s.results.get('endPanel')
  assert.equal(r.status, 'unsupported')
  // before: no contact, no note; "unsupported" and nothing else. Now the posts it hangs against are named, with the fix
  const mine = s.contacts.filter((c) => c.a === 'endPanel' && (c.b === 'postFL' || c.b === 'postBL'))
  assert.deepEqual(mine.map((c) => [c.b, c.kind, c.class, c.why.code]).sort(), [['postBL', 'face', 'unproven', 'joinHelps'], ['postFL', 'face', 'unproven', 'joinHelps']])
  assert.ok(mine.every((c) => c.remedies.some((x) => x.remedy === 'bracket' && x.fits)))
  assert.match(contactText(mine[0], en, (id) => id).line, /touches face to face or at an edge, and no joint is drawn between them/)
  assert.deepEqual(r.fittingsNotRead, ['hook'])
  assert.equal(fittingsText(r, en, (id) => (id === 'hook' ? 'Push-on fitting' : id)), 'fittings on it: Push-on fitting – the statics reads no connection from them; draw the joint they make to the part they hold, with its fastener')
})

test('the same end panel with the fitting drawn as a joint (a butt joint with flat connectors) is carried', () => {
  const panel = bd('endPanel', -19, 0, 20, 900, 0, 600, { materialId: 'multiplex-birke', grainDirection: 'height' })
  const plate = [F('flat_connector', { quantity: 2 })]
  const s = run([...frame(), panel], [...frameJoints(), j('endPanel', 'postFL', 'butt', plate), j('endPanel', 'postBL', 'butt', plate)])
  assert.notEqual(s.results.get('endPanel').status, 'unsupported')
  assert.equal(s.results.get('endPanel').fittingsNotRead, undefined)
})

test('a cladding hung in front of the posts: with no joint it names the posts it touches; nailed, it is carried', () => {
  const cladding = bd('cladding', 0, 960, 10, 860, -16, 0, { materialId: 'mdf' })
  const bare = run([...frame(), cladding], frameJoints())
  assert.equal(bare.results.get('cladding').status, 'unsupported')
  assert.deepEqual(bare.results.get('cladding').unproven.map((u) => [u.by, u.kind]).sort(), [['postFL', 'face'], ['postFR', 'face']], 'the rail above it meets it along one edge line only')
  const nails = [F('nail', { diameter: 2.5, quantity: 6 })]
  const nailed = run([...frame(), cladding], [...frameJoints(), j('cladding', 'postFL', 'butt', nails), j('cladding', 'postFR', 'butt', nails)])
  assert.notEqual(nailed.results.get('cladding').status, 'unsupported')
  assert.equal(nailed.results.get('cladding').unproven, undefined)
})

test('a removable shelf laid loose on battens, the battens held by angles on the posts: carried, nothing reported against it', () => {
  const angles = [F('angle_bracket', { quantity: 2 })]
  const boards = [...frame(), bd('battenL', 60, 90, 370, 400, 0, 600, GZ), bd('battenR', 870, 900, 370, 400, 0, 600, GZ), bd('shelf', 60, 900, 400, 419, 0, 600, { materialId: 'spanplatte' })]
  const s = run(boards, [...frameJoints(), j('battenL', 'postFL', 'butt', angles), j('battenL', 'postBL', 'butt', angles), j('battenR', 'postFR', 'butt', angles), j('battenR', 'postBR', 'butt', angles),
    j('shelf', 'battenL', 'loose'), j('shelf', 'battenR', 'loose')])
  for (const id of ['battenL', 'battenR', 'shelf']) assert.notEqual(s.results.get(id).status, 'unsupported', id)
  assert.ok(s.contacts.every((c) => c.class === 'harmless' || c.class === 'movable'), JSON.stringify(s.contacts.map((c) => [c.a, c.b, c.class])))
})

test('an appliance in a niche: on its shelf it is carried; screwed to the sides across 2 mm only, the air is the note', () => {
  const niche = [bd('nicheL', 0, 19, 0, 1500, 0, 560, { materialId: 'spanplatte' }), bd('nicheR', 619, 638, 0, 1500, 0, 560, { materialId: 'spanplatte' }), bd('nicheShelf', 19, 619, 400, 419, 0, 560, { materialId: 'spanplatte' })]
  const nj = [j('nicheShelf', 'nicheL'), j('nicheShelf', 'nicheR')]
  const onShelf = run([...niche, bd('oven', 21, 617, 419, 1014, 0, 550, { materialId: 'stahl', role: 'appliance', weightKg: 35 })], nj)
  assert.equal(onShelf.unsupported, 0)
  const screwed = run([...niche, bd('oven', 21, 617, 450, 1045, 0, 550, { materialId: 'stahl', role: 'appliance', weightKg: 35 })], [...nj, j('oven', 'nicheL'), j('oven', 'nicheR')])
  const r = screwed.results.get('oven')
  assert.equal(r.status, 'unsupported')
  assert.deepEqual(r.air.map((a) => [a.by, a.kind, a.mm]).sort(), [['nicheL', 'joint', 2], ['nicheR', 'joint', 2]])
})

test('a kitchen bay of that construction, modelled with its connections, has no part without support and no stability doubt from one', () => {
  const RUNNER = { id: 'runner', name: 'Auszug', nameEn: 'Runner', category: 'slides', unitPrice: 20, bridgesMm: [12.5, 13], loadCapacityKg: 30 }
  const nails = [F('nail', { diameter: 2.5, quantity: 6 })]
  const boards = [
    ...frame(),
    bd('endPanel', -19, 0, 20, 900, 0, 600, { materialId: 'multiplex-birke', grainDirection: 'height' }),
    bd('cladding', 0, 960, 10, 300, -16, 0, { materialId: 'mdf' }),
    // a drawer on runners between two carcass sides screwed to the rails, their ends against the rails' faces (decision
    // 0406: up to the rails' underside only, they met them along an edge line, which holds nothing)
    bd('sideL', 300, 319, 400, 900, 60, 540, { materialId: 'spanplatte' }), bd('sideR', 881, 900, 400, 900, 60, 540, { materialId: 'spanplatte' }),
    bd('drawerL', 331.7, 347.7, 600, 750, 80, 520, { materialId: 'multiplex-birke', role: 'drawer', grainDirection: 'depth' }),
    bd('drawerR', 852.3, 868.3, 600, 750, 80, 520, { materialId: 'multiplex-birke', role: 'drawer', grainDirection: 'depth' }),
    bd('drawerBottom', 347.7, 852.3, 600, 616, 80, 520, { materialId: 'multiplex-birke', role: 'drawer', grainDirection: 'width', hardware: [{ hardwareId: 'runner', quantity: 1 }] }),
    bd('worktop', -19, 960, 900, 938, 0, 620, { materialId: 'multiplex-birke', grainDirection: 'width' })
  ]
  const joints = [...frameJoints(), j('endPanel', 'postFL'), j('endPanel', 'postBL'), j('cladding', 'postFL', 'butt', nails), j('cladding', 'postFR', 'butt', nails),
    j('sideL', 'railF'), j('sideL', 'railB'), j('sideR', 'railF'), j('sideR', 'railB'), j('drawerBottom', 'drawerL'), j('drawerBottom', 'drawerR'),
    j('worktop', 'railF'), j('worktop', 'railB')]
  const s = run(boards, joints, { customHardware: [RUNNER] })
  assert.deepEqual([...s.results.values()].filter((r) => r.status === 'unsupported').map((r) => r.boardId), [])
  for (const p of s.stability.pieces) assert.equal(p.uncertain.some((u) => u.reason === 'unsupported'), false, JSON.stringify(p.uncertain))
})

test('a batten on a steel angle whose screws go into the batten only: it names the post the angle touches, the joint missing', () => {
  // the angle (a 3 mm steel part) is screwed to the batten, not to the post: nothing holds the two; the report names the
  // angle's contact with the post, a thin steel part counts there (a back panel that thin would not)
  const boards = [...frame(), bd('angle', 60, 63, 360, 400, 0, 600, { materialId: 'stahl' }), bd('batten', 63, 93, 370, 400, 0, 600, GZ)]
  const s = run(boards, [...frameJoints(), j('batten', 'angle')])
  const r = s.results.get('angle')
  assert.equal(r.status, 'unsupported')
  assert.deepEqual(r.unproven.map((u) => [u.by, u.kind]).sort(), [['postBL', 'face'], ['postFL', 'face']])
})

test('a part without support says why; a part whose load ends there names the chain and that reason (decision 0164)', () => {
  // a block 100 mm above the floor that nothing holds, a post standing on it, a beam on the post: the beam is carried by
  // the post, and its load ends in the block
  const boards = [
    bd('block', 0, 200, 100, 140, 0, 200, { materialId: 'spanplatte' }), bd('post', 60, 120, 140, 840, 60, 120, GY),
    bd('beam', 0, 400, 840, 880, 60, 120, { ...GX, role: 'substructure' })
  ]
  const s = run(boards, [j('beam', 'post')])
  const block = s.results.get('block'), post = s.results.get('post'), beam = s.results.get('beam')
  assert.equal(block.status, 'unsupported')
  assert.equal(block.unsupported, 'nothing')
  assert.deepEqual(post.loadPath, { endsIn: ['block'], chain: ['block'], why: 'nothing' })
  assert.deepEqual(beam.loadPath, { endsIn: ['block'], chain: ['post', 'block'], why: 'nothing' })
  // the same sentences in the window and the AI context
  const title = (id) => `Regal ${id}`
  assert.equal(unsupportedText(block, en, title), 'no adequate support: nothing holds Regal block')
  assert.equal(loadPathText(beam, en, title),
    'load path broken: its load goes via Regal post → Regal block and ends there: nothing holds Regal block. The rating applies to this part itself only.')
  assert.equal(unsupportedText(beam, en, title), null, 'the beam itself has a support')
})

test('why a part has no adequate support: nothing holds it, its load is beside its supports, or they are one narrow point', () => {
  const cases = {
    // a shelf on a block under one end only: the centre of its load lies beside the block
    offCentre: [bd('block', 0, 60, 0, 400, 0, 300), bd('shelf', 0, 800, 400, 419, 0, 300, { materialId: 'spanplatte' })],
    // a shelf on a block 20 mm wide under its middle: less than a tenth of its length
    narrow: [bd('block', 390, 410, 0, 400, 0, 300), bd('shelf', 0, 800, 400, 419, 0, 300, { materialId: 'spanplatte' })],
    nothing: [bd('shelf', 0, 800, 400, 419, 0, 300, { materialId: 'spanplatte' })]
  }
  for (const [why, boards] of Object.entries(cases)) {
    const r = run(boards, []).results.get('shelf')
    assert.equal(r.status, 'unsupported', why)
    assert.equal(r.unsupported, why)
  }
})
