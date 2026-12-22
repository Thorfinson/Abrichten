// Guards decision 0471 for the free top: a standing part whose top nothing in the model holds sideways is computed as what it
// is, a post clamped at its highest hold with a buckling length of twice what stands free above it (EN 1995-1-1 6.3.2),
// against a formula worked out by hand. Before, every post was read as held at both ends, so a post 2.4 m high with a load on
// its free top read "ok" at a quarter of what it is used to. Where only the free top makes it fail, its rating is not known
// (not checked, with both numbers), never red for it and never "ok". Invented posts of a "Musterregal", spruce graded C16.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { app, translator } from '../../scripts/lib/app.mjs'

const { simulateStatics, boardWeightKg } = await app('renderer/src/services/static-sim.ts')
const { gradedMaterials } = await app('renderer/src/utils/materialGrades.ts')
const { freeTopText, notCheckedText } = await app('renderer/src/services/contactText.ts')

const G = 9.81
const C16 = gradedMaterials({ customMaterials: undefined, materialGrades: { fichte: { strengthClass: 'C16' } } })
const spruce = C16.find((m) => m.id === 'fichte')
const board = (id, w, h, d, pos, extra = {}) => ({
  id, name: id, width: w, height: h, depth: d,
  position: { x: pos[0], y: pos[1], z: pos[2] }, rotation: { x: 0, y: 0, z: 0 },
  materialId: 'fichte', color: '#fff', role: 'substructure', ...extra
})
const screw = (a, b) => ({ id: `${a}-${b}`, type: 'screw', boardA: a, boardB: b, position: { x: 0, y: 0, z: 0 }, fasteners: [{ id: 's', type: 'wood_screw', diameter: 5, length: 60, quantity: 2, headType: 'countersunk', material: 'steel' }] })
const run = (boards, joints = []) => simulateStatics(boards, { payloadKg: 0, joints, customMaterials: C16 }).results
const near = (a, b, rel, msg = '') => assert.ok(Math.abs(a - b) <= rel * Math.max(Math.abs(b), 1e-12), `${msg}: ${a} ≠ ${b}`)

// C16 (EN 338:2009): f_c,0,k 17, E_0,05 5400; k_mod 0.6; k_c by hand, EN 1995-1-1 (6.21)–(6.29)
const kc = (L, thick) => {
  const lr = ((L * Math.sqrt(12)) / thick / Math.PI) * Math.sqrt(17 / 5400)
  const k = 0.5 * (1 + 0.2 * (lr - 0.3) + lr * lr)
  return lr <= 0.3 ? 1 : 1 / (k + Math.sqrt(k * k - lr * lr))
}
const column = (N, side, L) => N / (side * side) / (kc(L, side) * 0.6 * 17)

/** A post 60 × 60, 2.4 m high, with a small plate on its top that carries `kg` */
const H = 2400, SIDE = 60
const post = (extra = {}) => board('post', SIDE, H, SIDE, [0, 0, 0], { grainDirection: 'height', ...extra })
const plate = (kg) => board('plate', 100, 18, 100, [-20, H, -20], { grainDirection: 'width', loadKg: kg })
const onTop = (kg) => (kg + boardWeightKg(plate(kg), spruce)) * G
const ownN = boardWeightKg(post(), spruce) * G

test('a post whose top nothing holds buckles over twice its height, with its load and a third of its own weight', () => {
  for (const kg of [50, 100, 130]) {
    const r = run([post(), plate(kg)]).get('post')
    near(r.uMax, column(onTop(kg) + ownN / 3, SIDE, 2 * H), 0.01, `${kg} kg`)
    assert.equal(r.governing, 'buckling')
    assert.equal(r.freeTop.lengthMm, 2 * H)
    // with its top held it is the pinned column of decision 0400, as it was read before: under all it weighs
    near(r.freeTop.uHeld, column(onTop(kg) + ownN, SIDE, H), 0.02, `${kg} kg, held`)
    assert.ok(r.uMax > 3 * r.freeTop.uHeld, 'the free top is no detail: about four times as much')
  }
})

