// Parts joined along their length are one section (decision 0305, S47): two battens glued face to face, beside each other
// or one on the other, or screwed beside each other, bend as one; screwed one on the other they do not.
// Invented data: a "Musterregal" frame of two posts and battens on edge between them, with a heavy box on the battens.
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
const { sectionText, translateFrom } = await import('../../src/renderer/src/services/contactText.ts')
const { readFileSync } = await import('node:fs')
const en = translateFrom(JSON.parse(readFileSync(new URL('../../src/renderer/src/i18n/en.json', import.meta.url), 'utf8')))

const board = (id, w, h, d, pos, extra = {}) => ({ id, name: id, width: w, height: h, depth: d,
  position: { x: pos[0], y: pos[1], z: pos[2] }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'fichte', color: '#fff', grainDirection: 'width', role: 'substructure', ...extra })
const screws = (quantity) => [{ id: 's', type: 'wood_screw', diameter: 5, length: 70, quantity, headType: 'countersunk', material: 'steel' }]
const joint = (a, b, type = 'screw', quantity = 2) => ({ id: `${a}-${b}`, type, boardA: a, boardB: b, position: { x: 0, y: 0, z: 0 }, fasteners: quantity ? screws(quantity) : [] })
const run = (boards, joints) => { sim.clearStaticCache(); return sim.simulateStatics(boards, { payloadKg: 0, joints }) }

/** Two posts 1000 mm apart (inside), 100 deep; `battens` on them, screwed to both; a 60 kg box on the battens' middle (`withBox`) */
function frame(battens, joints, box = { z0: 0, z1: 100 }, withBox = true) {
  const top = Math.max(...battens.map((b) => b.position.y + b.height))
  const posts = [board('postL', 60, 400, 100, [0, 0, 0], { grainDirection: 'height' }), board('postR', 60, 400, 100, [1060, 0, 0], { grainDirection: 'height' })]
  const load = board('box', 200, 100, box.z1 - box.z0, [460, top, box.z0], { materialId: 'granit', weightKg: 60, role: undefined })
  const onPosts = battens.filter((b) => b.position.y === 400).flatMap((b) => [joint(b.id, 'postL'), joint(b.id, 'postR')])
  return run([...posts, ...battens, ...(withBox ? [load] : [])], [...onPosts, ...joints])
}
const sag = (s, id) => s.results.get(id).deflectionMm
/**
 * By hand: the sag of one member of the summed section b × h (spruce C24, long-term) on two supports L apart under the 60 kg
 * box (a patch 200 mm long at the middle) and the battens' own weight, with the shear's share (1.2 V / G A). A section of
 * several parts is read from its grid and bears on the whole of what it rests on (decision 0398, known defect S61): its
 * span is the clear span between the posts, which the app reports; a single batten bears at the posts' middles. So each is
 * held against the hand value of its own span.
 */
function sagByHand(b, h, L) {
  const E = 11000 / 1.6, G = E / 16, I = (b * h ** 3) / 12, P = 60 * 9.81, c = 200
  const w = (1120 * b * h / 1e9) * 420 * 9.81 / 1120
  return (P * (8 * L ** 3 - 4 * L * c * c + c ** 3)) / (384 * E * I) + (5 * w * L ** 4) / (384 * E * I) + (1.2 * (P / 2) * (L / 2)) / (G * b * h)
}

