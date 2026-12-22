// Guards decision 0471 for thick metal and glass: a part over 30 mm thick is an appliance placeholder by its part role, not by
// its thickness. Before, a solid steel bar 40 mm thick was taken for an appliance: "ok" under 900 kg, never computed, and
// weighed at a fortieth. Now it is not checked until its weight says that it is solid (then it is computed) or its role says
// that it is an appliance; the appliance presets have that role, and appliances drawn before they had it stay placeholders.
// Invented parts of a "Musterregal".
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { app, translator } from '../../scripts/lib/app.mjs'

const { simulateStatics, bulkOf, boardWeightKg, solidWeightKg, takesPayload } = await app('renderer/src/services/static-sim.ts')
const { boardPresets, presetToBoard } = await app('renderer/src/data/board-presets.ts')
const { getMaterialById, permanentMaterial } = await app('renderer/src/data/materials.ts')
const { notCheckedText } = await app('renderer/src/services/contactText.ts')
const { evaluate } = await app('renderer/src/utils/evaluation.ts')

const steel = getMaterialById('stahl')
const board = (id, w, h, d, pos, extra = {}) => ({
  id, name: id, width: w, height: h, depth: d,
  position: { x: pos[0], y: pos[1], z: pos[2] }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'stahl', color: '#fff', ...extra
})
const block = (id, x) => board(id, 40, 200, 40, [x, 0, 0], { materialId: 'eiche', grainDirection: 'height' })
/** A bar 40 × 40, 1 m long, on two oak blocks, with 900 kg on it */
const bar = (extra = {}) => board('bar', 1000, 40, 40, [0, 200, 0], { loadKg: 900, ...extra })
const onBlocks = (b) => simulateStatics([block('a', 0), block('b', 960), b], { payloadKg: 0, joints: [] })

test('a steel bar 40 mm thick with 900 kg on it is not checked: nothing says that it is solid', async () => {
  const r = onBlocks(bar()).results.get('bar')
  assert.equal(r.status, 'notChecked')
  assert.ok(!r.appliance)
  // the weight it says to enter is the solid bar's, in the reader's words
  assert.deepEqual(r.notChecked, { reason: 'thickMetal', solidKg: 12.6 })
  assert.match(notCheckedText(r, await translator('de')), /12[.,]6 kg/)
  assert.match(notCheckedText(r, await translator('en')), /12\.6 kg/)
})

test('with its weight entered it is computed as the solid bar it is, against the beam formula', () => {
  const r = onBlocks(bar({ weightKg: 12.6 })).results.get('bar')
  // simply supported between the middles of the two blocks' tops (960 mm), the load even over its 1000 mm: M/W against f_m k_mod
  const w = ((900 + 12.6) * 9.81) / 1000, M = (w * 1000 * 960) / 4 - (w * 1000 * 1000) / 8, W = 40 ** 3 / 6
  const strength = permanentMaterial(steel)?.bendingStrength ?? steel.bendingStrength
  assert.ok(Math.abs(r.uMax - M / W / strength) < 0.1 * (M / W / strength), `${r.uMax} by the app, ${M / W / strength} by hand`)
  assert.equal(r.ownKg, 12.6)
  assert.equal(r.notChecked, undefined)
  // what carries it gets the same load either way it is entered, and is sure of it
  assert.ok(!onBlocks(bar({ weightKg: 12.6 })).results.get('a').unsure)
})

