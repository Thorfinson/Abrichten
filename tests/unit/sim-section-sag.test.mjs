// A lying section sags as one (decision 0436): parts lying side by side, glued or screwed close enough to sag together
// (decision 0305), deflect alike along their joint. A part of such a section reads the section's sag where they are joined,
// the mean over the section's width at each line across its length, not the turn of the pair about its length that its
// own cells hold where the load lies on one part and the supports are under the other. Where a part reaches beyond the
// others it sags as itself; parts wide enough to be plates across keep their own sag. The stress stays each part's own.
// Invented data: a "Musterküche" frame of posts, a beam with a twin glued beside it, and a carrier pair under a shelf.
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
const screws = (quantity) => [{ id: 's', type: 'wood_screw', diameter: 5, length: 70, quantity, headType: 'countersunk', material: 'steel' }]
const ANGLE = [{ id: 'a', type: 'angle_bracket', diameter: 4, length: 40, quantity: 1, headType: 'pan', material: 'steel' }]
const joint = (a, b, type = 'screw', fasteners = screws(2)) => ({ id: `${a}-${b}`, type, boardA: a, boardB: b, position: { x: 0, y: 0, z: 0 }, fasteners })
const run = (boards, joints) => { sim.clearStaticCache(); return sim.simulateStatics(boards, { payloadKg: 0, joints }) }

/** Spruce as the catalogue gives it (EN 338 C24), its final sag with creep: E0,mean / (1 + k_def), k_def 0.6 */
const E = 11000 / 1.6
/**
 * By hand: the sag at the middle of a beam b × h on two supports L apart under a load P spread over c at its middle and
 * the beams' own weight (kg) spread over the span (Kirchhoff's plate has no shear sag, so none here either)
 */
function sagByHand(b, h, L, P, c, ownKg) {
  const EI = E * (b * h ** 3) / 12
  return (P * (8 * L ** 3 - 4 * L * c * c + c ** 3)) / (384 * EI) + (5 * (ownKg * 9.81 / L) * L ** 4) / (384 * EI)
}
const ownKg = (...sizes) => sizes.reduce((s, [l, b, h]) => s + (l * b * h) / 1e9 * 420, 0)

/**
 * The front of a "Musterküche" frame: a beam 56 × 36 lying flat on two posts under its ends, 800 long, a stone limit on it;
 * a twin of the same section glued beside it over 680, between two cross beams that end at the beam's side, rest on posts
 * at their far ends and hold the twin's ends with an angle bracket each; `kg` lies on the twin.
 */
function front(kg) {
  return run([
    board('p1', 56, 850, 60, [560, 0, 0], { grainDirection: 'height' }), board('p2', 56, 850, 60, [560, 0, 740], { grainDirection: 'height' }),
    board('q1', 60, 850, 60, [0, 0, 0], { grainDirection: 'height' }), board('q2', 60, 850, 60, [0, 0, 740], { grainDirection: 'height' }),
    board('beam', 56, 36, 800, [560, 850, 0], { grainDirection: 'depth', deflectionLimit: 'stone' }),
    board('twin', 56, 36, 680, [504, 850, 60], { grainDirection: 'depth', loads: [{ id: 'l', x: 0, z: 0, w: 56, d: 680, kg }] }),
    board('crossA', 560, 36, 60, [0, 850, 0], { grainDirection: 'width' }), board('crossB', 560, 36, 60, [0, 850, 740], { grainDirection: 'width' })
  ], [
    joint('beam', 'p1'), joint('beam', 'p2'), joint('beam', 'twin', 'glued', screws(4)),
    joint('crossA', 'q1'), joint('crossB', 'q2'), joint('crossA', 'twin', 'screw', ANGLE), joint('crossB', 'twin', 'screw', ANGLE)
  ])
}