test('the rating follows the free post; where only the free top makes it fail it is not known, never red and never ok', async () => {
  const [de, en] = [await translator('de'), await translator('en')]
  const at = (kg) => run([post(), plate(kg)]).get('post')
  const light = at(50)
  assert.equal(light.status, 'ok')
  assert.match(freeTopText(light, en), /4800 mm/)
  assert.match(freeTopText(light, de), /4800 mm/)
  assert.equal(at(130).status, 'warning')
  // free it buckles, held at the top it would not: something the model does not show may hold it
  const heavy = at(250)
  assert.equal(heavy.status, 'notChecked')
  assert.equal(heavy.notChecked.reason, 'freeTop')
  near(heavy.notChecked.uFree, column(onTop(250) + ownN / 3, SIDE, 2 * H), 0.01, 'the free post')
  assert.ok(heavy.notChecked.uFree > 1 && heavy.notChecked.uHeld < 0.5, JSON.stringify(heavy.notChecked))
  for (const t of [de, en]) assert.ok(notCheckedText(heavy, t).includes(String(Math.round(heavy.notChecked.uFree * 100))), notCheckedText(heavy, t))
  assert.equal(freeTopText(heavy, en), null, 'said once: with why it is not checked')
  // it fails with its top held too: critical, as before
  assert.equal(at(1200).status, 'critical')
  // what it hands to the floor does not depend on it
  near(heavy.reactions.reduce((s, x) => s + x.F, 0), onTop(250) + ownN, 0.01, 'its whole load reaches the floor')
})

test('held at the top by the wall, or by a frame that stands without it, it is read as before', () => {
  const pinned = column(onTop(100) + ownN, SIDE, H)
  const strapped = run([post({ wallFixings: [{ id: 'w', kind: 'antiTip', quantity: 1 }] }), plate(100)]).get('post')
  assert.equal(strapped.freeTop, undefined)
  near(strapped.uMax, pinned, 0.02, 'held by the wall')
  // four posts under one top: the top stands on the other three, so it holds each of them. Whether the frame sways as a whole
  // is what no answer covers (utils/staticLevels NOT_CHECKED_OF_PIECE), not a doubt about each leg
  const legs = [[0, 0], [840, 0], [0, 540], [840, 540]].map(([x, z], i) => board(`leg${i}`, SIDE, 700, SIDE, [x, 0, z], { grainDirection: 'height' }))
  const table = run([...legs, board('top', 900, 40, 600, [0, 700, 0], { grainDirection: 'width', loadKg: 200 })], legs.map((l) => screw('top', l.id)))
  for (const l of legs) assert.deepEqual([table.get(l.id).freeTop, table.get(l.id).status], [undefined, 'ok'], l.id)
})

test('held below its top, only what stands above the hold is free: twice that and the stretch down to the next hold', () => {
  // the wall holds it 1600 mm up: 800 mm stand free above, 1600 mm run from there down to the floor
  const r = run([post({ wallFixings: [{ id: 'w', kind: 'antiTip', quantity: 1, heightMm: 1600 }] }), plate(100)]).get('post')
  assert.equal(r.freeTop.lengthMm, 2 * 800 + 1600)
  near(r.uMax, column(onTop(100) + (ownN / 3) / 3, SIDE, 3200), 0.01, 'a third of the weight of the 800 mm above the hold')
})

test('a part on one post holds nothing: it falls with it; two posts hold each other through what lies on both', () => {
  // an arm screwed to the side of the post near its top: it hangs on the post alone
  const arm = board('arm', 300, 40, 40, [60, 2300, 10], { grainDirection: 'width' })
  assert.equal(run([post(), plate(100), arm], [screw('arm', 'post')]).get('post').freeTop.lengthMm, 2 * H)
  const second = board('post2', SIDE, H, SIDE, [900, 0, 0], { grainDirection: 'height' })
  const beam = board('beam', 960, 60, SIDE, [0, H, 0], { grainDirection: 'width', loadKg: 100 })
  const two = run([post(), second, beam], [screw('beam', 'post'), screw('beam', 'post2')])
  assert.deepEqual([two.get('post').freeTop, two.get('post2').freeTop], [undefined, undefined])
  // the beam marked as carrying nothing still weighs on both, and holds neither (decision 0410)
  const marked = run([post(), second, { ...beam, carriesNothing: true }], [screw('beam', 'post'), screw('beam', 'post2')])
  assert.deepEqual([marked.get('post').freeTop?.lengthMm, marked.get('post2').freeTop?.lengthMm], [2 * H, 2 * H])
})

test('a standing part that carries nothing but itself is read as before: a front or a side not joined yet is no post', () => {
  const side = run([board('side', 18, 2000, 400, [0, 0, 0], { grainDirection: 'height' })]).get('side')
  assert.deepEqual([side.status, side.freeTop], ['ok', undefined])
})