test('what a thick metal or glass part is, by its role and its weight, never by its thickness alone', () => {
  const kind = (b) => bulkOf(b, getMaterialById(b.materialId))
  assert.equal(kind(bar()), 'unclear')
  assert.equal(kind(bar({ role: 'substructure' })), 'unclear')
  assert.equal(kind(bar({ weightKg: 3 })), 'unclear', 'a tube: lighter than half the solid bar')
  assert.equal(kind(bar({ weightKg: 12 })), 'part')
  assert.equal(kind(bar({ role: 'appliance' })), 'appliance')
  assert.equal(kind(board('sheet', 600, 30, 400, [0, 0, 0])), 'part', 'at 30 mm it is a sheet, computed as ever')
  assert.equal(kind(board('wood', 600, 40, 400, [0, 0, 0], { materialId: 'eiche' })), 'part')
  // a role makes no placeholder of a thin sheet, and none of wood: an appliance's own front is computed as it was
  assert.equal(kind(board('front', 600, 700, 2, [0, 0, 0], { role: 'appliance' })), 'part')
  assert.equal(kind(board('box', 600, 700, 500, [0, 0, 0], { materialId: 'eiche', role: 'appliance' })), 'part')
  // drawn before the presets had the role: a box of metal, and thick glass; a role that says otherwise is believed
  assert.equal(kind(board('oven', 600, 600, 560, [0, 0, 0])), 'appliance')
  assert.equal(kind(board('sink', 800, 200, 500, [0, 0, 0], { role: 'bought' })), 'appliance')
  assert.equal(kind(board('hob', 600, 50, 520, [0, 0, 0], { materialId: 'floatglas' })), 'appliance')
  assert.equal(kind(board('block', 600, 600, 560, [0, 0, 0], { role: 'substructure' })), 'unclear')
  // neither an appliance nor thick metal that may be one takes the payload of the shelves
  assert.equal(takesPayload(bar({ role: 'carcass' }), steel), false)
  assert.equal(takesPayload(board('oven', 600, 600, 560, [0, 0, 0]), steel), false)
  assert.equal(takesPayload(bar({ role: 'carcass', weightKg: 12.6 }), steel), true)
  assert.ok(Math.abs(solidWeightKg(bar(), steel) - 0.04 * 0.04 * 1 * steel.density) < 1e-9)
})

test('the appliance presets have the role, and are placeholders with it and without it (older files)', () => {
  const appliances = boardPresets.filter((p) => ['metal', 'glass'].includes(getMaterialById(p.materialId)?.category) && Math.min(p.width, p.height, p.depth) > 30)
  assert.equal(appliances.length, 4)
  for (const p of appliances) {
    assert.equal(p.role, 'appliance', p.id)
    const now = { ...presetToBoard(p), id: 'x', position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 } }
    const { role: _role, ...before } = now
    const [r, old] = [now, before].map((b) => simulateStatics([b], { payloadKg: 20, joints: [] }).results.get('x'))
    for (const x of [r, old]) assert.deepEqual([x.appliance, x.status, x.model], [true, 'ok', 'none'], p.id)
    // by its size what an appliance of it weighs, in both
    assert.equal(r.ownKg, old.ownKg)
    assert.ok(Math.abs(r.ownKg - boardWeightKg(now, getMaterialById(now.materialId))) < 1e-9)
  }
})

test('the reading interface says of a placeholder that it is one and is not computed; thick metal is unknown there, never ok', async () => {
  const t = await translator('en')
  const oven = board('oven', 600, 600, 560, [0, 0, 0], { role: 'appliance' })
  const loose = board('bar', 1000, 40, 40, [900, 0, 0])
  const project = { id: 'm', name: 'Musterregal', displayUnit: 'mm', assemblies: [{ id: 'r', name: 'Regal', visible: true, joints: [], boards: [oven, loose] }] }
  const ev = evaluate(project, simulateStatics([oven, loose], { payloadKg: 0, joints: [] }), { t, lang: 'en', payloadKg: 0 })
  const of = (id) => ev.statics.parts.find((p) => p.id === id)
  assert.deepEqual([of('oven').appliance, of('oven').status], [true, 'ok'])
  assert.ok(of('oven').why.some((w) => /not computed|not rated/i.test(w)), of('oven').why.join(' | '))
  assert.deepEqual([of('bar').appliance, of('bar').status, of('bar').verdict], [false, 'notChecked', 'unknown'])
})