/** Every line of a part's field across the section's length: its deflection there, which must be one value per line */
function lines(r) {
  const f = r.field, na = f.a.length
  const along = f.a[na - 1] - f.a[0] >= f.b[f.b.length - 1] - f.b[0] ? 'a' : 'b'
  const out = new Map()
  if (along === 'a') for (let i = 0; i < na; i++) out.set(f.a[i], Array.from({ length: f.b.length }, (_, j) => f.w[j * na + i]))
  else for (let j = 0; j < f.b.length; j++) out.set(f.b[j], Array.from({ length: na }, (_, i) => f.w[j * na + i]))
  return out
}
/** The two parts deflect alike at every line they share, and each is one value across itself there */
function alike(s, a, b) {
  const la = lines(s.results.get(a)), lb = lines(s.results.get(b))
  let shared = 0
  for (const [at, ws] of la) {
    const other = lb.get(at)
    if (!other) continue
    shared++
    const all = [...ws, ...other], ref = Math.max(...all.map(Math.abs), 1e-6)
    assert.ok(Math.max(...all) - Math.min(...all) < 1e-4 * ref + 1e-9, `${a} and ${b} at ${at}: ${all.map((w) => w.toFixed(4)).join(' ')}`)
  }
  assert.ok(shared >= 5, `${shared} lines shared`)
}

test('a twin glued beside a beam on the beam\'s posts, the load on the twin, sags with the beam as one section (0436)', () => {
  const s = front(45)
  const beam = s.results.get('beam'), twin = s.results.get('twin')
  assert.deepEqual(twin.section, ['beam'])
  // by hand: the pair 112 × 36 over the posts' middles, 45 kg over the twin's 680 mm, the two battens' weight
  const L = 740, hand = sagByHand(112, 36, L, 45 * 9.81, 680, ownKg([800, 56, 36], [680, 56, 36]))
  assert.ok(Math.abs(beam.spanMm - L) < 0.01, `span ${beam.spanMm}`)
  // before, the twin read its outer edge, 1.07 mm, where the pair turns about its length over the beam's posts: a warning
  // against the stone limit (740 / 720 = 1.03 mm) with a minimum thickness of 39; the beam read 0.91
  assert.ok(Math.abs(twin.deflectionMm / beam.deflectionMm - 1) < 0.01, `twin ${twin.deflectionMm} mm, beam ${beam.deflectionMm} mm`)
  assert.ok(Math.abs(beam.deflectionMm / hand - 1) < 0.1, `the pair ${beam.deflectionMm} mm, by hand ${hand} mm`)
  assert.ok(twin.deflectionMm < twin.allowableDeflectionMm, `${twin.deflectionMm} of ${twin.allowableDeflectionMm} mm`)
  assert.equal(twin.status, 'ok')
  assert.equal(twin.minThicknessMm, null)
  assert.equal(twin.deflectionLimit, 720, 'the stone limit of the beam holds the section')
  alike(s, 'beam', 'twin')
  // the stress stays each part's own, from its own cells
  assert.ok(twin.uMax > 0 && beam.uMax > 0 && twin.uMax !== beam.uMax)
  // more load: both reach the limit together, as the pair does by hand
  const more = front(60)
  assert.equal(more.results.get('twin').status, more.results.get('beam').status)
})

/** Two carriers 56 × 36 lying flat side by side, 1200 long, on two posts under both; `kg` on the twin; the carrier `reach` longer */
function carriers(kg, join, reach = 0, tipKg = 0) {
  return run([
    board('p1', 60, 400, 112, [0, 0, 0], { grainDirection: 'height' }), board('p2', 60, 400, 112, [1140, 0, 0], { grainDirection: 'height' }),
    board('carrier', 1200 + reach, 36, 56, [0, 400, 0], { grainDirection: 'width', ...(tipKg ? { loads: [{ id: 't', x: 1200 + reach - 50, z: 0, w: 50, d: 56, kg: tipKg }] } : {}) }),
    board('twin', 1200, 36, 56, [0, 400, 56], { grainDirection: 'width', loads: [{ id: 'l', x: 0, z: 0, w: 1200, d: 56, kg }] })
  ], [joint('carrier', 'p1'), joint('carrier', 'p2'), joint('twin', 'p1'), joint('twin', 'p2'), join])
}

