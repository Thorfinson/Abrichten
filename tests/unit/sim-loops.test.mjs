// Parts that hold each other in a loop (decisions 0310, 0311; S58).
//  - A sill that stands steadily on the rails under it carries the tall panel screwed to its side, which would tip on the
//    60 mm it stands on; the panel does not carry the sill. Then the frame has no loop, and its two processing orders agree.
//  - Where a loop is left and its two processing orders give a part two ratings, the part is "not known", with both, never
//    the worse as its rating; where both orders give the same rating, that rating stands.
// Invented: a bay "Musterküche" of battens, posts and a panel, and the plinth frame of tests/unit/sim-order.test.mjs.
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
const { notCheckedText, translateFrom } = await import('../../src/renderer/src/services/contactText.ts')
const words = (lang) => translateFrom(JSON.parse(readFileSync(new URL(`../../src/renderer/src/i18n/${lang}.json`, import.meta.url), 'utf8')))

const board = (id, w, h, d, pos, extra = {}) => ({ id, name: id, width: w, height: h, depth: d,
  position: { x: pos[0], y: pos[1], z: pos[2] }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'fichte', color: '#fff', ...extra })
const SCREWS = [{ id: 's', type: 'wood_screw', diameter: 5, length: 80, quantity: 2, headType: 'countersunk', material: 'steel' }]
const joint = (a, b) => ({ id: `${a}-${b}`, type: 'screw', boardA: a, boardB: b, position: { x: 0, y: 0, z: 0 }, fasteners: SCREWS })
const run = (boards, joints, payloadKg = 0) => { sim.clearStaticCache(); return sim.simulateStatics(boards, { payloadKg, joints }) }
const SUB = { role: 'substructure' }
const kgTo = (r, to) => r.reactions.filter((x) => x.to === to).reduce((s, x) => s + x.F, 0) / 9.81
const note = (r, reason) => (r.unsure ?? []).find((u) => u.reason === reason)

/**
 * A bay of the "Musterküche": two rails on the floor, a sill across them, a post on each end of the sill, a beam with
 * `beamKg` on the posts. A panel 18 × 740 × 520 stands beside the sill with its front 40 mm on the front rail, screwed to
 * the sill along its foot and to the front post along its front edge; `panelKg` is what it weighs with what hangs in it.
 * `ids`: other ids for the post and the panel, which end at the same height: the loop of sill, panel and post was broken
 * at the one that comes first by id.
 */
function bay({ beamKg = 80, panelKg = 200, ids = {} } = {}) {
  const post = ids.post ?? 'postFront', panel = ids.panel ?? 'panel'
  const boards = [
    board('railBack', 1200, 40, 60, [0, 0, 0], { grainDirection: 'width', ...SUB }),
    board('railFront', 1200, 40, 60, [0, 0, 540], { grainDirection: 'width', ...SUB }),
    board('sill', 60, 40, 600, [400, 40, 0], { grainDirection: 'depth', ...SUB }),
    board('postBack', 60, 700, 40, [400, 80, 0], { grainDirection: 'height', ...SUB }),
    board(post, 60, 700, 40, [400, 80, 560], { grainDirection: 'height', ...SUB }),
    board('beam', 60, 60, 600, [400, 780, 0], { grainDirection: 'depth', ...SUB, loadKg: beamKg }),
    board(panel, 18, 740, 520, [460, 40, 60], { materialId: 'multiplex-birke', grainDirection: 'height', role: 'carcass', weightKg: panelKg })
  ]
  const joints = [joint('sill', 'railBack'), joint('sill', 'railFront'), joint('postBack', 'sill'), joint(post, 'sill'),
    joint('beam', 'postBack'), joint('beam', post), joint(panel, 'sill'), joint(panel, post)]
  return { boards, joints, post, panel }
}

test('0310: a sill that stands on its rails carries the panel screwed to its side, and the panel is not held up by the sill', () => {
  const { boards, joints } = bay()
  const s = run(boards, joints)
  const sill = s.results.get('sill'), panel = s.results.get('panel')
  // before: the sill handed load to the panel (its side "ended" at the panel, as a shelf's end at a side), the panel hung on
  // the post, and the post stood on the sill: a loop, in which the panel pressed the front rail with 17.5 kN and pulled the
  // post up with 15 kN, of a bay that weighs 2.8 kN
  assert.ok(Math.abs(kgTo(sill, 'panel')) < 0.05, `the sill hands the panel ${kgTo(sill, 'panel').toFixed(1)} kg`)
  assert.ok(kgTo(panel, 'sill') > 100, `the panel hands the sill ${kgTo(panel, 'sill').toFixed(1)} kg of its 200`)
  // all of it reaches the floor through the two rails
  assert.equal(s.balance.droppedN, 0)
  assert.ok(Math.abs(s.balance.floorN - s.balance.inN) < 0.05, JSON.stringify(s.balance))
})

