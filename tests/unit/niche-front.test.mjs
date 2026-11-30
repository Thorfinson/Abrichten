// The niche's front (decision 0300): the depth of an appliance's niche runs from the part behind it to the frontmost
// front face of the parts that frame it at the sides — on each side every part there, not the first one found, and the
// bay's posts a few millimetres behind a rail that stands proud at the floor too. The order of the parts in the file
// decides nothing. Invented bay of a built-under appliance, "Musterküche".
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
const { installationCheck } = await import('../../src/renderer/src/utils/installation.ts')

const bd = (id, x0, x1, y0, y1, z0, z1, extra = {}) => ({ id, name: id, width: x1 - x0, height: y1 - y0, depth: z1 - z0,
  position: { x: x0, y: y0, z: z0 }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', color: '#fff', ...extra })

/** A built-under appliance 600 × 820 × 560 standing on the floor, its back 2 mm in front of the back panel (front face z 10) */
const appliance = (extra = {}) => bd('einbaugeraet', 0, 600, 0, 820, 12, 572, { role: 'appliance', installation: { niche: { depth: { min: 570 }, width: { min: 600 } } }, ...extra })
const back = bd('rueckwand', -50, 650, 0, 900, 0, 10)
// left: at the floor a recessed plinth rail and a plinth facing in front of it, 2 mm from the appliance; above them the
// bay's two posts, 3 mm further off, the front one with its front face 580 from z 0
const left = [
  bd('sockel-a', -40, -2, 0, 80, 10, 520), bd('blende-a', -40, -2, 0, 80, 520, 540),
  bd('pfosten-a-hinten', -45, -5, 80, 820, 10, 50), bd('pfosten-a-vorn', -45, -5, 80, 820, 540, 580)
]
// right: the wall post and the front post of the bay, in one plane
const right = [bd('pfosten-b-hinten', 605, 645, 0, 820, 10, 50), bd('pfosten-b-vorn', 605, 645, 0, 820, 540, 580)]

/** Every order of a list */
function* orders(list) {
  if (list.length <= 1) { yield list; return }
  for (let i = 0; i < list.length; i++) for (const rest of orders([...list.slice(0, i), ...list.slice(i + 1)])) yield [list[i], ...rest]
}
const depthOf = (c) => c.niche.find((n) => n.dim === 'depth')

test('the niche is as deep as the frontmost front face of the parts beside it, in every order of the parts', () => {
  const seen = new Set()
  for (const sides of orders([...left, ...right])) {
    const c = installationCheck(appliance(), [back, ...sides])
    const d = depthOf(c)
    seen.add(JSON.stringify([d.value, d.state, d.ends, c.niche.find((n) => n.dim === 'width').ends]))
  }
  // before, the first part found in one plane decided: the plinth rail (510) or the wall post (40) in some orders
  assert.equal(seen.size, 1, [...seen].join('\n'))
  const c = installationCheck(appliance(), [back, ...left, ...right])
  const d = depthOf(c)
  assert.deepEqual([d.value, d.state], [570, 'ok'])
  // from the back panel's face toward the room to the front post's front face; of the two front posts in one plane the
  // one that overlaps the appliance most is named (the right one reaches down to the floor)
  assert.deepEqual(d.ends, { a: { boardId: 'rueckwand', face: '+z' }, b: { boardId: 'pfosten-b-vorn', face: '+z' }, at: [10, 580] })
  // the width stays the clear width at the floor, between the plinth (2 mm off) and the posts on the right (5 mm off)
  assert.equal(c.niche.find((n) => n.dim === 'width').value, 607)
})

test('the bay\'s post a few millimetres behind a rail that stands proud at the floor frames the niche; a part farther off does not', () => {
  // only the left side: the plinth parts at the nearest plane end at 540, the front post 3 mm behind them at 580
  for (const sides of orders(left)) assert.equal(depthOf(installationCheck(appliance(), [back, ...sides])).value, 570)
  // a tall side 15 mm off with its front at 650 is no side of this niche, and the plinth parts alone are what frames it
  const tall = bd('hochschrank', -60, -17, 0, 820, 10, 650)
  const plinth = left.slice(0, 2)
  const d = depthOf(installationCheck(appliance(), [back, tall, ...plinth]))
  assert.deepEqual([d.value, d.state, d.ends.b.boardId], [530, 'out', 'blende-a'])
})

test('a niche facing +x reads the same parts the same way', () => {
  // the same bay turned so that the appliance faces +x: x ↔ z swapped
  const swap = (b) => ({ ...b, width: b.depth, depth: b.width, position: { x: b.position.z, y: b.position.y, z: b.position.x } })
  const parts = [back, ...left, ...right].map(swap)
  const seen = new Set()
  for (const k of [0, 1, 2, 3, 4, 5, 6]) {
    const sides = [...parts.slice(k), ...parts.slice(0, k)].reverse()
    seen.add(depthOf(installationCheck(swap(appliance({ front: '+x' })), sides)).value)
  }
  assert.deepEqual([...seen], [570])
})

test('of several parts in one plane the one that overlaps the appliance most is named; on a fixing side one it is joined to', () => {
  // on the left, in one plane: a plinth strip at the floor and the side wall over the whole height
  const strip = bd('a-leiste', -18, 0, 0, 100, 10, 580), side = bd('z-seite', -18, 0, 0, 900, 10, 580)
  const fixed = appliance({ installation: { niche: { width: { min: 600 } }, fixings: [{ side: '-x' }] } })
  const far = bd('rechts', 600, 618, 0, 900, 10, 580)
  const joint = (b) => ({ id: `j-${b}`, type: 'screw', boardA: 'einbaugeraet', boardB: b, position: { x: 0, y: 0, z: 0 }, fasteners: [] })
  for (const sides of orders([strip, side, far])) {
    const c = installationCheck(fixed, [back, ...sides])
    // the width's end on the left: the side wall, which forms most of that side, whichever comes first in the file
    assert.equal(c.niche[0].ends.a.boardId, 'z-seite')
    assert.deepEqual(c.fixings.map((f) => [f.partId, f.jointId ?? null]), [['z-seite', null]])
    // joined to the strip only: the strip is the part it is fixed to, and the fixing has its joint
    assert.deepEqual(installationCheck(fixed, [back, ...sides], [joint('a-leiste')]).fixings.map((f) => [f.partId, f.jointId]), [['a-leiste', 'j-a-leiste']])
  }
})