test('a carrier and its twin glued beside it on the same posts sag as one, the load on the twin; screwed close they do too', () => {
  for (const join of [joint('carrier', 'twin', 'glued', []), joint('carrier', 'twin', 'screw', screws(5))]) {
    const s = carriers(20, join)
    const carrier = s.results.get('carrier'), twin = s.results.get('twin')
    assert.deepEqual(twin.section, ['carrier'], join.type)
    // before, the twin read 4 % more than the carrier: the pair turned about its length between the posts
    assert.ok(Math.abs(twin.deflectionMm / carrier.deflectionMm - 1) < 0.01, `${join.type}: twin ${twin.deflectionMm} mm, carrier ${carrier.deflectionMm} mm`)
    // by hand over the posts' middles, the load over the whole length (the 30 mm beyond each middle taken as in the span)
    const hand = sagByHand(112, 36, 1140, 20 * 9.81 * 1140 / 1200, 1140, ownKg([1200, 56, 36], [1200, 56, 36]) * 1140 / 1200)
    assert.ok(Math.abs(carrier.deflectionMm / hand - 1) < 0.05, `${join.type}: the pair ${carrier.deflectionMm} mm, by hand ${hand} mm`)
    alike(s, 'carrier', 'twin')
  }
})

test('where a part reaches beyond the part glued to it, it sags as itself there', () => {
  // the carrier runs on 300 mm past the post as an arm with 15 kg at its end; the twin ends over the post
  const s = carriers(10, joint('carrier', 'twin', 'glued', []), 300, 15)
  const carrier = s.results.get('carrier'), twin = s.results.get('twin')
  assert.deepEqual(twin.section, ['carrier'])
  // the carrier reads its arm, the twin the span it is glued in, which the arm's load lifts
  assert.ok(carrier.sagAt.x > 1200, `the carrier at ${carrier.sagAt.x}`)
  assert.ok(carrier.deflectionMm > 1, `${carrier.deflectionMm} mm`)
  assert.ok(twin.sagAt.x <= 1200 && twin.deflectionMm < 0.1 * carrier.deflectionMm, `the twin ${twin.deflectionMm} mm at ${twin.sagAt.x}`)
  alike(s, 'carrier', 'twin')
  // the arm is the carrier's own: no line beyond the twin is one of the twin's
  assert.ok(![...lines(twin).keys()].some((x) => x > 1200 + 2))
})

test('parts wide enough to be plates across keep their own sag: two boards glued edge to edge, the load on one', () => {
  const sides = [board('sideL', 19, 400, 600, [0, 0, 0], { grainDirection: 'height' }), board('sideR', 19, 400, 600, [819, 0, 0], { grainDirection: 'height' })]
  const shelf = (id, z, extra = {}) => board(id, 838, 19, 300, [0, 400, z], { grainDirection: 'width', ...extra })
  const s = run([...sides, shelf('front', 0, { loads: [{ id: 'l', x: 0, z: 0, w: 838, d: 300, kg: 20 }] }), shelf('back', 300)],
    [joint('front', 'sideL'), joint('front', 'sideR'), joint('back', 'sideL'), joint('back', 'sideR'), joint('front', 'back', 'glued', [])])
  const front = s.results.get('front'), back = s.results.get('back')
  assert.deepEqual(front.section, ['back'])
  // 300 mm across is more than four thicknesses: the pair is a plate, and the loaded board sags more than the other
  assert.ok(front.deflectionMm > 1.05 * back.deflectionMm, `front ${front.deflectionMm} mm, back ${back.deflectionMm} mm`)
})
