// The gaps there are, and a limit on one side only (stage 2 of "key dimensions and tolerances", decision 0225,
// utils/gapReport, utils/limits). Before: a gap could be named by a key dimension between its two faces, but no report
// listed the gaps there are, so an uneven reveal was found only by eye; and a key dimension always had two limits, so
// "at least 3" could not be said — with only one limit given it read "limits not given".
// Known answers on an invented shelf unit "Musterregal" with three fronts side by side, 400 wide, the reveals 3, 3 and
// 2.5 mm (one front is 0.5 too wide), under a top 4 mm above them:
//  - the report between the visible parts: the two reveals of 3, the one of 2.5, each between a right and a left face,
//    with how far the faces face each other (700 × 19); the sizes "3 × 2, 2.5 × 1"; the 2.5 is the odd one;
//  - with all parts: also the 4 mm between the fronts and the top;
//  - parts that touch, parts further apart than the largest gap, and faces that only meet at a corner give no gap;
//  - a part in the gap is named; a part turned at an angle is named as not measured, never left out silently;
//  - a gap that a key dimension names (in either order) says so;
//  - "at least 3" is ok at 3 and at 12, out at 2.5, and is written "≥ 3"; "at most 600" the other way round; a file's
//    unknown `limit` is dropped and the dimension judged on both sides as before.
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
const { gapReport, oddGaps, keyDimensionOfGap, GAP_MAX_MM } = await import('../../src/renderer/src/utils/gapReport.ts')
const { keyDimensionCheck, toleranceText, validateKeyDimension } = await import('../../src/renderer/src/utils/keyDims.ts')
const { toleranceLimits, limitState } = await import('../../src/renderer/src/utils/limits.ts')