test('two battens on edge glued beside each other sag as their summed section, and share the load that rests on one', () => {
  const a = board('battenA', 1120, 80, 30, [0, 400, 0]), b = board('battenB', 1120, 80, 30, [0, 400, 30])
  // the box rests on battenA only
  const pair = frame([a, b], [joint('battenA', 'battenB', 'glued', 0)], { z0: 0, z1: 30 })
  const summed = frame([board('beam', 1120, 80, 60, [0, 400, 0])], [], { z0: 0, z1: 30 })
  const alone = frame([a], [], { z0: 0, z1: 30 })
  // the pair against the hand value of the summed section over its span; the batten of the summed size against its own
  // (before decision 0398 the two were held against each other: both bore over the posts' tops)
  const span = pair.results.get('battenA').spanMm
  assert.ok(Math.abs(sag(pair, 'battenA') / sagByHand(60, 80, span) - 1) < 0.05, `pair ${sag(pair, 'battenA')} mm over ${span}, by hand ${sagByHand(60, 80, span)} mm`)
  assert.ok(Math.abs(sag(summed, 'beam') / sagByHand(60, 80, summed.results.get('beam').spanMm) - 1) < 0.05, `one batten 60 thick ${sag(summed, 'beam')} mm`)
  assert.ok(Math.abs(sag(pair, 'battenB') - sag(pair, 'battenA')) < 0.02 * sag(pair, 'battenA'), 'both sag alike')
  assert.ok(sag(pair, 'battenA') < 0.6 * sag(alone, 'battenA'), `alone ${sag(alone, 'battenA')} mm`)
  assert.deepEqual(pair.results.get('battenA').section, ['battenB'])
  assert.deepEqual(pair.results.get('battenB').section, ['battenA'])
  // each hands its own share to the posts it rests on
  const toPosts = (id) => pair.results.get(id).reactions.reduce((s, r) => s + r.F, 0) / 9.81
  assert.ok(toPosts('battenB') > 20 && toPosts('battenA') > 20, `${toPosts('battenA')} kg and ${toPosts('battenB')} kg`)
})

test('two battens on edge glued one on the other sag as one batten of their height together', () => {
  const lower = board('lower', 1120, 40, 36, [0, 400, 0]), upper = board('upper', 1120, 40, 36, [0, 440, 0])
  const pair = frame([lower, upper], [joint('lower', 'upper', 'glued', 0)], { z0: 0, z1: 36 })
  const deep = frame([board('deep', 1120, 80, 36, [0, 400, 0])], [], { z0: 0, z1: 36 })
  // each against the hand value of the batten 80 high over the span it is read with (see sagByHand)
  const span = pair.results.get('lower').spanMm
  assert.ok(Math.abs(sag(pair, 'lower') / sagByHand(36, 80, span) - 1) < 0.1, `pair ${sag(pair, 'lower')} mm over ${span}, by hand ${sagByHand(36, 80, span)} mm`)
  assert.ok(Math.abs(sag(deep, 'deep') / sagByHand(36, 80, deep.results.get('deep').spanMm) - 1) < 0.1, `one 80 high ${sag(deep, 'deep')} mm`)
  assert.ok(Math.abs(sag(pair, 'upper') / sag(pair, 'lower') - 1) < 0.05, 'the upper sags with it')
  // the glue line is the middle of the deeper section: each half has its outer fibre and is rated from its own cells
  assert.ok(pair.results.get('upper').uMax > 0 && pair.results.get('lower').uMax > 0)
  assert.equal(en('sim.sectionNote', { parts: 'upper' }), sectionText(pair.results.get('lower'), en, (id) => id))
})

test('screwed one on the other they are not one section: the one below carries what rests on the one above, as before', () => {
  const lower = board('lower', 1120, 40, 36, [0, 400, 0]), upper = board('upper', 1120, 40, 36, [0, 440, 0])
  const pair = frame([lower, upper], [joint('lower', 'upper', 'screw', 8)], { z0: 0, z1: 36 })
  const alone = frame([lower], [], { z0: 0, z1: 36 })
  assert.equal(pair.results.get('lower').section, undefined)
  assert.equal(pair.results.get('upper').section, undefined)
  assert.ok(sag(pair, 'lower') > 0.9 * sag(alone, 'lower'), `${sag(pair, 'lower')} mm with the screwed batten on it, ${sag(alone, 'lower')} mm alone`)
})

test('screwed beside each other they are one section with a fastener at least every 300 mm, not with fewer', () => {
  const a = board('battenA', 1120, 80, 30, [0, 400, 0]), b = board('battenB', 1120, 80, 30, [0, 400, 30])
  const close = frame([a, b], [joint('battenA', 'battenB', 'screw', 4)], { z0: 0, z1: 30 })
  const few = frame([a, b], [joint('battenA', 'battenB', 'screw', 2)], { z0: 0, z1: 30 })
  assert.deepEqual(close.results.get('battenA').section, ['battenB'])
  assert.equal(few.results.get('battenA').section, undefined)
})

