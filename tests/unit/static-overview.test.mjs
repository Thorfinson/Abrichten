// The statics overview (components/panels/StaticSummaryPanel.tsx, level 1 of the statics view, decision 0082): what it
// says is put together in utils/staticLevels from the one simulation. Known answers on an invented shelf unit
// "Musterregal":
//  - one number format: every weight the view writes itself is kgText, so the answer says "55,2 kg" in German like
//    the load balance below it, never "55.2 kg" (UI review 2026-11-29, 5.1).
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
const { GRAVITY } = await import('../../src/renderer/src/services/static-calc.ts')
const { answerText, kgText } = await import('../../src/renderer/src/utils/staticLevels.ts')
const de = (await import('../../src/renderer/src/i18n/de.json', { with: { type: 'json' } })).default
const en = (await import('../../src/renderer/src/i18n/en.json', { with: { type: 'json' } })).default

/** The app's words without the i18n runtime, with its plural keys (key_one / key_other) */
const translate = (words) => (key, params = {}) => {
  const at = (k) => k.split('.').reduce((o, p) => (o && typeof o === 'object' ? o[p] : undefined), words)
  const v = typeof params.count === 'number' && typeof at(`${key}_one`) === 'string' ? at(params.count === 1 ? `${key}_one` : `${key}_other`) : at(key)
  assert.equal(typeof v, 'string', `no words for ${key}`)
  return v.replace(/\{\{(\w+)\}\}/g, (_, n) => String(params[n] ?? `{{${n}}}`))
}

const board = (id, w, h, d, pos, extra = {}) => ({
  id, name: id, width: w, height: h, depth: d,
  position: { x: pos[0], y: pos[1], z: pos[2] }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex-birke', color: '#fff', ...extra
})
const screw = (a, b) => ({ id: `${a}-${b}`, type: 'screw', boardA: a, boardB: b, position: { x: 0, y: 0, z: 0 },
  fasteners: [{ id: 's', type: 'wood_screw', diameter: 4, length: 40, quantity: 4, headType: 'countersunk', material: 'steel' }] })
/** Two side panels on the floor, a shelf screwed between them, and a board floating above that nothing holds: its load is lost */
const musterregal = () => simulateStatics([
  board('links', 18, 720, 300, [0, 0, 0]),
  board('rechts', 18, 720, 300, [582, 0, 0]),
  board('fach', 564, 19, 300, [18, 400, 0]),
  board('lose', 400, 18, 300, [100, 900, 0], { loadKg: 50 })
], { payloadKg: 20, joints: [screw('fach', 'links'), screw('fach', 'rechts')] })

test('a weight is written as the language writes it, to a tenth', () => {
  assert.equal(kgText(55.2, 'de'), '55,2')
  assert.equal(kgText(55.2, 'en'), '55.2')
  assert.equal(kgText(888.46, 'de'), '888,5')
  assert.equal(kgText(1234.56, 'de'), '1.234,6')
  assert.equal(kgText(20, 'de'), '20,0')
  assert.equal(kgText(-0.01, 'de'), '0,0')
})

test('the answer writes the load that does not reach the floor as the load balance does: "55,2 kg", never "55.2 kg"', () => {
  const sim = musterregal()
  const lost = (sim.balance.droppedN + sim.balance.stuckN) / GRAVITY
  assert.ok(lost > 1, `load lost: ${lost}`)
  // a weight with a tenth, so the separator shows
  assert.notEqual(Math.round(lost * 10) % 10, 0, `${lost} has no tenth to show`)
  const german = answerText(sim, translate(de), 'de')
  assert.ok(german.includes(`${kgText(lost, 'de')} kg kommen nicht am Boden an`), german)
  assert.match(german, /\d,\d kg kommen nicht am Boden an/)
  assert.doesNotMatch(german, /\d\.\d kg/)
  const english = answerText(sim, translate(en), 'en')
  assert.ok(english.includes(`${kgText(lost, 'en')} kg do not arrive at the floor`), english)
  // the rest of the sentence as before: it fails, the lost load is said apart
  assert.match(german, /^Hält nicht: 1 Teil ohne Auflager\. Außerdem: /)
})
