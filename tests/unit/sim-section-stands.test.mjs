// A section stands together (decision 0316): the parts joined along their length into one section (decision 0305) are
// held where any of them is held, and who carries whom is decided for the section as one body.
//  - Two battens glued along their length, the inner held by a bracket at one end, the outer standing on a post at the
//    other end: neither stands alone, so each hung on the strip lying on the pair and the pair read its own weight. They
//    stand together on the bracket and the post, carry the strip and the end of a cross batten, and are rated with it.
//  - A pair with a support under one end only still says so, both battens alike.
//  - Standing together only adds: a seat block under the lower of two battens glued one on the other still carries it,
//    though the pair stands on the posts under the upper one.
// Invented: a bay of a "Musterküche": a rail on two posts, a doubled batten from the rail to a post, a strip on it.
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

const board = (id, w, h, d, pos, extra = {}) => ({ id, name: id, width: w, height: h, depth: d,
  position: { x: pos[0], y: pos[1], z: pos[2] }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'fichte', color: '#fff', role: 'substructure', ...extra })
const screws = (quantity, diameter = 5, length = 80) => [{ id: 's', type: 'wood_screw', diameter, length, quantity, headType: 'countersunk', material: 'steel' }]
const joint = (a, b, fasteners = screws(2), type = 'screw') => ({ id: `${a}-${b}`, type, boardA: a, boardB: b, position: { x: 0, y: 0, z: 0 }, fasteners })
const ANGLE = [{ id: 'w', type: 'angle_bracket', diameter: 60, length: 60, quantity: 1 }, ...screws(8, 4, 35)]
const run = (boards, joints) => { sim.clearStaticCache(); return sim.simulateStatics(boards, { payloadKg: 0, joints }) }
const kgTo = (r, to) => r.reactions.filter((x) => x.to === to).reduce((s, x) => s + x.F, 0) / 9.81
const reasons = (r) => (r.unsure ?? []).map((u) => u.reason)
const onItsLoad = (r) => (r.notChecked?.reason === 'onItsLoad' ? r.notChecked : undefined)
const post = (id, x, z, d = 40) => board(id, 40, 400, d, [x, 0, z], { grainDirection: 'height' })

/**
 * A rail 400 × 60 × 40 on two posts. Two battens 40 × 60 × 1000 on edge run from its side, glued face to face: the inner
 * is fixed to the rail with an angle bracket (`bracket`), the outer only touches it; the outer stands on a post under
 * its far end (`farPost`). A strip 80 × 18 × 1040 with `kg` lies on the rail and on both battens, screwed to all three.
 * `bothEnds`: both battens are fixed to the rail and each has a post. `cross`: a second rail on two posts beside the
 * pair and a cross batten with 20 kg from its side to the inner batten's side, fixed with an angle at each end.
 */
function bay({ bracket = true, farPost = true, glue = true, bothEnds = false, cross = false, kg = 60 } = {}) {
  const boards = [
    board('riegel', 400, 60, 40, [-160, 400, -40], { grainDirection: 'width' }), post('pfostenA', -160, -40), post('pfostenB', 200, -40),
    board('innen', 40, 60, 1000, [0, 400, 0], { grainDirection: 'depth' }),
    board('aussen', 40, 60, 1000, [40, 400, 0], { grainDirection: 'depth' }),
    ...(farPost ? [post('pfosten', 40, 940, 60)] : []), ...(bothEnds ? [post('pfostenI', 0, 940, 60)] : []),
    board('platte', 80, 18, 1040, [0, 460, -40], { grainDirection: 'depth', loadKg: kg }),
    ...(cross ? [board('wandriegel', 40, 60, 1000, [-400, 400, 0], { grainDirection: 'depth' }), post('pfostenC', -400, 0), post('pfostenD', -400, 960),
      board('quer', 360, 60, 40, [-360, 400, 700], { grainDirection: 'width', loadKg: 20 })] : [])
  ]
  const joints = [
    joint('riegel', 'pfostenA'), joint('riegel', 'pfostenB'),
    ...(bracket ? [joint('innen', 'riegel', ANGLE, 'butt')] : []), ...(farPost ? [joint('aussen', 'pfosten')] : []),
    ...(bothEnds ? [joint('aussen', 'riegel', ANGLE, 'butt'), joint('innen', 'pfostenI')] : []),
    ...(glue ? [joint('innen', 'aussen', screws(4, 5, 70), 'glued')] : []),
    joint('platte', 'innen', screws(4, 4, 35)), joint('platte', 'aussen', screws(4, 4, 35)), joint('platte', 'riegel', screws(2, 4, 35)),
    ...(cross ? [joint('wandriegel', 'pfostenC'), joint('wandriegel', 'pfostenD'), joint('quer', 'wandriegel', ANGLE, 'butt'), joint('quer', 'innen', ANGLE, 'butt')] : [])
  ]
  return run(boards, joints)
}

