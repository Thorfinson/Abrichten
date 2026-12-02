// The statics guide's worked numbers are the app's (audit findings N12, N13 of 2 Dec 2026): the minimum-thickness example
// said 39 mm where the app advises 41, and the placeholder rule for metal and glass thicker than 30 mm was stated without
// what it does to a part that is no appliance. The models are the guide's own, invented.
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
const { simulateStatics, boardWeightKg } = await import('../../src/renderer/src/services/static-sim.ts')
const { getMaterialById } = await import('../../src/renderer/src/data/materials.ts')

const guide = readFileSync(new URL('../../docs/user/statics.md', import.meta.url), 'utf8').replace(/\r\n/g, '\n')
const board = (id, w, h, d, pos, extra = {}) => ({ id, name: id, width: w, height: h, depth: d, position: { x: pos[0], y: pos[1], z: pos[2] }, rotation: { x: 0, y: 0, z: 0 }, color: '#fff', ...extra })
const SCREWS = [{ id: 's', type: 'wood_screw', diameter: 5, length: 80, quantity: 2, headType: 'countersunk', material: 'steel' }]
const joint = (a, b) => ({ id: `${a}-${b}`, type: 'screw', boardA: a, boardB: b, position: { x: 0, y: 0, z: 0 }, fasteners: SCREWS })

/** The guide's shelf: 800 mm between two sides, 300 deep, 20 kg payload */
function shelf(materialId, t, grainDirection) {
  const side = (id, x) => board(id, 18, 600, 300, [x, 0, 0], { materialId: 'multiplex-birke', grainDirection: 'height', role: 'carcass' })
  return simulateStatics([side('s1', -18), side('s2', 800), board('p', 800, t, 300, [0, 300, 0], { materialId, role: 'carcass', ...(grainDirection ? { grainDirection } : {}) })],
    { payloadKg: 20, joints: [joint('p', 's1'), joint('p', 's2')] }).results.get('p')
}
const one = (v) => v.toFixed(1)

test('the guide\'s minimum-thickness example says what the app computes', () => {
  const chip = shelf('spanplatte', 19)
  assert.equal(chip.status, 'critical')
  const said = /It uses only (\d+) % of its strength, but its final sag is ([\d.]+) mm against ([\d.]+) mm allowed\. It is Critical, with a minimum thickness of (\d+) mm\. The same shelf in birch plywood 18 mm with its grain along the span sags ([\d.]+) mm and is OK; with no grain direction set the check takes the worse way, the grain across the span, and gets ([\d.]+) mm, still OK\./.exec(guide)
  assert.ok(said, 'the example is in the guide')
  assert.equal(Number(said[1]), Math.round(chip.uMax * 100))
  assert.equal(said[2], one(chip.deflectionMm))
  assert.equal(said[3], one(chip.allowableDeflectionMm))
  assert.equal(Number(said[4]), chip.minThicknessMm)
  const along = shelf('multiplex-birke', 18, 'width'), none = shelf('multiplex-birke', 18)
  assert.deepEqual([along.status, none.status], ['ok', 'ok'])
  assert.equal(said[5], one(along.deflectionMm))
  assert.equal(said[6], one(none.deflectionMm))
})

test('the guide says what the 30 mm rule does to a thick metal part, with the app\'s numbers', () => {
  const steel = getMaterialById('stahl')
  const plate = (t) => board('plate', 600, t, 400, [0, 0, 0], { materialId: 'stahl' })
  const at30 = boardWeightKg(plate(30), steel)
  assert.ok(Math.abs(at30 - 0.6 * 0.03 * 0.4 * 7850) < 1e-6, 'at 30 mm it is weighed as steel')
  // at 31 mm it is an appliance placeholder: 200 kg/m³ of its box, and not rated
  const r = simulateStatics([board('floor', 800, 18, 600, [-100, 0, -100], { materialId: 'spanplatte' }), { ...plate(31), position: { x: 0, y: 18, z: 0 } }], { payloadKg: 0, joints: [] })
  assert.equal(r.results.get('plate'), undefined, 'a placeholder gets no row')
  const said = /a steel plate 600 × 400 that is 31 mm thick is a placeholder too, weighs ([\d.]+) kg \(200 kg\/m³ of its box, where the steel weighs (\d+) kg\)/.exec(guide)
  assert.ok(said, 'the rule and its consequence are in the guide')
  assert.equal(said[1], one(0.6 * 0.031 * 0.4 * 200))
  assert.equal(Number(said[2]), Math.round(0.6 * 0.031 * 0.4 * 7850))
})
