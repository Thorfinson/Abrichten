// A deflection limit per material and case, set per part (decision 0163): general span/300, a shelf under load for years
// span/400, ceramic tiles span/360, stone span/720, or the part's own span/N. A part that is stone or carries stone keeps at
// least stone's limit. Old files without the field compute as before. Invented shelf unit "Regal".
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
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
const { DEFLECTION_CASES, deflectionLimitsOf, isDeflectionLimit } = await import('../../src/renderer/src/services/static-calc.ts')
const { deflectionLimitText, translateFrom } = await import('../../src/renderer/src/services/contactText.ts')
const { validateProject } = await import('../../src/renderer/src/utils/validateProject.ts')
const { describeLoadChanges, formatLoadChange } = await import('../../src/renderer/src/utils/loadChanges.ts')
const en = translateFrom(JSON.parse(readFileSync(new URL('../../src/renderer/src/i18n/en.json', import.meta.url), 'utf8')))

const board = (id, w, h, d, pos, extra = {}) => ({ id, name: id, width: w, height: h, depth: d,
  position: { x: pos[0], y: pos[1], z: pos[2] }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', color: '#fff', ...extra })
const PINS = [{ hardwareId: 'shelf-pin-5mm-chrome', quantity: 4 }]
const sides = [board('left', 19, 720, 300, [0, 0, 0]), board('right', 19, 720, 300, [619, 0, 0])]
/** A 19 mm chipboard shelf on pins, 600 mm span, with `kg` on it and a deflection limit of its own */
const shelfOf = (kg, limit) => board('shelf', 600, 19, 300, [19, 340, 0], { hardware: PINS, loadKg: kg, ...(limit === undefined ? {} : { deflectionLimit: limit }) })
const run = (boards, extra = {}) => { sim.clearStaticCache(); return sim.simulateStatics(boards, { payloadKg: 0, ...extra }).results }

test('the cases and their limits; critical a 1.5 below the warning where no source gives one', () => {
  assert.deepEqual(DEFLECTION_CASES.general, { warning: 300, critical: 200 })
  assert.deepEqual(DEFLECTION_CASES.stone, { warning: 720, critical: 480 })
  assert.deepEqual(DEFLECTION_CASES.tile, { warning: 360, critical: 240 })
  assert.equal(DEFLECTION_CASES.shelf.warning, 400)
  assert.ok(Math.abs(DEFLECTION_CASES.shelf.critical - 400 / 1.5) < 1e-9)
  assert.deepEqual(deflectionLimitsOf(900), { warning: 900, critical: 600 })
  for (const ok of ['general', 'shelf', 'tile', 'stone', 50, 450, 2000]) assert.ok(isDeflectionLimit(ok), String(ok))
  for (const bad of ['glass', '', 49, 2001, NaN, null, '300']) assert.ok(!isDeflectionLimit(bad), String(bad))
})

test('a shelf named "under load for years" warns where the general limit is still ok', () => {
  // the sag grows in proportion to the load (the pins only push down): the load at which it is span/350
  const at = (kg) => run([...sides, shelfOf(kg)]).get('shelf')
  const r0 = at(0), r1 = at(20)
  const ratio = (r) => r.deflectionMm / r.spanMm
  const kg = (1 / 350 - ratio(r0)) / ((ratio(r1) - ratio(r0)) / 20)
  assert.ok(kg > 0 && kg < 60, `a load to try: ${kg} kg`)
  const general = run([...sides, shelfOf(kg)]).get('shelf')
  const shelf = run([...sides, shelfOf(kg, 'shelf')]).get('shelf')
  assert.ok(Math.abs(ratio(general) - 1 / 350) < 1e-4, `span/${(1 / ratio(general)).toFixed(0)}`)
  assert.equal(general.status, 'ok', `general: ${general.status}, ${(general.uMax * 100).toFixed(0)} %`)
  assert.equal(shelf.status, 'warning')
  assert.deepEqual([general.deflectionLimit, general.deflectionCase, general.deflectionFrom], [300, 'general', 'default'])
  assert.deepEqual([shelf.deflectionLimit, shelf.deflectionCase, shelf.deflectionFrom], [400, 'shelf', 'part'])
  // the allowed sag shown follows the limit
  assert.ok(Math.abs(shelf.allowableDeflectionMm - shelf.spanMm / 400) < 1e-6)
  assert.equal(deflectionLimitText(shelf, en), 'span/400 (shelf under load for years, set on the part)')
  // its own limit: span/N
  const own = run([...sides, shelfOf(kg, 1000)]).get('shelf')
  assert.deepEqual([own.deflectionLimit, own.deflectionCritical, own.deflectionCase], [1000, 1000 / 1.5, 'own'])
  assert.equal(own.status, 'critical', 'span/350 is past span/667')
})

test('a carrier under stone keeps stone\'s limit whatever it names; a stricter own limit counts', () => {
  const carrier = (limit) => [
    ...sides,
    board('carrier', 600, 19, 300, [19, 340, 0], { hardware: PINS, ...(limit === undefined ? {} : { deflectionLimit: limit }) }),
    board('slate', 600, 20, 300, [19, 359, 0], { materialId: 'schiefer' })
  ]
  for (const limit of [undefined, 'general', 'shelf', 300]) {
    const r = run(carrier(limit)).get('carrier')
    assert.deepEqual([r.deflectionLimit, r.deflectionFrom], [720, 'stone'], `named ${limit}`)
  }
  const stricter = run(carrier(1000)).get('carrier')
  assert.deepEqual([stricter.deflectionLimit, stricter.deflectionFrom], [1000, 'part'])
})

test('in the file: kept when it is a case or a number from 50 to 2000, else dropped and said; an old file is unchanged', () => {
  const project = (limits) => ({ id: 'p', name: 'Regal', assemblies: [{ id: 'a', name: 'Regal', joints: [], boards: limits.map((l, i) =>
    ({ id: `b${i}`, name: `Boden ${i}`, width: 600, height: 19, depth: 300, position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', color: '#fff', deflectionLimit: l })) }] })
  const raw = project(['shelf', 450, 'glass', 5000])
  const p = validateProject(structuredClone(raw))
  assert.deepEqual(p.assemblies[0].boards.map((b) => b.deflectionLimit), ['shelf', 450, undefined, undefined])
  const said = describeLoadChanges(raw, p).map((c) => formatLoadChange(c, 'en'))
  assert.equal(said.length, 2)
  for (const s of said) assert.match(s, /deflection limit \(statics\) removed/)
  // without the field the part is computed as before
  const before = run([...sides, shelfOf(20)]).get('shelf')
  assert.deepEqual([before.deflectionLimit, before.deflectionCritical], [300, 200])
})