test('0316: two battens glued along their length, one held at one end and the other at the other end, stand together and carry what lies on them', () => {
  const s = bay()
  const inner = s.results.get('innen'), outer = s.results.get('aussen'), strip = s.results.get('platte')
  // before: each batten alone has one support, so neither stood; both hung on the strip (after decision 0315: "not
  // known", before it "ok" with 1 kg, the pair's own weight) and the strip carried everything as a cantilever from the rail
  for (const r of [inner, outer]) {
    assert.equal(r.status, 'ok', r.boardId)
    assert.equal(onItsLoad(r), undefined, r.boardId)
    assert.equal(r.cantilever, false, r.boardId)
    assert.deepEqual(reasons(r), [], r.boardId)
    assert.ok(Math.abs(kgTo(r, 'platte')) < 0.05, `${r.boardId} hands nothing up into the strip`)
  }
  assert.deepEqual([inner.section, outer.section], [['aussen'], ['innen']])
  // the strip hands the pair what lies over it, and the pair hands it on at its two ends: the bracket and the post
  const onPair = kgTo(strip, 'innen') + kgTo(strip, 'aussen')
  assert.ok(onPair > 55, `the strip hands the pair ${onPair.toFixed(1)} kg of its 61`)
  const total = inner.totalLoadN / 9.81
  assert.ok(Math.abs(total - (onPair + inner.ownKg + outer.ownKg)) < 0.05, `${total} kg`)
  assert.ok(Math.abs(kgTo(inner, 'riegel') + kgTo(outer, 'pfosten') - total) < 0.05, 'all of it at the bracket and the post')
  // by hand: an even load on 1000 mm, held at the rail's face and over the post (940 to 1000): about half at each end
  assert.ok(Math.abs(kgTo(inner, 'riegel') / total - 0.48) < 0.04, `at the rail ${(kgTo(inner, 'riegel') / total).toFixed(3)} of it`)
  assert.ok(Math.abs(kgTo(outer, 'pfosten') / total - 0.52) < 0.04, `at the post ${(kgTo(outer, 'pfosten') / total).toFixed(3)} of it`)
  assert.notEqual(strip.status, 'critical')
  assert.deepEqual([s.critical, s.warning, s.unsupported], [0, 0, 0])
  assert.ok(Math.abs(s.balance.floorN - s.balance.inN) < 0.05, JSON.stringify(s.balance))
})

