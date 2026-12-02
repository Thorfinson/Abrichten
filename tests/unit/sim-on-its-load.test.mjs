// A part is not rated as hanging on what lies on it where it has a support of its own (decision 0315).
//  - A batten under a top, screwed to it from above, with a post under one end only: it hung on the top for the rest and
//    read "ok" with its own weight. Whether it carries the top or hangs on it is not known, and it says so.
//  - With a support at both ends it stands and carries the top; with none of its own it hangs under the top, as before.
//  - A support of its own is not a part that rests on it and does not stand without it.
//  - A contact at its free end that a connection would make its second support is reported as needed.
// Invented: a "Musterregal" of two sides and a top, a batten on edge under the top, posts under the batten.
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
const { notCheckedText, contactText, translateFrom } = await import('../../src/renderer/src/services/contactText.ts')
const words = (lang) => translateFrom(JSON.parse(readFileSync(new URL(`../../src/renderer/src/i18n/${lang}.json`, import.meta.url), 'utf8')))

const board = (id, w, h, d, pos, extra = {}) => ({ id, name: id, width: w, height: h, depth: d,
  position: { x: pos[0], y: pos[1], z: pos[2] }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'fichte', color: '#fff', role: 'substructure', ...extra })
const SCREWS = [{ id: 's', type: 'wood_screw', diameter: 5, length: 80, quantity: 2, headType: 'countersunk', material: 'steel' }]
const joint = (a, b) => ({ id: `${a}-${b}`, type: 'screw', boardA: a, boardB: b, position: { x: 0, y: 0, z: 0 }, fasteners: SCREWS })
const run = (boards, joints) => { sim.clearStaticCache(); return sim.simulateStatics(boards, { payloadKg: 0, joints }) }
const kgTo = (r, to) => r.reactions.filter((x) => x.to === to).reduce((s, x) => s + x.F, 0) / 9.81
const MPX = { materialId: 'multiplex-birke', role: 'carcass' }

/**
 * Two sides 18 × 700 × 300, a top 600 × 18 × 300 with 20 kg screwed onto them, and a batten 400 × 40 × 30 on edge under the
 * top, screwed to it from above; it does not reach the sides. `posts`: a post under its left end ('L'), its right end
 * ('R'). `rail`: a rail on two posts of its own across the batten's right end, which touches its side; `railJoint`: that
 * end screwed to the rail. `cross`: a short batten from a beam behind the unit to the batten's side, screwed to both.
 */
function unit({ posts = ['L'], rail = false, railJoint = false, cross = false, sides = true } = {}) {
  const post = (id, x, z) => board(id, 30, 660, 30, [x, 0, z], { grainDirection: 'height' })
  const boards = [
    ...(sides ? [board('links', 18, 700, 300, [0, 0, 0], { ...MPX, grainDirection: 'height' }), board('rechts', 18, 700, 300, [582, 0, 0], { ...MPX, grainDirection: 'height' })] : []),
    board('deckel', 600, 18, 300, [0, 700, 0], { ...MPX, grainDirection: 'width', loadKg: 20 }),
    board('leiste', 400, 40, 30, [100, 660, 130], { grainDirection: 'width' }),
    ...(posts.includes('L') ? [post('pfostenL', 100, 130)] : []), ...(posts.includes('R') ? [post('pfostenR', 470, 130)] : []),
    ...(rail ? [board('riegel', 30, 40, 300, [500, 660, 0], { grainDirection: 'depth' }), post('pfostenV', 500, 0), post('pfostenH', 500, 270)] : []),
    ...(cross ? [board('quer', 30, 40, 130, [400, 660, 0], { grainDirection: 'depth' }), board('hinten', 564, 40, 30, [18, 660, -30], { grainDirection: 'width' }),
      post('pfostenA', 18, -30), post('pfostenB', 552, -30)] : [])
  ]
  const joints = [
    ...(sides ? [joint('deckel', 'links'), joint('deckel', 'rechts')] : []), joint('leiste', 'deckel'),
    ...(posts.includes('L') ? [joint('leiste', 'pfostenL')] : []), ...(posts.includes('R') ? [joint('leiste', 'pfostenR')] : []),
    ...(rail ? [joint('riegel', 'pfostenV'), joint('riegel', 'pfostenH'), joint('riegel', 'deckel'), ...(railJoint ? [joint('leiste', 'riegel')] : [])] : []),
    ...(cross ? [joint('hinten', 'pfostenA'), joint('hinten', 'pfostenB'), joint('quer', 'hinten'), joint('quer', 'leiste')] : [])
  ]
  return run(boards, joints)
}
const onItsLoad = (r) => (r.notChecked?.reason === 'onItsLoad' ? r.notChecked : undefined)

test('0315: a batten with a post under one end that hangs for the rest on the top lying on it is not known, not "ok" with its own weight', () => {
  const s = unit()
  const batten = s.results.get('leiste'), top = s.results.get('deckel')
  // before: status ok, 0.0 %, 0.2 kg: its own weight, handed up into the top it was drawn to carry
  assert.equal(batten.status, 'notChecked')
  assert.deepEqual(onItsLoad(batten), { reason: 'onItsLoad', on: ['deckel'], own: ['pfostenL'] })
  // its numbers are those of hanging: its own weight, most of it up into the top
  assert.ok(Math.abs(batten.totalLoadN / 9.81 - batten.ownKg) < 0.01, `${batten.totalLoadN / 9.81} kg`)
  assert.ok(kgTo(batten, 'deckel') > 0.1)
  // the top is rated without the batten, on its two sides: nothing is counted that is not known
  assert.equal(top.status, 'ok')
  assert.ok(Math.abs(kgTo(top, 'leiste')) < 0.05 && kgTo(top, 'links') > 10 && kgTo(top, 'rechts') > 10)
  // it is not counted as failing, and the load balance closes
  assert.deepEqual([s.critical, s.warning, s.unsupported], [0, 0, 0])
  assert.ok(Math.abs(s.balance.floorN - s.balance.inN) < 0.05, JSON.stringify(s.balance))
})

