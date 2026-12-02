// Guards decision 0401: a number a person reads beside a part's rating is never on the other side of that rating's limit:
// a utilisation of 99.5 % beside "warning" reads 99 %, not 100; a sag just over its limit reads over it, not "4 mm
// (allowed 4)". Invented: a batten of a "Musterregal", tuned to the limits as the audit of 2 Dec 2026 found them.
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
const { shownPercent, sagDigits, rateMember } = await import('../../src/renderer/src/services/static-calc.ts')
const { simulateStatics } = await import('../../src/renderer/src/services/static-sim.ts')
const { ratedText } = await import('../../src/renderer/src/utils/staticReason.ts')
const { translateFrom } = await import('../../src/renderer/src/services/contactText.ts')
const { gradedMaterials } = await import('../../src/renderer/src/utils/materialGrades.ts')
const en = translateFrom(JSON.parse(readFileSync(new URL('../../src/renderer/src/i18n/en.json', import.meta.url), 'utf8')))

test('a utilisation reads on the side of its rating\'s limit', () => {
  for (const [gammaM, warnFrom] of [[1.3, 77], [2, 50], [1.1, 91]]) {
    for (let u = 0; u <= 1.2; u += 0.00025) {
      const rating = rateMember(u, 0, gammaM), p = shownPercent(u, gammaM)
      if (rating === 'ok') assert.ok(p < warnFrom, `${u} ok shows ${p}`)
      else if (rating === 'warning') assert.ok(p >= warnFrom && p < 100, `${u} warning shows ${p}`)
      else assert.ok(p >= 100, `${u} critical shows ${p}`)
      assert.ok(Math.abs(p - u * 100) < 1, `${u} shows ${p}: never more than a per cent off`)
    }
  }
  assert.equal(shownPercent(0.995, 1.3), 99)
  assert.equal(shownPercent(0.7691, 1.3), 76)
  assert.equal(shownPercent(0.7694, 1.3), 77)
})

test('a sag over its limit reads over it; within it, it never reads over', () => {
  assert.equal(sagDigits(4.0009, 4), 3)
  assert.equal(sagDigits(4.06, 4), 1)
  assert.equal(sagDigits(3.9991, 4), 1)
  assert.equal(sagDigits(1.14, 1.1), 2)
})

test('the reason line of a part just at its limits says numbers on its side of them', () => {
  const C16 = gradedMaterials({ customMaterials: undefined, materialGrades: { fichte: { strengthClass: 'C16' } } })
  const board = (id, w, h, d, pos, extra = {}) => ({ id, name: id, width: w, height: h, depth: d, position: { x: pos[0], y: pos[1], z: pos[2] }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'fichte', color: '#fff', role: 'substructure', ...extra })
  const SCREWS = [{ id: 's', type: 'wood_screw', diameter: 5, length: 80, quantity: 2, headType: 'countersunk', material: 'steel' }]
  const joint = (a, b) => ({ id: `${a}-${b}`, type: 'screw', boardA: a, boardB: b, position: { x: 0, y: 0, z: 0 }, fasteners: SCREWS })
  const solve = (L, kg) => simulateStatics([
    board('p1', 55, 900, 55, [-55, 0, 0], { grainDirection: 'height' }), board('p2', 55, 900, 55, [L, 0, 0], { grainDirection: 'height' }),
    board('b', L, 55, 35, [0, 700, 10], { grainDirection: 'width', loadKg: kg })
  ], { payloadKg: 0, joints: [joint('b', 'p1'), joint('b', 'p2')], customMaterials: C16 }).results.get('b')
  // the load at which a value crosses `target`, by bisection
  const tune = (L, value, target) => { let lo = 0, hi = 2000; for (let i = 0; i < 50; i++) { const mid = (lo + hi) / 2; if (value(solve(L, mid)) < target) lo = mid; else hi = mid } return hi }
  // a short span: 99.6 % of its strength, a warning, read "max. 99 %" (it read "max. 100 %")
  const r = solve(350, tune(350, (x) => x.uMax, 0.996))
  assert.equal(r.status, 'warning')
  assert.match(ratedText(r, en, 'en'), /max\. 99 %/)
  // a long span just over span/300: a warning whose sag reads over what it is allowed (it read "Sag 4 mm (allowed 4)")
  const s = solve(1200, tune(1200, (x) => x.deflectionMm / x.allowableDeflectionMm, 1.00005))
  assert.equal(s.status, 'warning')
  const [, d, allow] = /Sag ([\d.]+) mm \(allowed ([\d.]+)\)/.exec(ratedText(s, en, 'en'))
  assert.ok(Number(d) > Number(allow), `${d} against ${allow}`)
})