const board = (id, name, x0, x1, y0, y1, z0, z1, extra = {}) => ({ id, name, width: x1 - x0, height: y1 - y0, depth: z1 - z0,
  position: { x: x0, y: y0, z: z0 }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex-birke', color: '#eeddcc', ...extra })

/** Three fronts 700 high and 19 thick at the front (z 400–419); the reveals 3, 3 and — front 3 starting 0.5 early — 2.5;
 *  a side panel right of them, a top 4 above */
const regal = (extra = [], keyDimensions = []) => ({
  keyDimensions,
  assemblies: [{ id: 'r', name: 'Regal', visible: true, joints: [], boards: [
    board('f1', 'Front 1', 0, 400, 0, 700, 400, 419, { role: 'visible' }),
    board('f2', 'Front 2', 403, 803, 0, 700, 400, 419, { role: 'visible' }),
    board('f3', 'Front 3', 806, 1206.5, 0, 700, 400, 419, { role: 'visible' }),
    board('wange', 'Wange', 1209, 1228, 0, 700, 0, 419, { role: 'visible' }),
    board('deckel', 'Deckel', 0, 1228, 704, 723, 0, 419, { role: 'carcass' }),
    ...extra
  ] }]
})

const pair = (g) => `${g.a.boardId}${g.a.face}|${g.b.boardId}${g.b.face}`

test('the reveals between the visible parts, with their sizes and the odd one', () => {
  const r = gapReport(regal(), { roles: ['visible'] })
  assert.deepEqual(r.gaps.map((g) => [pair(g), g.mm, g.axis]), [
    ['f3+x|wange-x', 2.5, 'x'],
    ['f1+x|f2-x', 3, 'x'],
    ['f2+x|f3-x', 3, 'x']
  ])
  assert.deepEqual(r.gaps.map((g) => [g.along, g.across]), [[700, 19], [700, 19], [700, 19]])
  assert.deepEqual(r.sizes, [{ mm: 3, count: 2 }, { mm: 2.5, count: 1 }])
  assert.deepEqual(oddGaps(r).map(pair), ['f3+x|wange-x'])
  assert.equal(r.parts, 4)
  assert.deepEqual(r.turned, [])
})

test('with every part, also the gap up to the top; nothing between parts that touch or lie far apart', () => {
  const r = gapReport(regal())
  const up = r.gaps.filter((g) => g.axis === 'y')
  assert.deepEqual(up.map((g) => [pair(g), g.mm]), [['f1+y|deckel-y', 4], ['f2+y|deckel-y', 4], ['f3+y|deckel-y', 4], ['wange+y|deckel-y', 4]])
  assert.equal(r.gaps.length, 7)
  // f1 and f3 face each other across 406 mm with f2 between: beyond the largest gap, no row
  assert.ok(!r.gaps.some((g) => pair(g) === 'f1+x|f3-x'))
  assert.ok(GAP_MAX_MM < 406)
  // a wider reading takes more in; a part that touches (0 mm) never is a gap
  const touching = regal([board('leiste', 'Leiste', 0, 400, -20, 0, 400, 419, { role: 'visible' })])
  assert.ok(!gapReport(touching).gaps.some((g) => g.a.boardId === 'leiste' || g.b.boardId === 'leiste'))
})

test('faces that only meet at a corner do not face each other', () => {
  // a strip 3 mm right of front 1 in x, but wholly above it: no area both cover
  const r = gapReport(regal([board('hoch', 'Leiste oben', 403, 420, 800, 900, 400, 419, { role: 'visible' })]), { roles: ['visible'] })
  assert.ok(!r.gaps.some((g) => g.a.boardId === 'hoch' || g.b.boardId === 'hoch'))
})

test('a part in the gap is named, and a part turned at an angle is said as not measured', () => {
  const r = gapReport(regal([
    board('dichtung', 'Dichtung', 400, 403, 100, 200, 400, 419),
    { ...board('schraeg', 'Schräge Blende', 1300, 1700, 0, 700, 400, 419, { role: 'visible' }), rotation: { x: 0, y: 30, z: 0 } }
  ]), { roles: ['visible'] })
  assert.deepEqual(r.gaps.find((g) => pair(g) === 'f1+x|f2-x').between, ['dichtung'])
  assert.deepEqual(r.gaps.find((g) => pair(g) === 'f2+x|f3-x').between, [])
  assert.deepEqual(r.turned, ['schraeg'])
  assert.equal(r.parts, 5)
})

test('a gap that a key dimension names says so, in either order of its ends', () => {
  const dim = { id: 'k1', name: 'Fuge', a: { boardId: 'f2', face: '-x' }, b: { boardId: 'f1', face: '+x' }, target: 3, minus: 0.5, plus: 0.5 }
  const r = gapReport(regal([], [dim]), { roles: ['visible'] })
  assert.equal(r.gaps.find((g) => pair(g) === 'f1+x|f2-x').keyDimensionId, 'k1')
  assert.equal(r.gaps.find((g) => pair(g) === 'f2+x|f3-x').keyDimensionId, undefined)
  assert.equal(keyDimensionOfGap([dim], { boardId: 'f1', face: '+x' }, { boardId: 'f2', face: '-x' }), dim)
  assert.equal(keyDimensionOfGap([dim], { boardId: 'f1', face: '-x' }, { boardId: 'f2', face: '-x' }), undefined)
  // a part in an assembly that does not count has no gaps
  const off = regal()
  off.assemblies[0].visible = false
  assert.equal(gapReport(off).gaps.length, 0)
})

test('a limit on one side only: at least, at most, written with its sign, judged by the one limits rule', () => {
  assert.deepEqual(toleranceLimits({ target: 3, limit: 'atLeast' }), { min: 3 })
  assert.deepEqual(toleranceLimits({ target: 3, minus: 0.5, plus: 9, limit: 'atLeast' }), { min: 2.5 })
  assert.deepEqual(toleranceLimits({ target: 600, limit: 'atMost' }), { max: 600 })
  assert.deepEqual(toleranceLimits({ target: 600, plus: 2, limit: 'atMost' }), { max: 602 })
  // without the word, as before: both limits or none
  assert.equal(toleranceLimits({ target: 3, minus: 0 }), null)
  assert.deepEqual(toleranceLimits({ target: 3, minus: 0, plus: 1 }), { min: 3, max: 4 })
  for (const [value, state] of [[3, 'ok'], [12, 'ok'], [2.5, 'out']]) assert.equal(limitState(value, toleranceLimits({ target: 3, limit: 'atLeast' })), state)

  const t = (k) => k
  assert.equal(toleranceText({ target: 3, limit: 'atLeast' }, t, 'de'), '≥ 3')
  assert.equal(toleranceText({ target: 2.5, minus: 0, limit: 'atLeast' }, t, 'de'), '≥ 2,5')
  assert.equal(toleranceText({ target: 600, limit: 'atMost' }, t, 'en'), '≤ 600')

  const p = regal()
  const boards = new Map(p.assemblies[0].boards.map((b) => [b.id, b]))
  const counts = new Set(boards.keys())
  const gap = (a, b, extra) => keyDimensionCheck({ id: 'k', name: 'Fuge', a: { boardId: a, face: '+x' }, b: { boardId: b, face: '-x' }, target: 3, ...extra }, 1, boards, counts)
  assert.equal(gap('f1', 'f2', { limit: 'atLeast' }).state, 'ok')
  assert.equal(gap('f3', 'wange', { limit: 'atLeast' }).state, 'out')
  assert.equal(gap('f3', 'wange', { limit: 'atLeast', minus: 0.5 }).state, 'ok')
  assert.equal(gap('f3', 'wange', { limit: 'atMost' }).state, 'ok')
  // one limit given and no word: not judged, as before
  assert.equal(gap('f1', 'f2', { minus: 0 }).reason, 'noLimits')
})

test('a file keeps a known limit word and drops any other', () => {
  const raw = { id: 'k', name: 'Fuge', a: { boardId: 'f1', face: '+x' }, b: { boardId: 'f2', face: '-x' }, target: 3 }
  assert.equal(validateKeyDimension({ ...raw, limit: 'atLeast' }).limit, 'atLeast')
  assert.equal(validateKeyDimension({ ...raw, limit: 'atMost' }).limit, 'atMost')
  assert.equal('limit' in validateKeyDimension({ ...raw, limit: 'ungefähr' }), false)
  assert.equal('limit' in validateKeyDimension(raw), false)
})