test('two lying battens glued beside each other at the same height sag as one board of their width together', () => {
  // 30 kg on each, spread over its top (a box on a lying board would bend with it as a layer and stiffen it)
  const a = board('battenA', 1120, 36, 56, [0, 400, 0], { loadKg: 30 }), b = board('battenB', 1120, 36, 56, [0, 400, 56], { loadKg: 30 })
  const pair = frame([a, b], [joint('battenA', 'battenB', 'glued', 0)], { z0: 0, z1: 100 }, false)
  const wide = frame([board('wide', 1120, 36, 112, [0, 400, 0], { loadKg: 60 })], [], { z0: 0, z1: 100 }, false)
  assert.deepEqual(pair.results.get('battenA').section, ['battenB'])
  assert.ok(Math.abs(sag(pair, 'battenA') / sag(wide, 'wide') - 1) < 0.1, `pair ${sag(pair, 'battenA')} mm, one board 112 wide ${sag(wide, 'wide')} mm`)
})

test('parts of two materials, or touching over less than the shorter one\'s length, are not one section', () => {
  const a = board('battenA', 1120, 80, 30, [0, 400, 0])
  const other = frame([a, board('battenB', 1120, 80, 30, [0, 400, 30], { materialId: 'buche' })], [joint('battenA', 'battenB', 'glued', 0)], { z0: 0, z1: 30 })
  assert.equal(other.results.get('battenA').section, undefined)
  const short = frame([a, board('battenB', 500, 80, 30, [600, 400, 30])], [joint('battenA', 'battenB', 'glued', 0)], { z0: 0, z1: 30 })
  // battenB lies wholly along battenA: one section over its length; a part glued with its end only is none
  assert.deepEqual(short.results.get('battenA').section, ['battenB'])
  const end = frame([a, board('cross', 30, 80, 400, [500, 400, 30], { grainDirection: 'depth' })], [joint('battenA', 'cross', 'glued', 0)], { z0: 0, z1: 30 })
  assert.equal(end.results.get('battenA').section, undefined)
})

test('a section gives the same numbers whatever order its parts are stored in, and the load balance closes', () => {
  const parts = () => [board('battenA', 1120, 80, 30, [0, 400, 0]), board('battenB', 1120, 80, 30, [0, 400, 30]), board('third', 700, 40, 30, [200, 360, 0])]
  const joints = [joint('battenA', 'battenB', 'glued', 0), joint('third', 'battenA', 'glued', 0)]
  const one = frame(parts(), joints), two = frame(parts().reverse(), [...joints].reverse())
  for (const [id, r] of one.results) {
    assert.equal(two.results.get(id).status, r.status, id)
    assert.ok(Math.abs(two.results.get(id).uMax - r.uMax) < 1e-6, `${id}: ${r.uMax} and ${two.results.get(id).uMax}`)
  }
  assert.deepEqual([...one.results.get('battenA').section].sort(), ['battenB', 'third'])
  const b = one.balance
  assert.ok(Math.abs(b.inN - b.floorN - b.wallN - b.droppedN - b.stuckN) < 0.5, JSON.stringify(b))
  assert.ok(Math.abs(b.droppedN) < 0.5 && Math.abs(b.stuckN) < 0.5, JSON.stringify(b))
})

test('two thin panels beside each other buckle as one only where they are glued: screwed, each bends about its own middle', () => {
  // a sill on the floor, two panels 10 mm thick face to face standing on it, a 150 kg load on their top edge, which
  // the wall holds
  const panels = (type) => {
    const sill = board('sill', 700, 40, 100, [0, 0, 0])
    const held = { wallFixings: [{ id: 'w', kind: 'antiTip', quantity: 1 }] }
    const a = board('panelA', 600, 1500, 10, [50, 40, 40], { grainDirection: 'height', ...held }), b = board('panelB', 600, 1500, 10, [50, 40, 50], { grainDirection: 'height', ...held })
    const top = board('top', 600, 30, 20, [50, 1540, 40], { materialId: 'granit', weightKg: 150, role: undefined })
    return run([sill, a, b, top], [joint('panelA', 'sill'), joint('panelB', 'sill'), joint('panelA', 'panelB', type, 6)])
  }
  const glued = panels('glued').results.get('panelA'), screwed = panels('screw').results.get('panelA')
  assert.deepEqual([glued.section, screwed.section], [['panelB'], ['panelB']])
  assert.equal(screwed.governing, 'buckling')
  // glued, the section is 20 thick (20³); screwed, the two count 10³ + 10³: four times the buckling share
  assert.ok(Math.abs(screwed.uMax / glued.uMax - 4) < 0.4, `screwed ${screwed.uMax}, glued ${glued.uMax}`)
})