test('0315: it says so in words: not known, a support of its own at one place only, what to give it', () => {
  const r = unit().results.get('leiste')
  assert.match(notCheckedText(r, words('en')), /^not known: it has a support of its own at one place only, and for the rest it is held by the part that lies on it\. .*computed as hanging, with its own weight only\. Give it a support at its other end/)
  assert.match(notCheckedText(r, words('de')), /^nicht bekannt: es hat nur an einer Stelle ein eigenes Auflager und wird sonst von dem Teil gehalten, das auf ihm liegt\. .*Mit einem Auflager am anderen Ende/)
})

test('0315: with a post under each end the batten stands and carries the top', () => {
  const s = unit({ posts: ['L', 'R'] })
  const batten = s.results.get('leiste'), top = s.results.get('deckel')
  assert.equal(batten.status, 'ok')
  assert.equal(onItsLoad(batten), undefined)
  assert.ok(kgTo(top, 'leiste') > 10, `the top hands the batten ${kgTo(top, 'leiste').toFixed(1)} kg`)
  assert.ok(kgTo(batten, 'pfostenL') > 5 && kgTo(batten, 'pfostenR') > 5)
  assert.ok(Math.abs(kgTo(batten, 'deckel')) < 0.05, 'and it hands nothing up into the top')
})

test('0315: a batten with no support of its own hangs under the top, as before; under a top nothing else holds, nothing holds either', () => {
  // screwed under a top that lies on two sides: a real hanging part, its weight goes up into the top
  const hung = unit({ posts: [] })
  assert.equal(hung.results.get('leiste').status, 'ok')
  assert.ok(Math.abs(kgTo(hung.results.get('leiste'), 'deckel') - hung.results.get('leiste').ownKg) < 0.01)
  // the same batten and top without the sides: nothing holds the batten, and the top's load ends in it
  const none = unit({ posts: [], sides: false })
  assert.equal(none.results.get('leiste').status, 'unsupported')
  assert.equal(none.results.get('leiste').unsupported, 'nothing')
  assert.deepEqual(none.results.get('deckel').loadPath, { endsIn: ['leiste'], chain: ['leiste'], why: 'nothing' })
  assert.ok(none.balance.stuckN > 200, JSON.stringify(none.balance))
})

test('0315: a part that rests on the batten and does not stand without it is no support of the batten\'s own', () => {
  // a short batten from a beam behind the unit to the batten's side, screwed to both: it stands only with the batten, so
  // its end does not make the batten "held at two places"
  const s = unit({ cross: true })
  const batten = s.results.get('leiste')
  assert.equal(batten.status, 'notChecked')
  assert.deepEqual(onItsLoad(batten).own, ['pfostenL'])
  assert.ok(Math.abs(kgTo(batten, 'quer')) > 0.01, 'although it is computed as held there too')
})

test('0315: the contact at its free end is reported as needed, and joined there the batten carries the top', () => {
  // a rail on two posts across the batten's free end, which touches the rail's side without a joint
  const open = unit({ rail: true })
  assert.equal(open.results.get('leiste').status, 'notChecked')
  const report = open.contacts.find((c) => c.a === 'leiste' && c.b === 'riegel')
  assert.equal(report.class, 'unproven')
  assert.deepEqual(report.why, { code: 'joinHelps', board: 'leiste', without: 'notChecked', with: 'ok' })
  assert.match(contactText(report, words('en'), (id) => id).line, /leiste needs it: without a connection not checked, with one ok/)
  // screwed to the rail it has its two supports: the post and the rail
  const joined = unit({ rail: true, railJoint: true })
  const batten = joined.results.get('leiste')
  assert.equal(batten.status, 'ok')
  assert.ok(kgTo(batten, 'pfostenL') > 3 && kgTo(batten, 'riegel') > 3, `${kgTo(batten, 'pfostenL').toFixed(1)} / ${kgTo(batten, 'riegel').toFixed(1)} kg`)
  assert.ok(kgTo(joined.results.get('deckel'), 'leiste') > 5)
})

test('0315 control: a cleat screwed to a side along its length, under a shelf that is also screwed to the sides, keeps its rating', () => {
  // the cleat's own joint holds it along its whole length, so it carries the shelf that lies on it and is screwed to it
  // (decision 0404); before, it hung on the shelf it carries, and only its rating was guarded
  const side = (id, x) => board(id, 19, 700, 300, [x, 0, 0], { ...MPX, grainDirection: 'height' })
  const boards = [side('links', 0), side('rechts', 781),
    board('auflageL', 40, 20, 300, [19, 380, 0], { grainDirection: 'depth' }), board('auflageR', 40, 20, 300, [741, 380, 0], { grainDirection: 'depth' }),
    board('boden', 762, 19, 300, [19, 400, 0], { ...MPX, grainDirection: 'width', loadKg: 20 })]
  const s = run(boards, [joint('auflageL', 'links'), joint('auflageR', 'rechts'), joint('boden', 'auflageL'), joint('boden', 'auflageR'), joint('boden', 'links'), joint('boden', 'rechts')])
  for (const id of ['auflageL', 'auflageR']) {
    const r = s.results.get(id)
    assert.equal(r.status, 'ok', id)
    assert.ok(Math.abs(kgTo(r, 'boden')) < 0.05, `${id} hands nothing up into the shelf`)
    assert.ok(kgTo(s.results.get('boden'), id) > 1, `the shelf rests on ${id}`)
  }
})
