// Key dimensions in the views, calm by default (utils/keyDimView, decision 0250): what a view draws — none, only those
// not within their limits (the default), all, and always those of a selected part; in the assembly workspace those of
// the shown step — a short label with its number, the value in the model and the mark of its state, the full line of
// the lists on hover and for a selected part, and labels that give way to each other inside the view
// (components/layout/layoutRules labelAnchor, placeLabels). The setting is remembered per viewer.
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
const mem = new Map([['abrichten-welcomed', '1'], ['abrichten-key-dims-shown', 'all']])
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) }
})
const { keyDimensionChecks, keyDimensionLine } = await import('../../src/renderer/src/utils/keyDims.ts')
const view = await import('../../src/renderer/src/utils/keyDimView.ts')
const { labelAnchor, placeLabels } = await import('../../src/renderer/src/components/layout/layoutRules.ts')
const { useUIStore } = await import('../../src/renderer/src/store/useUIStore.ts')

const t = (k, o) => (o ? `${k}${JSON.stringify(o)}` : k)
const board = (id, x, y, z, width, height, depth) => ({
  id, name: id, width, height, depth, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', color: '#fff'
})
// the shelf unit "Musterregal": a side, a bottom, a shelf 300 up, a top at 702
const boards = [board('side', 0, 0, 0, 18, 720, 300), board('bottom', 18, 0, 0, 564, 18, 300), board('shelf', 18, 300, 0, 564, 18, 300), board('top', 18, 702, 0, 564, 18, 300)]
const dim = (id, a, b, target, extra = {}) => ({ id, name: `Maß ${id}`, a: { boardId: a, face: '+y' }, b: { boardId: b, face: '-y' }, target, minus: 0.5, plus: 0.5, ...extra })
const project = {
  name: 'Musterregal', assemblies: [{ id: 'a', name: 'Regal', visible: true, boards, joints: [] }],
  keyDimensions: [
    dim('ok', 'bottom', 'shelf', 282, { checkStepId: 's1' }), // K1 within
    dim('out', 'shelf', 'top', 380), // K2 384 against 380 ± 0.5: out
    dim('mark', 'bottom', 'top', 684, { mark: true }), // K3 to mark
    dim('open', 'bottom', 'top', 684, { minus: undefined }) // K4 limits not given: not checked
  ]
}
const checks = keyDimensionChecks(project)
const ids = (list) => list.map((c) => c.dim.id)

test('the checks this test reads are what it says', () => {
  assert.deepEqual(checks.map((c) => [c.n, c.state]), [[1, 'ok'], [2, 'out'], [3, 'mark'], [4, 'unknown']])
})

test('the default draws only those not within their limits; none and all; a selected part always', () => {
  assert.equal(view.DEFAULT_KEY_DIMS_SHOWN, 'open')
  const none = new Set()
  assert.deepEqual(ids(view.keyDimsInView(checks, { shown: 'open', selected: none, stepId: null })), ['out', 'mark', 'open'], 'out of limits, to mark, not checked')
  assert.deepEqual(ids(view.keyDimsInView(checks, { shown: 'all', selected: none, stepId: null })), ['ok', 'out', 'mark', 'open'])
  assert.deepEqual(ids(view.keyDimsInView(checks, { shown: 'none', selected: none, stepId: null })), [])
  // the shelf is selected: K1 and K2 name it, so they are drawn whatever the setting
  assert.deepEqual(ids(view.keyDimsInView(checks, { shown: 'none', selected: new Set(['shelf']), stepId: null })), ['ok', 'out'])
  assert.deepEqual(ids(view.keyDimsInView(checks, { shown: 'open', selected: new Set(['shelf']), stepId: null })), ['ok', 'out', 'mark', 'open'])
  // the part that takes up a deviation names it too (utils/keyDims namesPart)
  const comp = keyDimensionChecks({ ...project, keyDimensions: [dim('c', 'bottom', 'shelf', 282, { compensatedBy: 'side' })] })
  assert.deepEqual(ids(view.keyDimsInView(comp, { shown: 'none', selected: new Set(['side']), stepId: null })), ['c'])
})

test('the assembly workspace keeps its rule: those checked at the shown step, whatever the setting', () => {
  for (const shown of view.KEY_DIMS_SHOWN) {
    assert.deepEqual(ids(view.keyDimsInView(checks, { shown, selected: new Set(['top']), stepId: 's1' })), ['ok'], shown)
    assert.deepEqual(ids(view.keyDimsInView(checks, { shown, selected: new Set(), stepId: 's2' })), [], shown)
  }
})

test('a short label: number, value in the model, the mark of its state; the full line is the one of the lists', () => {
  assert.deepEqual(checks.map((c) => view.keyDimShortText(c, 'de')), ['K1 282 ✓', 'K2 384 ✗', 'K3 684 ✎', 'K4 684 ?'])
  assert.equal(view.keyDimShortText({ n: 7, actual: 2.25, state: 'out' }, 'de'), 'K7 2,3 ✗')
  assert.equal(view.keyDimShortText({ n: 7, actual: 2.25, state: 'out' }, 'en'), 'K7 2.3 ✗')
  // nothing to measure (a part gone): a dash, never a number
  assert.equal(view.keyDimShortText({ n: 2, actual: null, state: 'unknown' }, 'en'), 'K2 – ?')
  // every state has its own mark, so a label reads without its colour
  assert.equal(new Set(Object.values(view.KEY_DIM_MARK)).size, 4)
  // the full text is keyDimensionLine: name, limits, both ends, state, source — the same words as the panel and the lists
  const full = keyDimensionLine(checks[1], t, 'de', (id) => `Regal ${id}`)
  assert.match(full, /^K2 Maß out: 380 \+0,5 \/ −0,5 · Regal shelf keyDims\.face\.\+y – Regal top keyDims\.face\.-y · keyDims\.state\.out/)
})

