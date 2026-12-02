// A part held by a couple in its joints (decision 0405, after 0027 and S21):
//  - a part lying on one support and screwed down into it, the rest overhanging, is held by a couple inside that support's
//    width: it hangs as a cantilever on its joint and is unsure for it, the part it hangs on carries a cantilever, and the
//    pull half of the couple is shown as what the fasteners hold, whatever mode the solver held it in;
//  - what a joint carries is said net, the couple beside it: before, the pressing half of the couple was said as what the
//    part hands on (207 kg for a shelf of 22 kg);
//  - a lever over two supports, the far one pulling, keeps its reading: the pull is shown, no doubt.
// Invented: a "Musterregal" of two sides, a batten and a shelf; a post and a rail on edge.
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
const { carriedByLines, translateFrom } = await import('../../src/renderer/src/services/contactText.ts')
const words = (lang) => translateFrom(JSON.parse(readFileSync(new URL(`../../src/renderer/src/i18n/${lang}.json`, import.meta.url), 'utf8')))

const board = (id, w, h, d, pos, extra = {}) => ({ id, name: id, width: w, height: h, depth: d,
  position: { x: pos[0], y: pos[1], z: pos[2] }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'fichte', color: '#fff', role: 'substructure', ...extra })
const screws = (quantity = 2, length = 80, diameter = 5) => [{ id: 's', type: 'wood_screw', diameter, length, quantity, headType: 'countersunk', material: 'steel' }]
const joint = (a, b, fasteners = screws()) => ({ id: `${a}-${b}`, type: 'screw', boardA: a, boardB: b, position: { x: 0, y: 0, z: 0 }, fasteners })
const run = (boards, joints) => { sim.clearStaticCache(); return sim.simulateStatics(boards, { payloadKg: 0, joints }) }
const reasons = (r) => (r.unsure ?? []).map((u) => u.reason)
const MPX = { materialId: 'multiplex-birke', role: 'carcass' }

/** A shelf 564 × 18 × 300 with 20 kg lying with its back 40 mm on one batten 40 × 40 screwed between two sides */
function shelfOnBatten(screwed) {
  const boards = [board('links', 18, 700, 300, [0, 0, 0], { ...MPX, grainDirection: 'height' }), board('rechts', 18, 700, 300, [582, 0, 0], { ...MPX, grainDirection: 'height' }),
    board('leiste', 564, 40, 40, [18, 300, 0], { grainDirection: 'width' }), board('boden', 564, 18, 300, [18, 340, 0], { ...MPX, grainDirection: 'depth', loadKg: 20 })]
  return run(boards, [joint('links', 'leiste'), joint('rechts', 'leiste'), ...(screwed ? [joint('boden', 'leiste', screws(3, 40, 4))] : [])])
}

test('0405: a shelf lying on one batten and screwed down into it hangs as a cantilever on that joint, and the pull in its screws is shown', () => {
  const s = shelfOnBatten(true)
  const shelf = s.results.get('boden'), batten = s.results.get('leiste')
  // before: a clean "ok" for both, the couple of some 185 kg inside the batten's 40 mm shown nowhere
  assert.deepEqual(reasons(shelf), ['eingespannt'])
  assert.deepEqual(reasons(batten), ['einspannung'])
  const pull = (shelf.pulls ?? []).find((p) => p.to === 'leiste')
  assert.ok(pull && pull.kg > 150, JSON.stringify(shelf.pulls))
  // what the joint carries is the shelf's 22 kg, the couple beside it
  const by = shelf.carriedBy.find((c) => c.to === 'leiste')
  assert.ok(Math.abs(by.kg - shelf.totalLoadN / 9.81) < 0.2, `${by.kg} kg`)
  assert.ok(Math.abs(by.couple - pull.kg) < 0.2, `${by.couple} kg`)
  assert.match(carriedByLines(shelf, words('en'), (id) => id)[0], /^to leiste: 22\.1 kg, by a joint, held as a couple that presses 18\d\.\d kg more and pulls 18\d\.\d kg – assumed/)
  assert.match(carriedByLines(shelf, words('de'), (id) => id)[0], /^an leiste: 22\.1 kg, durch eine Verbindung, gehalten als Kräftepaar, das 18\d\.\d kg mehr drückt und 18\d\.\d kg zieht – angenommen/)
  // only lying there, it has no adequate support, as before
  assert.equal(shelfOnBatten(false).results.get('boden').status, 'unsupported')
})

test('0405: a rail on edge screwed down onto one post top, the rest overhanging, is held by a couple too', () => {
  const boards = [board('pfosten', 60, 700, 60, [0, 0, 0], { grainDirection: 'height' }), board('arm', 400, 60, 40, [0, 700, 10], { grainDirection: 'width', loadKg: 30 })]
  const s = run(boards, [joint('arm', 'pfosten')])
  const arm = s.results.get('arm')
  // before: "ok" (25 %), the cantilever of 340 mm held by a couple inside the post's 60 mm without a word
  assert.equal(arm.cantilever, true)
  assert.ok(reasons(arm).includes('eingespannt'), JSON.stringify(arm.unsure))
  assert.ok(reasons(s.results.get('pfosten')).includes('einspannung'))
  assert.ok((arm.pulls ?? []).some((p) => p.to === 'pfosten' && p.kg > 50), JSON.stringify(arm.pulls))
})

test('0405 control: a lever over two posts, screwed down at both, keeps its reading: the far pull is shown, no doubt', () => {
  const boards = [board('p1', 60, 700, 60, [0, 0, 0], { grainDirection: 'height' }), board('p2', 60, 700, 60, [400, 0, 0], { grainDirection: 'height' }),
    board('arm', 800, 60, 40, [0, 700, 10], { grainDirection: 'width' }), board('gewicht', 60, 60, 40, [740, 760, 10], { materialId: 'stahl', weightKg: 30, role: 'appliance' })]
  const arm = run(boards, [joint('arm', 'p1'), joint('arm', 'p2')]).results.get('arm')
  assert.deepEqual(reasons(arm), [])
  const pull = (arm.pulls ?? []).find((p) => p.to === 'p1')
  assert.ok(pull && pull.kg > 10, JSON.stringify(arm.pulls))
  assert.ok(!(arm.carriedBy ?? []).some((c) => c.couple), JSON.stringify(arm.carriedBy))
})
