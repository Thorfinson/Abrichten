// A post is read in the plane its load comes from (decision 0409): a square post's own plane is only the thickness
// tie-break's choice (utils/boardFace, which the cut list and the drawings read and which stays as it is), and a
// rectangular post read only in its own plane saw a rail's load off its axis only where the rail met its narrow face.
// Read in both upright planes, rated by the worse, it reads the same whichever way the frame stands in the room.
// Invented: a frame "Musterregal" of two posts and a rail between them with 60 kg, screwed to both.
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
const screws = [{ id: 's', type: 'wood_screw', diameter: 5, length: 100, quantity: 2, headType: 'countersunk', material: 'steel' }]
const joint = (a, b) => ({ id: `${a}-${b}`, type: 'screw', boardA: a, boardB: b, position: { x: 0, y: 0, z: 0 }, fasteners: screws, fastenFrom: 'a' })
const run = (boards, joints) => { sim.clearStaticCache(); return sim.simulateStatics(boards, { payloadKg: 0, joints }) }

/** The frame along x or z; the post's size along the rail `a` and across it `b` */
function frame(along, [a, b]) {
  const at = (u, y, v) => (along === 'x' ? [u, y, v] : [v, y, u])
  const size = (u, h, v) => (along === 'x' ? [u, h, v] : [v, h, u])
  const mk = (id, u, y, v, su, h, sv, extra) => { const [w, hh, d] = size(su, h, sv); return board(id, w, hh, d, at(u, y, v), extra) }
  return run([mk('p1', 0, 0, 0, a, 700, b, { grainDirection: 'height' }), mk('p2', a + 880, 0, 0, a, 700, b, { grainDirection: 'height' }),
    mk('rail', a, 500, 0, 880, 60, 40, { grainDirection: along === 'x' ? 'width' : 'depth', loadKg: 60 })], [joint('p1', 'rail'), joint('p2', 'rail')])
}

test('0409: a square post reads the rail\'s load off its axis whichever way the frame stands', () => {
  const x = frame('x', [60, 60]).results.get('p1'), z = frame('z', [60, 60]).results.get('p1')
  // before: 2.66 % along x, 1.34 % along z, the rail's load read across the plane the tie-break gave the post
  assert.ok(Math.abs(x.uMax - z.uMax) < 1e-6, `${x.uMax} along x, ${z.uMax} along z`)
  assert.ok(x.uMax > 0.02)
})

test('0409: a rectangular post reads it in the plane it comes from, on its broad face too', () => {
  const read = (along, section) => frame(along, section).results.get('p1').uMax
  // before: 3.97 % where the rail met the post's narrow face, 2.00 % where it met its broad face
  for (const section of [[60, 40], [40, 60]]) {
    assert.ok(Math.abs(read('x', section) - read('z', section)) < 1e-6, `${section}`)
    assert.ok(read('x', section) > 0.03, `${section}: ${read('x', section)}`)
  }
})

test('0409 control: what a post hands on, and a panel\'s reading, stay those of its own plane', () => {
  // the rail's load reaches the floor through the posts as before, and a side panel 18 × 300 is read in its plane only
  const s = frame('x', [60, 60])
  assert.ok(Math.abs(s.balance.floorN - s.balance.inN) < 0.05)
  const side = run([board('seite', 18, 700, 300, [0, 0, 0], { materialId: 'multiplex-birke', grainDirection: 'height', loadKg: 20 })], []).results.get('seite')
  assert.deepEqual(side.field.axes, ['z', 'y'])
})