test('0316: the pair is rated with that load: close to the hand value of a beam on two supports, and as the pair held at both ends of both battens', () => {
  const s = bay()
  const r = s.results.get('innen')
  // a beam 80 × 60 of spruce C24 under an even load, on two supports 970 mm apart (the rail's face to the middle of the
  // post, where it bears: decision 0398; it was 955, the middle of the part of the post's top that carried on a rigid
  // support), long-term: f_m = 24 × 0.6 N/mm², E = 11 000 / 1.6 N/mm²
  const q = r.totalLoadN / 1000, L = 970, W = (80 * 60 ** 2) / 6, I = (80 * 60 ** 3) / 12
  const uHand = (q * L ** 2) / 8 / W / (24 * 0.6), sagHand = (5 * q * L ** 4) / (384 * (11000 / 1.6) * I)
  assert.ok(Math.abs(r.uMax / uHand - 1) < 0.15, `utilisation ${r.uMax.toFixed(4)}, by hand ${uHand.toFixed(4)}`)
  assert.ok(Math.abs(r.deflectionMm / sagHand - 1) < 0.1, `sag ${r.deflectionMm.toFixed(3)} mm, by hand ${sagHand.toFixed(3)} mm`)
  assert.ok(r.spanMm > 900 && r.spanMm < 1000, `span ${r.spanMm}`)
  // the same pair with both battens fixed to the rail and a post under each: the same member
  const both = bay({ bothEnds: true }).results.get('innen')
  assert.ok(Math.abs(r.uMax / both.uMax - 1) < 0.02 && Math.abs(r.deflectionMm / both.deflectionMm - 1) < 0.02, `${r.uMax} / ${both.uMax}, ${r.deflectionMm} / ${both.deflectionMm} mm`)
})

test('0316: the pair holds the end of a cross batten, which spans to it and is no cantilever from the rail at its other end', () => {
  const s = bay({ cross: true })
  const cross = s.results.get('quer'), inner = s.results.get('innen')
  // before: the cross batten counted as nearer to what stands than the batten it ends at, so that batten hung on its
  // end, and the cross batten hung as a cantilever on the rail at its other end
  assert.equal(cross.cantilever, false)
  assert.deepEqual(reasons(cross), [])
  assert.deepEqual(reasons(s.results.get('wandriegel')), [])
  assert.ok(kgTo(cross, 'innen') > 8 && kgTo(cross, 'wandriegel') > 8, `${kgTo(cross, 'innen').toFixed(1)} / ${kgTo(cross, 'wandriegel').toFixed(1)} kg of its 20`)
  assert.ok(Math.abs(kgTo(inner, 'quer')) < 0.05, 'the pair hands the cross batten nothing')
  assert.equal(inner.status, 'ok')
  assert.ok(Math.abs(s.balance.floorN - s.balance.inN) < 0.05, JSON.stringify(s.balance))
})

test('0316: a pair with a support under one end only still says so, both battens alike', () => {
  // a wide top on three rails and on the pair: it stands without the pair, so a pair that does not stand hangs on it.
  // The pair has only its post, or only its bracket
  const top = (opts) => {
    const boards = [
      board('riegel', 600, 60, 40, [-400, 400, -40], { grainDirection: 'width' }), post('pfostenA', -400, -40), post('pfostenB', 160, -40),
      board('wandriegel', 40, 60, 1000, [-400, 400, 0], { grainDirection: 'depth' }), post('pfostenC', -400, 960),
      board('querriegel', 440, 60, 40, [-360, 400, 960], { grainDirection: 'width' }), post('pfostenD', -40, 960),
      board('innen', 40, 60, 900, [0, 400, 0], { grainDirection: 'depth' }), board('aussen', 40, 60, 900, [40, 400, 0], { grainDirection: 'depth' }),
      ...(opts.farPost ? [post('pfosten', 40, 840, 60)] : []),
      board('deckel', 480, 18, 1040, [-400, 460, -40], { materialId: 'multiplex-birke', grainDirection: 'depth', role: 'carcass', loadKg: 30 })
    ]
    const joints = [joint('riegel', 'pfostenA'), joint('riegel', 'pfostenB'), joint('wandriegel', 'pfostenC'), joint('wandriegel', 'riegel', ANGLE, 'butt'),
      joint('querriegel', 'pfostenD'), joint('querriegel', 'wandriegel', ANGLE, 'butt'),
      ...(opts.bracket ? [joint('innen', 'riegel', ANGLE, 'butt')] : []), ...(opts.farPost ? [joint('aussen', 'pfosten')] : []),
      joint('innen', 'aussen', screws(4, 5, 70), 'glued'),
      ...['riegel', 'wandriegel', 'querriegel', 'innen', 'aussen'].map((id) => joint('deckel', id, screws(4, 4, 35)))]
    return run(boards, joints)
  }
  for (const [name, opts, own] of [['only its post', { farPost: true }, 'pfosten'], ['only its bracket', { bracket: true }, 'riegel']]) {
    const s = top(opts)
    // before: only the batten with the support read "not known"; the other, glued to it, read "ok" with its own weight
    for (const id of ['innen', 'aussen']) {
      const r = s.results.get(id)
      assert.equal(r.status, 'notChecked', `${name}: ${id}`)
      assert.deepEqual(onItsLoad(r), { reason: 'onItsLoad', on: ['deckel'], own: [own] }, `${name}: ${id}`)
    }
    assert.notEqual(s.results.get('deckel').status, 'unsupported', name)
  }
  // with both, the pair stands and carries its part of the top
  const both = top({ farPost: true, bracket: true })
  for (const id of ['innen', 'aussen']) assert.equal(both.results.get(id).status, 'ok', id)
  assert.ok(kgTo(both.results.get('deckel'), 'innen') + kgTo(both.results.get('deckel'), 'aussen') > 1)
})

