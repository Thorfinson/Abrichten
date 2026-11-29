// Tolerance chains and measured sizes (stages 3 and 4 of "key dimensions and tolerances", decision 0226,
// utils/toleranceChains). Before: a key dimension was checked against the model only; nothing said which parts set it
// in the built piece, how much each may be off, or that a chain has nothing to take a deviation up — a compensating
// part's range was compared with the model's deviation, never with a chain — and a size measured after machining had no
// place in the model.
// Known answers on an invented shelf unit "Musterregal": two sides 19 × 720 on a foot each, a bottom, a top and a shelf
// 562 wide between them.
//  - K1, the clear width between the sides: one link, the bottom's width. Cut to ±0.5 it holds within ±0.5; cut to ±1
//    it exceeds the limits by 0.5 with nothing to take it up; with no tolerance stated there is no worst case and the
//    link may be off by ±0.5; the bottom measured 563 puts it out (expected 563), measured 562.3 it holds with no
//    tolerance left;
//  - K2, the clear height between the shelf and the top: two positions on a side, each ±0.5 → ±1;
//  - K3, the height from the floor to the top of a side: the foot compensates (−10 / +15) and the side's height is in
//    the chain: a worst case of ±1 against ±0.5 is taken up; a foot that gives only 0.2 is too small; the foot is
//    installed before the side, which the chain says;
//  - a dimension to a part that touches nothing has no chain; one without limits is not judged; one whose model is out
//    leaves that to the key dimension; a part's thickness is taken with the thickness tolerance;
//  - which sizes must be held: the bottom's width to ±0.5, while the side's height may vary (compensated);
//  - the store records tolerances and measured sizes in one undo step each, a copied part takes no measured size along,
//    and a file keeps both with nothing to report.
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
const mem = new Map([['abrichten-welcomed', '1']])
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) }
})
const { toleranceChains, chainSizes, isChainProblem, cleanTolerances, cleanMeasured, cleanMeasuredSizes, chainText } = await import('../../src/renderer/src/utils/toleranceChains.ts')
const { collectFindings } = await import('../../src/renderer/src/utils/findings.ts')
const { useProjectStore } = await import('../../src/renderer/src/store/useProjectStore.ts')
const { validateProject } = await import('../../src/renderer/src/utils/validateProject.ts')
const { describeLoadChanges, isLoadChange } = await import('../../src/renderer/src/utils/loadChanges.ts')

