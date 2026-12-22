// The statics view in three levels (backlog "A statics view in three levels"): what each level says is put
// together from the one simulation, never computed anew (utils/staticLevels). Known answers on an invented shelf
// unit "Musterregal":
//  - level 1: the count by rating adds up to the parts, unsure and not checked are counted apart; the answer
//    says "fails" for a part without support, never "holds" while a part is not checked;
//  - level 2: the chain from the shelf runs through both side panels to the floor; from a part without support
//    it ends at once; the places to look at come worst first;
//  - level 3: what to do follows the simulation's own answers (no support, a thicker part).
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
const { simulateStatics } = await import('../../src/renderer/src/services/static-sim.ts')
const { staticCounts, staticAnswer, loadChain, chainIds, problemPlaces, adviceFor } = await import('../../src/renderer/src/utils/staticLevels.ts')

const board = (id, w, h, d, pos, extra = {}) => ({
  id, name: id, width: w, height: h, depth: d,
  position: { x: pos[0], y: pos[1], z: pos[2] }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex-birke', color: '#fff', ...extra
})
const screw = (a, b) => ({ id: `${a}-${b}`, type: 'screw', boardA: a, boardB: b, position: { x: 0, y: 0, z: 0 },
  fasteners: [{ id: 's', type: 'wood_screw', diameter: 4, length: 40, quantity: 4, headType: 'countersunk', material: 'steel' }] })
/** Two side panels on the floor and a shelf screwed between them at 400; optionally a loose board floating above */
function musterregal({ loose = false, unknownMaterial = false, heavy = false } = {}) {
  const boards = [
    board('links', 18, 720, 300, [0, 0, 0]),
    board('rechts', 18, 720, 300, [582, 0, 0]),
    board('fach', 564, 19, 300, [18, 400, 0], { ...(unknownMaterial ? { materialId: 'gibt-es-nicht' } : {}), ...(heavy ? { loadKg: 900 } : {}) }),
    ...(loose ? [board('lose', 400, 18, 300, [100, 900, 0])] : [])
  ]
  return simulateStatics(boards, { payloadKg: 20, joints: [screw('fach', 'links'), screw('fach', 'rechts')] })
}

test('level 1: the count by rating adds up, unsure and not checked apart; the answer never says "the parts hold" while unsure', () => {
  const sim = musterregal()
  const c = staticCounts(sim)
  assert.equal(c.critical + c.unsupported + c.warning + c.ok + c.notChecked, sim.results.size)
  assert.equal(staticAnswer(sim).verdict === 'partsHold' || staticAnswer(sim).verdict === 'warnings', true, JSON.stringify(staticAnswer(sim)))
  // a part without support fails, and it is named first
  const loose = musterregal({ loose: true })
  const a = staticAnswer(loose)
  assert.equal(a.verdict, 'fails')
  assert.deepEqual(a.fails[0], { kind: 'unsupported', count: 1 })
  // a part whose material is not known is not checked: never a plain "the parts hold"
  const unknown = musterregal({ unknownMaterial: true })
  assert.equal(staticCounts(unknown).notChecked, 1)
  const u = staticAnswer(unknown)
  assert.notEqual(u.verdict, 'partsHold')
  assert.ok(u.doubts.some((d) => d.kind === 'notChecked' && d.count === 1), JSON.stringify(u))
})

test('level 1: a part that breaks is counted with its utilisation', () => {
  const sim = musterregal({ heavy: true })
  const a = staticAnswer(sim)
  assert.equal(a.verdict, 'fails')
  const crit = a.fails.find((f) => f.kind === 'critical')
  assert.ok(crit && crit.count >= 1 && crit.u >= 100, JSON.stringify(a))
})

test('level 2: the chain from the shelf runs through both side panels to the floor', () => {
  const sim = musterregal()
  const chain = loadChain(sim, 'fach')
  assert.equal(chain.reachesFloor, true)
  assert.deepEqual(chain.endsIn, [])
  assert.deepEqual([...chainIds(chain)].sort(), ['fach', 'links', 'rechts'])
  const first = chain.links[0]
  assert.equal(first.id, 'fach')
  assert.equal(first.depth, 0)
  assert.deepEqual(first.to.map((t) => t.id).sort(), ['links', 'rechts'])
  // what the shelf hands on is what it carries (its weight and the payload), half to each side
  const total = sim.results.get('fach').totalLoadN / 9.81
  const handed = first.to.reduce((s, t) => s + t.kg, 0)
  assert.ok(Math.abs(handed - total) < 0.3, `${handed} ≠ ${total}`)
  for (const side of chain.links.slice(1)) {
    assert.equal(side.depth, 1)
    assert.ok(side.to.some((t) => t.id === null && t.kg > 0), `${side.id} stands on the floor`)
    assert.equal(side.ends, false)
  }
})

test('level 2: a part lying on the floor hands its load to the floor, it does not end the chain', () => {
  // a plinth on the floor and a box resting on it: the plinth is not bent and hands no reactions of its own
  const sim = simulateStatics([board('sockel', 600, 80, 300, [0, 0, 0]), board('kiste', 300, 200, 200, [100, 80, 50])], { payloadKg: 0 })
  const chain = loadChain(sim, 'kiste')
  assert.equal(chain.reachesFloor, true, JSON.stringify(chain))
  const plinth = chain.links.find((l) => l.id === 'sockel')
  assert.ok(plinth, JSON.stringify(chain))
  assert.equal(plinth.ends, false)
  assert.equal(plinth.to[0].id, null)
  assert.ok(plinth.to[0].kg > 0)
})

test('level 2: from a part without support the chain ends at once; the places come worst first', () => {
  const sim = musterregal({ loose: true })
  const chain = loadChain(sim, 'lose')
  assert.equal(chain.reachesFloor, false)
  assert.deepEqual(chain.endsIn, ['lose'])
  assert.equal(chain.links.length, 1)
  assert.equal(chain.links[0].ends, true)
  const places = problemPlaces(sim)
  assert.equal(places[0].id, 'lose')
  assert.equal(places[0].kind, 'unsupported')
  const heavy = problemPlaces(musterregal({ heavy: true, loose: true }))
  assert.deepEqual(heavy.slice(0, 2).map((p) => p.kind), ['critical', 'unsupported'])
})

test('level 3: what to do follows the simulation: a support for a loose part, thicker for one that breaks, nothing for a fine one', () => {
  const loose = musterregal({ loose: true })
  assert.deepEqual(adviceFor(loose.results.get('lose'), []).map((a) => a.code), ['support'])
  const heavy = musterregal({ heavy: true })
  const advice = adviceFor(heavy.results.get('fach'), [])
  const thicker = advice.find((a) => a.code === 'thicker' || a.code === 'thickerNoHelp')
  assert.ok(thicker, JSON.stringify(advice))
  if (thicker.code === 'thicker') assert.ok(thicker.min > thicker.now)
  const fine = musterregal()
  const side = fine.results.get('links')
  if (side.status === 'ok' && !side.loadPath) assert.deepEqual(adviceFor(side, []).map((a) => a.code), ['nothing'])
})
