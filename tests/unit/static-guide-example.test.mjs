// The statics guide's worked numbers are the app's (audit findings N12, N13 of 2 Dec 2026): the minimum-thickness example
// said 39 mm where the app advises 41, and the placeholder rule for metal and glass thicker than 30 mm was stated without
// what it does to a part that is no appliance (since decision 0471 such a part is not checked until its weight or its role says
// what it is). The models are the guide's own, invented.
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
  const onFloor = (t, extra = {}) => simulateStatics([board('floor', 800, 18, 600, [-100, 0, -100], { materialId: 'spanplatte' }), { ...plate(t), ...extra, position: { x: 0, y: 18, z: 0 } }], { payloadKg: 0, joints: [] }).results.get('plate')
  const steelPlate = onFloor(30)
  assert.ok(steelPlate && !steelPlate.appliance && steelPlate.model === 'plate', 'at 30 mm it is rated as a steel plate')
  // at 31 mm the model does not say whether it is solid, a tube or a box: not checked, counted with 200 kg/m³ of its box
  const r = onFloor(31), solid = Math.round(0.6 * 0.031 * 0.4 * 7850)
  assert.equal(r.status, 'notChecked')
  assert.equal(r.notChecked.reason, 'thickMetal')
  assert.ok(!r.appliance, 'no role says that it is an appliance')
  assert.ok(Math.abs(r.ownKg - 0.6 * 0.031 * 0.4 * 200) < 1e-9, `its placeholder weight: ${r.ownKg} kg`)
  const said = /a steel plate 600 × 400 that is 31 mm thick is not checked and counts with ([\d.]+) kg \(200 kg\/m³ of its box\); enter its (\d+) kg/.exec(guide)
  assert.ok(said, 'the rule and what to do are in the guide')
  assert.equal(said[1], one(r.ownKg))
  assert.equal(Number(said[2]), solid)
  // with its weight entered it is computed as a steel plate; with the role of a built-in appliance it is a placeholder
  const weighed = onFloor(31, { weightKg: solid }), oven = onFloor(31, { role: 'appliance' })
  assert.deepEqual([weighed.status, weighed.model, Math.round(weighed.ownKg)], ['ok', 'plate', solid])
  assert.deepEqual([oven.status, oven.appliance, oven.model], ['ok', true, 'none'])
})