const board = (id, name, x0, x1, y0, y1, z0, z1, extra = {}) => ({ id, name, width: x1 - x0, height: y1 - y0, depth: z1 - z0,
  position: { x: x0, y: y0, z: z0 }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex-birke', color: '#eeddcc', ...extra })
const end = (boardId, face) => ({ boardId, face })
const K1 = { id: 'k1', name: 'Lichte Breite', a: end('links', '+x'), b: end('rechts', '-x'), target: 562, minus: 0.5, plus: 0.5 }
const K2 = { id: 'k2', name: 'Lichte Höhe', a: end('fach', '+y'), b: end('deckel', '-y'), target: 382, minus: 1, plus: 1 }
const K3 = { id: 'k3', name: 'Höhe ab Boden', a: end('fuss', '-y'), b: end('links', '+y'), target: 820, minus: 0.5, plus: 0.5 }

const regal = (extra = {}) => ({
  id: 'mr', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: 'x', updatedAt: 'x',
  keyDimensions: [K1, K2, K3],
  assemblySteps: [{ id: 's1', title: 'Füße', boardIds: ['fuss', 'fuss2'] }, { id: 's2', title: 'Korpus', boardIds: ['links', 'rechts', 'boden', 'deckel', 'fach'] }],
  assemblies: [{ id: 'r', name: 'Regal', visible: true, joints: [], boards: [
    board('links', 'Seite links', 0, 19, 0, 720, 0, 400),
    board('rechts', 'Seite rechts', 581, 600, 0, 720, 0, 400),
    board('boden', 'Boden', 19, 581, 0, 19, 0, 400),
    board('deckel', 'Deckel', 19, 581, 701, 720, 0, 400),
    board('fach', 'Fachboden', 19, 581, 300, 319, 0, 400),
    board('fuss', 'Stellfuß links', 0, 40, -100, 0, 0, 40, { compensation: { kind: 'foot', axis: 'y', minusMm: 10, plusMm: 15 } }),
    board('fuss2', 'Stellfuß rechts', 560, 600, -100, 0, 0, 40, { compensation: { kind: 'foot', axis: 'y', minusMm: 10, plusMm: 15 } }),
    board('lose', 'Loses Brett', 2000, 2400, 0, 19, 0, 400)
  ] }],
  ...extra
})
const chain = (p, id) => toleranceChains(p).find((c) => c.check.dim.id === id)
const links = (c) => c.links.map((l) => (l.kind === 'size' ? `${l.boardId}.${l.dim}${l.thickness ? '(t)' : ''}` : `${l.boardId}@${l.onId}`))

test('the clear width hangs on one size: the bottom; its worst case against the limits', () => {
  const none = chain(regal(), 'k1')
  assert.deepEqual(links(none), ['boden.width'])
  assert.deepEqual(none.parts, ['boden'])
  assert.deepEqual([none.state, none.worst, none.share, none.toleranced, none.forecast], ['noTolerances', null, 0.5, 1, 562])

  const held = chain(regal({ tolerances: { cutMm: 0.5 } }), 'k1')
  assert.deepEqual([held.state, held.worst, held.over, held.under], ['holds', 0.5, 0, 0])

  const wide = chain(regal({ tolerances: { cutMm: 1 } }), 'k1')
  assert.deepEqual([wide.state, wide.worst, wide.over, wide.under], ['uncompensated', 1, 0.5, 0.5])
  assert.equal(isChainProblem(wide), true)
  assert.equal(isChainProblem(held), false)
})

test('a measured size has no tolerance left and moves the expected value', () => {
  const out = chain(regal({ tolerances: { cutMm: 1 }, measured: { boden: { width: 563 } } }), 'k1')
  assert.deepEqual([out.state, out.forecast, out.worst, out.toleranced, out.over], ['forecastOut', 563, 0, 0, 0.5])
  assert.equal(out.links[0].measured, 563)
  const fine = chain(regal({ tolerances: { cutMm: 1 }, measured: { boden: { width: 562.3 } } }), 'k1')
  assert.deepEqual([fine.state, fine.forecast, fine.worst], ['holds', 562.3, 0])
  // another size of the part, or another part, measured: nothing of this chain
  const other = chain(regal({ tolerances: { cutMm: 0.5 }, measured: { boden: { depth: 399 }, deckel: { width: 570 } } }), 'k1')
  assert.deepEqual([other.state, other.forecast], ['holds', 562])
})

test('the clear height between two shelves hangs on two positions on a side', () => {
  const c = chain(regal({ tolerances: { positionMm: 0.5 } }), 'k2')
  assert.deepEqual(links(c), ['fach@links', 'deckel@links'])
  assert.deepEqual(c.parts, ['fach', 'links', 'deckel'])
  assert.deepEqual([c.state, c.worst, c.toleranced], ['holds', 1, 2])
  assert.equal(chain(regal({ tolerances: { positionMm: 1 } }), 'k2').state, 'uncompensated')
  // a cut tolerance alone says nothing about a position: no worst case
  assert.equal(chain(regal({ tolerances: { cutMm: 0.5 } }), 'k2').state, 'noTolerances')
})

test('a compensating part in the chain takes up what the others add, or is too small; the order is said', () => {
  const c = chain(regal({ tolerances: { cutMm: 1 } }), 'k3')
  assert.deepEqual(links(c), ['fuss.height', 'links.height'])
  assert.deepEqual([c.links[0].compensates, c.links[0].tolerance, c.links[1].tolerance], [true, 0, 1])
  assert.deepEqual([c.state, c.worst, c.toleranced, c.over, c.under, c.compensators], ['compensated', 1, 1, 0.5, 0.5, ['fuss']])
  // the foot goes in at step 1, the side after it: the chain is not closed when the foot is fitted
  assert.deepEqual(c.order, [{ partId: 'fuss', step: 0, later: ['links'] }])

  const small = regal({ tolerances: { cutMm: 1 } })
  small.assemblies[0].boards[5].compensation = { kind: 'foot', axis: 'y', minusMm: 0.2, plusMm: 0.2 }
  assert.equal(chain(small, 'k3').state, 'beyond')
  // a foot that compensates along another axis is a size like any other
  const across = regal({ tolerances: { cutMm: 0.2 } })
  across.assemblies[0].boards[5].compensation = { kind: 'foot', axis: 'x', plusMm: 5 }
  const a = chain(across, 'k3')
  assert.deepEqual([a.state, a.toleranced, a.worst, a.compensators], ['holds', 2, 0.4, []])
})

test('no chain, not judged, the model out, a thickness', () => {
  const dims = [
    { id: 'frei', name: 'Zum losen Brett', a: end('rechts', '+x'), b: end('lose', '-x'), target: 1400, minus: 1, plus: 1 },
    { id: 'ohne', name: 'Ohne Grenzen', a: end('links', '+x'), b: end('rechts', '-x'), target: 562 },
    { id: 'aus', name: 'Zu eng geplant', a: end('links', '+x'), b: end('rechts', '-x'), target: 560, minus: 0.5, plus: 0.5 },
    { id: 'dick', name: 'Dicke des Bodens', a: end('boden', '-y'), b: end('boden', '+y'), target: 19, minus: 0.3, plus: 0.3 },
    { id: 'weg', name: 'Teil fehlt', a: end('links', '+x'), b: end('gibtsnicht', '-x'), target: 1, minus: 0, plus: 0 },
    { id: 'mind', name: 'Mindestens', a: end('links', '+x'), b: end('rechts', '-x'), target: 561, limit: 'atLeast' }
  ]
  const p = regal({ keyDimensions: dims, tolerances: { cutMm: 0.5, thicknessMm: 0.2 } })
  const by = Object.fromEntries(toleranceChains(p).map((c) => [c.check.dim.id, c]))
  assert.equal(by.frei.state, 'open')
  assert.deepEqual([by.ohne.state, links(by.ohne), by.ohne.share], ['notJudged', ['boden.width'], null])
  assert.equal(by.aus.state, 'modelOut')
  assert.deepEqual([by.dick.state, links(by.dick), by.dick.worst], ['holds', ['boden.height(t)'], 0.2])
  assert.equal(by.weg.state, 'notMeasured')
  // at least 561: the worst case 561.5 is within, and the room to the one limit is the share
  assert.deepEqual([by.mind.state, by.mind.share], ['holds', 1])
})

test('which sizes must be held, and which may vary', () => {
  const sizes = chainSizes(toleranceChains(regal({ tolerances: { cutMm: 1 } })))
  assert.deepEqual(sizes.get('boden'), [{ dim: 'width', exact: true, share: 0.5, dims: [1] }])
  // the side's height lies only in the chain the foot takes up
  assert.deepEqual(sizes.get('links'), [{ dim: 'height', exact: false, share: null, dims: [3] }])
  assert.equal(sizes.has('fuss'), false)
})

test('the list of findings names a chain nothing takes up, and one the measured sizes put out', () => {
  const t = (k, v) => `${k}${v ? ' ' + JSON.stringify(v) : ''}`
  const words = { t, lang: 'de', unit: 'mm', part: (id) => id }
  const found = (p) => collectFindings(p, words, { statics: null, steps: null, drillings: null, design: null, crossChecks: null }).findings.filter((f) => f.key.startsWith('chain:'))
  assert.deepEqual(found(regal({ tolerances: { cutMm: 0.5, positionMm: 0.5 } })), [])
  const wide = found(regal({ tolerances: { cutMm: 1, positionMm: 0.5 } }))
  assert.deepEqual(wide.map((f) => [f.key, f.kind, f.severity, f.partIds]), [['chain:k1', 'compensation', 'warning', ['boden']]])
  const out = found(regal({ tolerances: { cutMm: 0.5, positionMm: 0.5 }, measured: { boden: { width: 563 } } }))
  assert.deepEqual(out.map((f) => [f.key, f.kind, f.severity]), [['chain:k1', 'keyDimension', 'critical']])
  assert.match(out[0].text, /^K1 Lichte Breite: keyDims\.chain\.label: keyDims\.chain\.sizeMeasured/)
  assert.equal(chainText(toleranceChains(regal())[0], t, 'de', (id) => id).includes('keyDims.chain.state.noTolerances'), true)
})

test('tolerances and measured sizes from a file: what is usable is kept, the rest dropped', () => {
  assert.deepEqual(cleanTolerances({ cutMm: 0.5, thicknessMm: -1, positionMm: 'viel', vomHobel: 1 }), { vomHobel: 1, cutMm: 0.5 })
  assert.equal(cleanTolerances({ cutMm: 500 }), undefined)
  assert.equal(cleanTolerances('genau'), undefined)
  assert.deepEqual(cleanTolerances({ cutMm: 0 }), { cutMm: 0 })
  assert.deepEqual(cleanMeasured({ width: 563, height: 0, depth: 'a', dick: 3 }), { width: 563 })
  assert.equal(cleanMeasured({ width: -1 }), undefined)
  assert.deepEqual(cleanMeasuredSizes({ boden: { width: 563 }, fach: {}, '': { width: 1 } }), { boden: { width: 563 } })

  const p = validateProject(structuredClone(regal({ tolerances: { cutMm: 0.5, positionMm: 0.5 }, measured: { boden: { width: 562.3 }, verschwunden: { depth: 100 } } })))
  assert.deepEqual(p.tolerances, { cutMm: 0.5, positionMm: 0.5 })
  // a record of a part that is not there is kept, never read
  assert.deepEqual(p.measured, { boden: { width: 562.3 }, verschwunden: { depth: 100 } })
  const written = JSON.parse(JSON.stringify(p))
  assert.deepEqual(describeLoadChanges(written, validateProject(structuredClone(written))).filter(isLoadChange), [])
})

test('the store records both, each in one undo step; a copied part takes no measured size along', () => {
  const s = () => useProjectStore.getState()
  s().loadProject(regal())
  s().setTolerances({ cutMm: 0.5, positionMm: 9999 })
  assert.deepEqual(s().project.tolerances, { cutMm: 0.5 })
  s().setMeasured('boden', { width: 563 })
  s().setMeasured('gibtsnicht', { width: 1 })
  assert.deepEqual(s().project.measured, { boden: { width: 563 } })
  assert.equal(toleranceChains(s().project)[0].state, 'forecastOut')
  // the part keeps its size in the model: a measured size is a record, not the design
  assert.equal(s().project.assemblies[0].boards[2].width, 562)
  const copy = s().duplicateBoard('r', 'boden')
  assert.equal(s().project.measured[copy], undefined)
  useProjectStore.temporal.getState().undo()
  useProjectStore.temporal.getState().undo()
  assert.equal(s().project.measured, undefined)
  s().setMeasured('boden', { width: 563 })
  s().setMeasured('boden', null)
  assert.equal(s().project.measured, undefined)
  s().setTolerances(null)
  assert.equal(s().project.tolerances, undefined)
})