test('0310: the bay has no loop: nothing depends on a processing order, no part is unsure for a loop, and none is critical', () => {
  // before: the panel, the front post and the sill read critical (150 %, 129 %, 116 %) with the post first and 11 %, 25 %
  // and 2 % with the panel first
  for (const ids of [{}, { post: 'apost' }, { panel: 'apanel', post: 'zpost' }]) {
    const { boards, joints } = bay({ ids })
    const s = run(boards, joints)
    for (const r of s.results.values()) {
      assert.equal(note(r, 'wahl'), undefined, `${r.boardId}: depends on the order`)
      assert.equal(note(r, 'kreis'), undefined, `${r.boardId}: a loop that did not close`)
      assert.notEqual(r.status, 'critical', `${r.boardId}: ${Math.round(r.uMax * 100)} %`)
      assert.notEqual(r.status, 'notChecked', r.boardId)
    }
  }
})

test('0310: the same bay with other ids for the post and the panel gives the same ratings and loads', () => {
  const sig = (s, id) => { const r = s.results.get(id); return [r.status, Math.round(r.uMax * 1000), Math.round(r.totalLoadN * 10)] }
  const a = bay(), b = bay({ ids: { post: 'apost', panel: 'zpanel' } })
  const sa = run(a.boards, a.joints), sb = run(b.boards, b.joints)
  for (const id of ['sill', 'railBack', 'railFront', 'postBack', 'beam']) assert.deepEqual(sig(sb, id), sig(sa, id), id)
  assert.deepEqual(sig(sb, 'apost'), sig(sa, 'postFront'))
  assert.deepEqual(sig(sb, 'zpanel'), sig(sa, 'panel'))
})

test('0310 control: a shelf screwed between two sides is still carried by the sides, also where one side stands on one end only', () => {
  // the side "rechts" stands on a rail under its front 60 mm only: it would tip alone. The shelf has nothing under it but
  // the two sides, so it does not carry the side: the rule is for a part that stands without the other
  const boards = [
    board('links', 18, 700, 300, [0, 0, 0], { materialId: 'multiplex-birke', grainDirection: 'height' }),
    board('schiene', 200, 40, 60, [500, 0, 240], { grainDirection: 'width', ...SUB }),
    board('rechts', 18, 660, 300, [582, 40, 0], { materialId: 'multiplex-birke', grainDirection: 'height' }),
    board('boden', 564, 18, 300, [18, 400, 0], { materialId: 'multiplex-birke', grainDirection: 'width', loadKg: 20 })
  ]
  const s = run(boards, [joint('boden', 'links'), joint('boden', 'rechts')])
  const boden = s.results.get('boden')
  assert.ok(kgTo(boden, 'links') > 5 && kgTo(boden, 'rechts') > 5, `${kgTo(boden, 'links').toFixed(1)} / ${kgTo(boden, 'rechts').toFixed(1)} kg`)
})

// ── 0311: a loop that is left ───────────────────────────────────────────────────────────────────────────────────
/**
 * The plinth frame of tests/unit/sim-order.test.mjs with its cladding strip marked "carries nothing" (S58): a ring of
 * battens on shims, a sill along the front batten, a cross batten lying on the sill with one end only, a post on that end
 * and a panel with `panelKg` standing on 60 mm of the sill, screwed to the cross batten and the post. The cross batten
 * does not stand without the panel, so this loop is one: cross batten, post and panel carry each other.
 */
function loopFrame({ panelKg = 120, rename = (id) => id } = {}) {
  const b = (id, w, h, d, pos, x = {}) => board(rename(id), w, h, d, pos, x)
  const shim = (id, w, d, x, z) => b(id, w, 10, d, [x, 0, z], { materialId: 'hdf', role: 'plinth' })
  const boards = [
    b('ringFront', 2000, 60, 40, [40, 10, 500], { grainDirection: 'width', ...SUB }),
    b('ringSide', 40, 60, 460, [2000, 10, 40], { grainDirection: 'depth', ...SUB }),
    b('ringBack', 2040, 60, 40, [0, 10, 0], { grainDirection: 'width', ...SUB }),
    b('ringLeft', 40, 60, 2000, [0, 10, 40], { grainDirection: 'depth', ...SUB }),
    shim('shimF', 60, 40, 1980, 500), shim('shimL1', 40, 60, 0, 100), shim('shimL2', 40, 60, 0, 1900),
    shim('shimF2', 60, 40, 1100, 500), shim('shimF3', 60, 40, 40, 500),
    b('sill', 1980, 40, 60, [60, 70, 480], { grainDirection: 'width', ...SUB }),
    b('cross', 60, 40, 600, [1100, 110, 0], { grainDirection: 'depth', ...SUB }),
    b('post', 60, 700, 40, [1100, 150, 560], { grainDirection: 'height', ...SUB }),
    b('panel', 18, 740, 520, [1160, 110, 60], { materialId: 'multiplex-birke', grainDirection: 'height', role: 'carcass', weightKg: panelKg }),
    b('strip', 1400, 110, 12, [600, 0, 540], { materialId: 'mdf', role: 'plinth', carriesNothing: true })
  ]
  const j = (a, c) => joint(rename(a), rename(c))
  const joints = [j('ringBack', 'ringSide'), j('ringBack', 'ringLeft'), j('ringFront', 'ringSide'), j('ringFront', 'ringLeft'),
    j('ringFront', 'sill'), j('ringSide', 'sill'), j('sill', 'cross'), j('cross', 'post'), j('cross', 'panel'), j('post', 'panel'),
    j('strip', 'sill'), j('strip', 'ringFront')]
  return { boards, joints }
}
const RATED = ['ok', 'warning', 'critical']
const loopOf = (r) => (r.notChecked?.reason === 'loop' ? r.notChecked : undefined)