test('the light steps from the default to all, to none, back; anything else is no setting', () => {
  assert.deepEqual(['open', 'all', 'none'].map(view.nextKeyDimsShown), ['all', 'none', 'open'])
  assert.ok(view.KEY_DIMS_SHOWN.every(view.isKeyDimsShown))
  for (const v of ['', 'ok', null, undefined, 1]) assert.equal(view.isKeyDimsShown(v), false)
  const counts = view.keyDimCounts(checks)
  assert.deepEqual([ids(counts.out), ids(counts.unknown), ids(counts.mark)], [['out'], ['open'], ['mark']])
})

test('remembered per viewer: read at start, written on change, a wrong value ignored', () => {
  // the store read "all" from storage when it was made (see the top of this file)
  assert.equal(useUIStore.getState().keyDimsShown, 'all')
  useUIStore.getState().setKeyDimsShown('none')
  assert.deepEqual([useUIStore.getState().keyDimsShown, mem.get('abrichten-key-dims-shown')], ['none', 'none'])
  useUIStore.getState().setKeyDimsShown('everything')
  assert.equal(useUIStore.getState().keyDimsShown, 'none')
  useUIStore.getState().setKeyDimsShown('open')
  assert.equal(mem.get('abrichten-key-dims-shown'), 'open')
})

test('labels take their place in order: in full (a selected part), out, not checked, to mark, within, by number', () => {
  assert.deepEqual(ids(view.labelOrder(checks, new Set())), ['out', 'open', 'mark', 'ok'])
  assert.deepEqual(ids(view.labelOrder(checks, new Set(['ok']))), ['ok', 'out', 'open', 'mark'])
  const twoOut = keyDimensionChecks({ ...project, keyDimensions: [dim('x', 'shelf', 'top', 380), dim('y', 'shelf', 'top', 380)] })
  assert.deepEqual(ids(view.labelOrder(twoOut, new Set())), ['x', 'y'], 'by number')
})

test('a label sits at the middle of the part of its line inside the view, or nowhere', () => {
  const area = { width: 400, height: 300 }
  assert.deepEqual(labelAnchor({ x: 100, y: 100 }, { x: 300, y: 100 }, area), { x: 200, y: 100 })
  // the line runs off the right edge: the middle of what is inside (100 … 400)
  assert.deepEqual(labelAnchor({ x: 100, y: 100 }, { x: 700, y: 100 }, area), { x: 250, y: 100 })
  // the same, kept 10 px in from the edge
  assert.deepEqual(labelAnchor({ x: 100, y: 100 }, { x: 700, y: 100 }, area, 10), { x: 245, y: 100 })
  // wholly outside, and a point outside: no label
  assert.equal(labelAnchor({ x: 500, y: 100 }, { x: 700, y: 100 }, area), null)
  assert.equal(labelAnchor({ x: -5, y: -5 }, { x: -5, y: -5 }, area), null)
  // a line seen end on is a point: its label is there
  assert.deepEqual(labelAnchor({ x: 50, y: 60 }, { x: 50, y: 60 }, area), { x: 50, y: 60 })
  // an end behind the camera: the other end, if it is inside
  assert.deepEqual(labelAnchor(null, { x: 50, y: 60 }, area), { x: 50, y: 60 })
  assert.equal(labelAnchor(null, { x: 450, y: 60 }, area), null)
  assert.equal(labelAnchor(null, null, area), null)
})

test('labels stay inside the view and give way to each other, the same way every time', () => {
  const area = { width: 400, height: 300 }
  const size = { width: 60, height: 14 }
  const item = (id, x, y) => ({ id, anchor: { x, y }, size })
  // at the right edge: pushed in so the whole label is inside, 4 px from the edge
  assert.deepEqual(placeLabels([item('a', 398, 150)], area).get('a'), { x: 366, y: 150 })
  // five labels on one spot: the first keeps it, then a row up, a row down, two up, two down; the sixth gives way
  const crowd = ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => item(id, 200, 150))
  const placed = placeLabels(crowd, area)
  assert.deepEqual(['a', 'b', 'c', 'd', 'e'].map((id) => placed.get(id).y), [150, 134, 166, 118, 182])
  assert.equal(placed.get('f'), null)
  assert.deepEqual(placeLabels(crowd, area), placed, 'deterministic')
  // no box overlaps another, and every box is inside
  const boxes = [...placed.values()].filter(Boolean).map((p) => ({ x0: p.x - 30, x1: p.x + 30, y0: p.y - 7, y1: p.y + 7 }))
  for (const [i, a] of boxes.entries()) {
    assert.ok(a.x0 >= 0 && a.x1 <= area.width && a.y0 >= 0 && a.y1 <= area.height)
    for (const b of boxes.slice(i + 1)) assert.ok(a.x1 <= b.x0 || b.x1 <= a.x0 || a.y1 <= b.y0 || b.y1 <= a.y0)
  }
  // labels apart from each other keep their anchors; one without an anchor gives way
  const apart = placeLabels([item('a', 100, 100), item('b', 300, 200), { id: 'c', anchor: null, size }], area)
  assert.deepEqual([apart.get('a'), apart.get('b'), apart.get('c')], [{ x: 100, y: 100 }, { x: 300, y: 200 }, null])
})