test('0316: a pair held as a cantilever at one end says so on both battens', () => {
  // only the bracket at the rail: the strip does not stand without the pair, so the pair carries it, clamped at the rail
  const s = bay({ farPost: false })
  for (const id of ['innen', 'aussen']) {
    // before: the note was on the batten the section is computed with only; the other read its rating without a doubt
    assert.deepEqual(reasons(s.results.get(id)), ['eingespannt'], id)
    assert.notEqual(s.results.get(id).status, 'ok', id)
  }
})

test('0316: standing together only adds: a seat block under the lower of two battens glued one on the other still carries it', () => {
  // the upper batten lies on two posts, the lower on two seat blocks screwed to the posts' sides. The pair stands on the
  // posts without the blocks; the blocks must not hang on the batten they carry for that
  const boards = [
    board('pfostenL', 40, 800, 60, [0, 0, 0], { grainDirection: 'height' }), board('pfostenR', 40, 800, 60, [0, 0, 1060], { grainDirection: 'height' }),
    board('oben', 40, 60, 1120, [0, 800, 0], { grainDirection: 'depth', loadKg: 80 }),
    board('unten', 40, 60, 1000, [0, 740, 60], { grainDirection: 'depth' }),
    board('klotzL', 40, 100, 50, [0, 640, 60], { grainDirection: 'height' }), board('klotzR', 40, 100, 50, [0, 640, 1010], { grainDirection: 'height' })
  ]
  const s = run(boards, [joint('oben', 'pfostenL'), joint('oben', 'pfostenR'), joint('klotzL', 'pfostenL'), joint('klotzR', 'pfostenR'),
    joint('unten', 'klotzL', screws(1, 5, 70)), joint('unten', 'klotzR', screws(1, 5, 70)), joint('oben', 'unten', screws(10, 5, 100), 'glued')])
  const lower = s.results.get('unten')
  assert.deepEqual(lower.section, ['oben'])
  for (const id of ['klotzL', 'klotzR']) {
    const block = s.results.get(id)
    assert.ok(kgTo(lower, id) > 10, `the lower batten hands ${id} ${kgTo(lower, id).toFixed(1)} kg`)
    assert.ok(Math.abs(kgTo(block, 'unten')) < 0.05, `${id} hands the batten nothing`)
    assert.deepEqual(reasons(block), ['konsole'], id)
    assert.ok(block.bracket.kg > 10, `${id}: ${block.bracket.kg} kg on its screws`)
  }
  assert.ok(Math.abs(s.balance.floorN - s.balance.inN) < 0.05, JSON.stringify(s.balance))
})