test('0311: a part the two orders of a loop rate differently is not known, with both ratings, and is not counted as critical', () => {
  const { boards, joints } = loopFrame()
  const s = run(boards, joints)
  // before: the side batten read critical, 250 % (the other order 3 %), the sill 136 % (3 %), the cross batten 194 % (0 %):
  // the worse of two states, as a rating. (The front batten's 193 % was a peak at the edge of a shim; rated by its
  // sections, decision 0314, it is ok in both orders.)
  const open = [...s.results.values()].filter(loopOf)
  assert.ok(open.length >= 3, `parts not known for the loop: ${open.map((r) => r.boardId).join(', ')}`)
  for (const r of open) {
    const ways = loopOf(r).ways
    assert.equal(r.status, 'notChecked', r.boardId)
    assert.equal(ways.length, 2)
    assert.notEqual(ways[0].status, ways[1].status, `${r.boardId}: ${JSON.stringify(ways)}`)
    // the worse first, and the numbers shown are its numbers
    assert.ok(Math.abs(r.uMax - ways[0].uMax) < 1e-9, r.boardId)
  }
  for (const id of ['ringSide', 'sill', 'cross']) assert.ok(loopOf(s.results.get(id)), `${id}: ${s.results.get(id).status}`)
  // what is counted as failing is what fails either way
  assert.equal(s.critical, [...s.results.values()].filter((r) => r.status === 'critical').length)
  for (const r of s.results.values()) {
    const other = note(r, 'wahl')
    if (r.status === 'critical' && other) assert.ok(other.uOther >= 1, `${r.boardId}: critical at ${Math.round(r.uMax * 100)} %, the other order ${Math.round(other.uOther * 100)} %`)
  }
})

test('0311: it says so in words: not known, depends on where the loop is broken, between the two', () => {
  const { boards, joints } = loopFrame()
  const r = run(boards, joints).results.get('ringSide')
  const en = notCheckedText(r, words('en')), de = notCheckedText(r, words('de'))
  assert.match(en, /^not known: .*loop.*critical.*\d+ %.*ok.*\d+ %/)
  assert.match(de, /^nicht bekannt: .*Kreis.*kritisch.*\d+ %.*ok.*\d+ %/)
})

test('0311: a part that fails in both orders of the loop stays critical, and says that the other order fails too', () => {
  // the panel with 900 kg: the front batten bends over its shims whichever way the loop is broken
  const { boards, joints } = loopFrame({ panelKg: 900 })
  const s = run(boards, joints)
  const both = [...s.results.values()].filter((r) => r.status === 'critical' && note(r, 'wahl'))
  assert.ok(both.length >= 1, `critical in both orders: ${both.map((r) => r.boardId).join(', ') || 'none'}`)
  for (const r of both) assert.ok(note(r, 'wahl').uOther >= 1, `${r.boardId}: the other order ${Math.round(note(r, 'wahl').uOther * 100)} %`)
  assert.ok(s.critical >= both.length)
})

test('0311: the two orders turned round (other ids) give the same parts as not known, with the same two ratings', () => {
  const sig = (s, id) => { const r = s.results.get(id); return [r.status, Math.round(r.uMax * 1000), loopOf(r)?.ways.map((w) => [w.status, Math.round(w.uMax * 1000)]) ?? null] }
  const a = loopFrame(), b = loopFrame({ rename: (id) => (id === 'post' ? 'zpost' : id === 'panel' ? 'apanel' : id) })
  const sa = run(a.boards, a.joints), sb = run(b.boards, b.joints)
  for (const id of ['ringFront', 'ringSide', 'sill', 'cross']) assert.deepEqual(sig(sb, id), sig(sa, id), id)
})

test('0311 control: where both orders give the same rating, the part keeps it and names the other value', () => {
  // the frame without the mark and with a light panel: the battens are ok either way
  const { boards, joints } = loopFrame({ panelKg: 10 })
  const s = run(boards.map((x) => (x.id === 'strip' ? { ...x, carriesNothing: undefined } : x)), joints)
  for (const id of ['ringFront', 'ringSide', 'sill']) {
    const r = s.results.get(id)
    assert.ok(RATED.includes(r.status), `${id}: ${r.status}`)
    assert.equal(loopOf(r), undefined, id)
  }
})
