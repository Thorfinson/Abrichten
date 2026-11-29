// A runner pair carries its drawer (decision 0121, spec 04 "the bridged gap belongs to one runner pair"): the part with
// the runner and the parts of its box are bound to the parts standing beside the box across its travel, on both sides,
// across the gap the runner bridges; the box rests on the runner there, and what reaches the pair is compared with what
// it carries (quantity × load capacity; not given: unsure). Invented carcass and drawer.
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
const { runnerText, translateFrom } = await import('../../src/renderer/src/services/contactText.ts')
const en = translateFrom(JSON.parse(readFileSync(new URL('../../src/renderer/src/i18n/en.json', import.meta.url), 'utf8')))

const bd = (id, x0, x1, y0, y1, z0, z1, extra = {}) => ({ id, name: id, width: x1 - x0, height: y1 - y0, depth: z1 - z0,
  position: { x: x0, y: y0, z: z0 }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex-birke', color: '#fff', ...extra })
const SCREW = [{ id: 's', type: 'wood_screw', diameter: 4, length: 40, quantity: 2, headType: 'countersunk' }]
const j = (a, b, type = 'screw') => ({ id: `${a}-${b}`, type, boardA: a, boardB: b, position: { x: 0, y: 0, z: 0 }, fasteners: type === 'screw' ? SCREW : [] })
/** An invented under-mount runner of the project: 12.5–13 mm beside the box, 30 kg per set */
const RUNNER = { id: 'auszug', name: 'Auszug 450', nameEn: 'Runner 450', category: 'slides', unitPrice: 20, bridgesMm: [12.5, 13], nominalLengthMm: 450, loadCapacityKg: 30 }
const DRAWER = { role: 'drawer' }

/**
 * A carcass (two sides on the floor, bottom and top screwed between them) and a drawer box 12.7 mm from each side: two
 * sides, front, back and a bottom carrying the runner, joined (the box's own joints, `boxJoints`), stored in its own
 * assembly. `turn`: the whole thing turned so that the drawer runs along x.
 */
function cabinet({ runner = RUNNER, gap = 12.7, boxJoints = true, payloadKg = 20, assemblies = true, quantity = 1 } = {}) {
  const t = 19, W = 600, H = 720, D = 500, s = 16, y0 = 200, h = 150, z0 = 20, z1 = 470
  const x0 = t + gap, x1 = W - t - gap
  const carcass = [bd('sideL', 0, t, 0, H, 0, D), bd('sideR', W - t, W, 0, H, 0, D), bd('base', t, W - t, 0, t, 0, D), bd('top', t, W - t, H - t, H, 0, D)]
  const box = [
    bd('boxL', x0, x0 + s, y0, y0 + h, z0, z1, { ...DRAWER, grainDirection: 'depth' }), bd('boxR', x1 - s, x1, y0, y0 + h, z0, z1, { ...DRAWER, grainDirection: 'depth' }),
    bd('boxFront', x0 + s, x1 - s, y0, y0 + h, z1 - s, z1, { ...DRAWER, grainDirection: 'width' }), bd('boxBack', x0 + s, x1 - s, y0, y0 + h, z0, z0 + s, { ...DRAWER, grainDirection: 'width' }),
    bd('boxBottom', x0 + s, x1 - s, y0, y0 + 16, z0 + s, z1 - s, { ...DRAWER, grainDirection: 'width', hardware: [{ hardwareId: runner.id, quantity }] })
  ]
  const joints = [j('base', 'sideL'), j('base', 'sideR'), j('top', 'sideL'), j('top', 'sideR'),
    ...(boxJoints ? ['boxBottom', 'boxFront', 'boxBack'].flatMap((id) => [j(id, 'boxL'), j(id, 'boxR')]) : [])]
  const assemblyOf = assemblies ? Object.fromEntries([...carcass.map((b) => [b.id, 'carcass']), ...box.map((b) => [b.id, 'drawer'])]) : undefined
  sim.clearStaticCache()
  return sim.simulateStatics([...carcass, ...box], { payloadKg, joints, customHardware: [runner], ...(assemblyOf ? { assemblyOf } : {}) })
}
const kgTo = (s, id, to) => s.results.get(id).reactions.filter((x) => x.to === to).reduce((a, x) => a + x.F, 0) / 9.81

test('a drawer on its runner pair is carried: bound to both sides across the gap, the sides get its load, nothing is unsupported', () => {
  const s = cabinet()
  // before, every part of the box was "unsupported": a runner was no support (decision 0052)
  for (const id of ['boxL', 'boxR', 'boxBottom', 'boxFront', 'boxBack']) assert.notEqual(s.results.get(id).status, 'unsupported', id)
  assert.equal(s.unsupported, 0)
  const r = s.results.get('boxBottom').runner
  assert.deepEqual([r.state, r.axis, r.sides, r.gapsMm, r.bridgesMm], ['carried', 'z', [['sideL'], ['sideR']], [12.7, 12.7], [12.5, 13]])
  assert.deepEqual(r.parts, ['boxBack', 'boxBottom', 'boxFront', 'boxL', 'boxR'])
  // the box's sides rest on the runner along their lower edge, across the 12.7 mm the runner bridges, shown with it
  const g = s.results.get('boxL').gaps
  assert.deepEqual(g.map((x) => [x.by, x.mm, x.because, x.hardwareId]), [['sideL', 12.7, 'hardware', 'auszug']])
  // what reaches the pair: the box and its 20 kg, all of it handed to the carcass sides, half each
  const boxKg = ['boxL', 'boxR', 'boxFront', 'boxBack', 'boxBottom'].reduce((a, id) => a + s.results.get(id).ownKg, 0)
  assert.ok(Math.abs(r.kg - (boxKg + 20)) < 0.15, `${r.kg} kg vs ${boxKg + 20}`)
  assert.deepEqual([r.capacityKg, r.quantity], [30, 1])
  assert.ok(Math.abs(kgTo(s, 'boxL', 'sideL') - r.kg / 2) < 0.5 && Math.abs(kgTo(s, 'boxR', 'sideR') - r.kg / 2) < 0.5)
  assert.ok(Math.abs(s.balance.inN - s.balance.floorN) < 0.05, 'all of it reaches the floor')
  assert.equal((s.results.get('boxBottom').unsure ?? []).length, 0)
  assert.match(runnerText(s.results.get('boxBottom'), en, (id) => id, String), /runner pair: carries the drawer \(5 part\(s\)\) on sideL \/ sideR, across 12.7 \/ 12.7 mm; 2\d\.\d kg of the 30 kg/)
})

test('the load on a runner pair against its capacity: over it the part with the runner is critical; two sets carry twice', () => {
  const over = cabinet({ payloadKg: 40 })
  const r = over.results.get('boxBottom')
  assert.ok(r.runner.kg > 30)
  assert.equal(r.status, 'critical')
  const two = cabinet({ payloadKg: 40, quantity: 2 }).results.get('boxBottom')
  assert.equal(two.runner.capacityKg, 60)
  assert.notEqual(two.status, 'critical')
})

test('a capacity not given: the runner is not checked, said (unsure), never ok by default', () => {
  const { loadCapacityKg, ...noCapacity } = RUNNER
  const r = cabinet({ runner: noCapacity }).results.get('boxBottom')
  assert.equal(r.runner.state, 'carried')
  assert.equal(r.runner.capacityKg, undefined)
  assert.deepEqual(r.unsure.map((u) => u.reason), ['schiene'])
  assert.match(runnerText(r, en, (id) => id, String), /what it carries is not entered, so it is not checked/)
})

test('a runner that gives no gap range is bound to the nearest sides within 30 mm, unsure whether it bridges them', () => {
  const { bridgesMm, ...noRange } = RUNNER
  const r = cabinet({ runner: noRange }).results.get('boxBottom')
  assert.equal(r.runner.state, 'carried')
  assert.equal(r.runner.bridgesMm, undefined)
  assert.deepEqual(r.unsure.map((u) => [u.reason, u.kg]), [['spalt', 12.7]])
})

test('no side within the gap the runner bridges: it carries nothing, the box is unsupported, and the part says why', () => {
  const s = cabinet({ gap: 20 })
  const r = s.results.get('boxBottom').runner
  assert.deepEqual([r.state, r.sides], ['noSide', [null, null]])
  assert.equal(s.results.get('boxL').status, 'unsupported')
  assert.equal(runnerText(s.results.get('boxBottom'), en, (id) => id, String), 'runner: no part stands beside the drawer within the gap it bridges (12.5–13 mm) on both sides; it carries nothing')
})

test('the box holds together only by its joints: without them its bottom is unsupported and the contacts ask for one', () => {
  // decision 0013 inside a drawer too: an end that only touches holds nothing. The runner carries the sides, the bottom
  // between them falls; the contacts inside the box are judged like fixed ones (the box hangs on its runner)
  const s = cabinet({ boxJoints: false })
  assert.notEqual(s.results.get('boxL').status, 'unsupported')
  assert.equal(s.results.get('boxBottom').status, 'unsupported')
  const c = s.contacts.find((x) => [x.a, x.b].sort().join() === 'boxBottom,boxL')
  assert.deepEqual([c.class, c.why.code], ['unproven', 'joinHelps'])
})

test('without the assemblies the drawer-box parts touching the part with the runner are its box', () => {
  const s = cabinet({ assemblies: false })
  assert.equal(s.unsupported, 0)
  assert.deepEqual(s.results.get('boxBottom').runner.parts, ['boxBack', 'boxBottom', 'boxFront', 'boxL', 'boxR'])
})

test('a drawer turned to run along x is bound to the parts at its back and front, and the words say so', () => {
  // a drawer bottom turned by 90° about y: its own depth (the travel, decision 0051) runs along x; it lies at x 20–470,
  // z 31.7–568.3 in the room, 12.7 mm from the carcass sides standing at low and high z
  const t = 19, W = 600
  const width = W - 2 * t - 2 * 12.7, depth = 450, cx = 245, cz = W / 2
  const bottom = { ...bd('boxBottom', 0, width, 200, 216, 0, depth, { role: 'drawer', hardware: [{ hardwareId: 'auszug', quantity: 1 }] }),
    position: { x: cx - width / 2, y: 200, z: cz - depth / 2 }, rotation: { x: 0, y: 90, z: 0 } }
  const boards = [bd('sideBack', 0, 500, 0, 720, 0, t), bd('sideFront', 0, 500, 0, 720, W - t, W), bd('base', 0, 500, 0, t, t, W - t), bottom]
  sim.clearStaticCache()
  const r = sim.simulateStatics(boards, { payloadKg: 5, joints: [j('base', 'sideBack'), j('base', 'sideFront')], customHardware: [RUNNER] }).results.get('boxBottom')
  assert.equal(r.runner.axis, 'x')
  assert.deepEqual(r.runner.sides, [['sideBack'], ['sideFront']])
  assert.notEqual(r.status, 'unsupported')
  assert.match(runnerText(r, en, (id) => id, String), /on sideBack \/ sideFront/)
  // tilted about x by 10°, its travel is not level: it carries nothing, and says so
  const tilted = sim.simulateStatics([...boards.slice(0, 3), { ...bottom, rotation: { x: 10, y: 0, z: 0 } }], { payloadKg: 5, joints: [], customHardware: [RUNNER] }).results.get('boxBottom')
  assert.equal(tilted.runner.state, 'noAxis')
  assert.equal(runnerText(tilted, en, (id) => id, String), 'runner: the part carrying it is turned so that its travel is not level; it carries nothing')
})

test('a joint the model already has between a drawer side and the carcass is kept as it is, no second support', () => {
  // the older way: a screw joint across the gap the runner bridges (BRIDGE_USE); the runner pair adds nothing to that pair
  const t = 19, s = 16
  const boards = [bd('side', 0, t, 0, 720, 0, 500), bd('side2', 600 - t, 600, 0, 720, 0, 500),
    bd('dL', t + 12.7, t + 12.7 + s, 100, 250, 20, 470, { role: 'drawer', hardware: [{ hardwareId: 'auszug', quantity: 1 }] }),
    bd('dR', 600 - t - 12.7 - s, 600 - t - 12.7, 100, 250, 20, 470, { role: 'drawer' }),
    bd('dBack', t + 12.7 + s, 600 - t - 12.7 - s, 100, 250, 20, 36, { role: 'drawer' })]
  sim.clearStaticCache()
  const out = sim.simulateStatics(boards, { payloadKg: 0, joints: [j('dL', 'side'), j('dBack', 'dL'), j('dBack', 'dR')], customHardware: [RUNNER], assemblyOf: { dL: 'd', dR: 'd', dBack: 'd', side: 'k', side2: 'k' } })
  const g = out.results.get('dL').gaps
  assert.deepEqual(g.map((x) => [x.by, x.kind]), [['side', 'joint']], 'the joint carries across the gap, once')
  assert.deepEqual(out.results.get('dR').gaps.map((x) => [x.by, x.kind]), [['side2', 'below']], 'the other side rests on the runner')
})

test('a front of the box wider than it, in front of the carcass, does not hide the sides; a catalogue runner takes the project range', () => {
  // the front overlays the carcass sides in front of them: it is not beside them, so the sides are found beside the box
  const t = 19, W = 600, gap = 12.7, s = 16
  const x0 = t + gap, x1 = W - t - gap
  const boards = [bd('sideL', 0, t, 0, 720, 0, 500), bd('sideR', W - t, W, 0, 720, 0, 500), bd('base', t, W - t, 0, t, 0, 500),
    bd('boxL', x0, x0 + s, 200, 350, 20, 480, { role: 'drawer' }), bd('boxR', x1 - s, x1, 200, 350, 20, 480, { role: 'drawer' }),
    bd('boxBottom', x0 + s, x1 - s, 200, 216, 20, 480, { role: 'drawer', hardware: [{ hardwareId: 'blum-tandem-450', quantity: 1 }] }),
    bd('front', 0, W, 190, 370, 500, 519, { role: 'drawer' })]
  const joints = [j('base', 'sideL'), j('base', 'sideR'), j('boxBottom', 'boxL'), j('boxBottom', 'boxR'), j('front', 'boxBottom'), j('front', 'boxL'), j('front', 'boxR')]
  sim.clearStaticCache()
  const r = sim.simulateStatics(boards, { payloadKg: 10, joints, hardwareBridges: { 'blum-tandem-450': [12.5, 13] }, assemblyOf: { boxL: 'd', boxR: 'd', boxBottom: 'd', front: 'd', sideL: 'k', sideR: 'k', base: 'k' } }).results.get('boxBottom')
  assert.deepEqual([r.runner.state, r.runner.sides, r.runner.bridgesMm], ['carried', [['sideL'], ['sideR']], [12.5, 13]])
  // the catalogue gives the runner's capacity: 30 kg per set
  assert.equal(r.runner.capacityKg, 30)
  assert.equal((r.unsure ?? []).length, 0)
})

test('a runner without a range is mounted across the gap its box rule takes off each side; it runs its nominal length from the front', () => {
  const { bridgesMm, ...noRange } = RUNNER
  // the box rule takes 12.7 mm off each side: that is the gap, no doubt about it
  const ruled = cabinet({ runner: { ...noRange, drawerBox: { sideDeductionMm: 12.7 } } }).results.get('boxBottom')
  assert.deepEqual([ruled.runner.state, ruled.runner.deductionMm, ruled.unsure], ['carried', 12.7, undefined])
  // a rule of 5 mm does not fit a 12.7 mm gap: not mounted there
  assert.equal(cabinet({ runner: { ...noRange, drawerBox: { sideDeductionMm: 5 } } }).results.get('boxBottom').runner.state, 'noSide')
  // a runner 300 mm long carries the box over the front 300 mm of it (the box runs from z 20 to 470, its front at 470)
  const short = cabinet({ runner: { ...RUNNER, nominalLengthMm: 300 } })
  const at = short.results.get('boxL').reactions.filter((x) => x.to === 'sideL').map((x) => x.z)
  assert.ok(at.length && Math.min(...at) >= 170 - 1e-6 && Math.max(...at) <= 470 + 1e-6, JSON.stringify(at))
})

test('two drawers stored in one assembly are two boxes, each on its own runner pair', () => {
  // a carcass with two drawers one above the other, all stored in one assembly: each runner carries its own box only
  const t = 19, W = 600, gap = 12.7, s = 16, x0 = t + gap, x1 = W - t - gap
  const box = (k, y0) => [bd(`L${k}`, x0, x0 + s, y0, y0 + 150, 20, 470, { role: 'drawer' }), bd(`R${k}`, x1 - s, x1, y0, y0 + 150, 20, 470, { role: 'drawer' }),
    bd(`B${k}`, x0 + s, x1 - s, y0, y0 + 16, 20, 470, { role: 'drawer', hardware: [{ hardwareId: 'auszug', quantity: 1 }] })]
  const boards = [bd('sideL', 0, t, 0, 720, 0, 500), bd('sideR', W - t, W, 0, 720, 0, 500), bd('base', t, W - t, 0, t, 0, 500), ...box(1, 100), ...box(2, 400)]
  const joints = [j('base', 'sideL'), j('base', 'sideR'), j('B1', 'L1'), j('B1', 'R1'), j('B2', 'L2'), j('B2', 'R2')]
  sim.clearStaticCache()
  const out = sim.simulateStatics(boards, { payloadKg: 20, joints, customHardware: [RUNNER], assemblyOf: Object.fromEntries(boards.map((b) => [b.id, 'one'])) })
  for (const k of [1, 2]) {
    const r = out.results.get(`B${k}`)
    assert.deepEqual(r.runner.parts, [`B${k}`, `L${k}`, `R${k}`])
    assert.ok(r.runner.kg < 30, `${r.runner.kg} kg: one box and its 20 kg, not both`)
    assert.notEqual(r.status, 'critical')
  }
})
