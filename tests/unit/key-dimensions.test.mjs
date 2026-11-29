// Key dimensions, stage 1 (utils/keyDims, decision 0102): a dimension between a face of one part and a face of
// another, with a target and limits, checked against the model: ok, out, to be marked (never ok), or not checked
// with the reason. Shown on the parts' shop drawings as a toleranced dimension; a new project field, validated,
// known to the file check; store actions that the design lock guards (tests/unit/montage-read-only.test.mjs).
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
const mem = new Map([['abrichten-welcomed', '1']])
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) }
})
const { keyDimensionChecks, keyDimensionOnDrawing, faceAt, toleranceText, keyDimensionLine, validateKeyDimensions } = await import('../../src/renderer/src/utils/keyDims.ts')
const { validateProject } = await import('../../src/renderer/src/utils/validateProject.ts')
const { describeLoadChanges, formatLoadChange, isLoadChange } = await import('../../src/renderer/src/utils/loadChanges.ts')
const { shopDrawingsHtml } = await import('../../src/renderer/src/utils/binderDrawings.ts')
const { workshopOutput } = await import('../../src/renderer/src/utils/machiningOutput.ts')
const { useProjectStore } = await import('../../src/renderer/src/store/useProjectStore.ts')

const t = (k, o) => (o ? `${k}${JSON.stringify(o)}` : k)
const board = (id, x, y, z, width, height, depth, extra = {}) => ({
  id, name: id, width, height, depth, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', color: '#fff', ...extra
})
// the shelf unit "Musterregal": a side, a bottom and a shelf 300 up
const side = board('side', 0, 0, 0, 18, 720, 300)
const bottom = board('bottom', 18, 0, 0, 564, 18, 300)
const shelf = board('shelf', 18, 300, 0, 564, 18, 300)
const clear = (extra = {}) => ({ id: 'k1', name: 'Lichte Höhe', a: { boardId: 'bottom', face: '+y' }, b: { boardId: 'shelf', face: '-y' }, target: 282, minus: 0.5, plus: 0.5, ...extra })
const project = (keyDimensions, boards = [side, bottom, shelf], visible = true) => ({
  name: 'Musterregal', assemblies: [{ id: 'a', name: 'Regal', visible, boards, joints: [] }], keyDimensions
})
const one = (dim, boards, visible) => keyDimensionChecks(project([dim], boards, visible))[0]

test('a key dimension is the distance between the two faces, checked against its limits', () => {
  assert.equal(faceAt(bottom, '+y'), 18)
  assert.equal(faceAt(shelf, '-y'), 300)
  const ok = one(clear())
  assert.deepEqual([ok.state, ok.actual, ok.deviation, ok.axis, ok.n], ['ok', 282, 0, 'y', 1])
  const out = one(clear({ target: 280, minus: 0, plus: 1 }))
  assert.deepEqual([out.state, out.deviation], ['out', 2])
  // it follows the parts: the shelf 1 mm higher is still within +1
  const moved = one(clear({ target: 282, minus: 0, plus: 1 }), [side, bottom, { ...shelf, position: { x: 18, y: 301, z: 0 } }])
  assert.deepEqual([moved.state, moved.actual], ['ok', 283])
})

test('what cannot be judged is never ok: to mark, no limits, turned, other axes, a part gone or not counting', () => {
  assert.equal(one(clear({ mark: true })).state, 'mark', 'not final: marked on the workpiece, the model value is provisional')
  const { minus: _m, ...noMinus } = clear()
  assert.deepEqual([one(noMinus).state, one(noMinus).reason, one(noMinus).actual], ['unknown', 'noLimits', 282])
  assert.equal(one(clear(), [side, bottom, { ...shelf, rotation: { x: 0, y: 0, z: 4 } }]).reason, 'turned')
  assert.equal(one(clear({ b: { boardId: 'shelf', face: '-x' } })).reason, 'axes')
  assert.equal(one(clear(), [side, bottom]).reason, 'partMissing')
  assert.equal(one(clear(), undefined, false).reason, 'notCounting')
})

test('words: the toleranced value and one line with both faces and the result', () => {
  assert.equal(toleranceText(clear({ plus: 1, minus: 0 }), t, 'de'), '282 +1 / −0')
  assert.equal(toleranceText(clear({ target: 282.25, plus: 0.5, minus: 0.5 }), t, 'de'), '282,3 +0,5 / −0,5')
  assert.match(toleranceText({ target: 282 }, t, 'de'), /keyDims\.noLimitsShort/)
  const line = keyDimensionLine(one(clear({ source: 'Datenblatt', compensatedBy: 'side' })), t, 'de', (id) => `Regal ${id}`)
  assert.match(line, /^K1 Lichte Höhe: 282 \+0,5 \/ −0,5 · Regal bottom keyDims\.face\.\+y – Regal shelf keyDims\.face\.-y · keyDims\.state\.ok/)
  assert.match(line, /Datenblatt/)
  assert.match(line, /Regal side/)
})

test('on the shop drawing: a toleranced dimension where it runs along the part\'s face, listed on every part it names', () => {
  // along the depth (z): from the back face of the shelf to the front face of the side
  const depth = { id: 'k2', name: 'Tiefe', a: { boardId: 'shelf', face: '-z' }, b: { boardId: 'side', face: '+z' }, target: 300, minus: 0, plus: 0, mark: true }
  const p = project([clear(), depth])
  const checks = keyDimensionChecks(p)
  // the clear height runs through the thickness of bottom and shelf: nothing to draw there, but listed
  assert.equal(keyDimensionOnDrawing(bottom, checks[0]), null)
  // the depth runs along the side's face (height × depth) from one edge to the other
  const seg = keyDimensionOnDrawing(side, checks[1])
  assert.ok(seg)
  assert.equal(Math.abs(seg.x2 - seg.x1) + Math.abs(seg.y2 - seg.y1), 300)
  const html = shopDrawingsHtml(p, { lang: 'de', t, workshop: workshopOutput(p, t, 'de'),
    release: { state: 'draft', title: 'Entwurf – nicht freigegeben', changes: [], line: 'Entwurf – nicht freigegeben' } })
  assert.equal((html.match(/data-key-dimension="2"/g) ?? []).length, 2, 'drawn on the side and the shelf')
  assert.equal((html.match(/<div[^>]*data-key-dimension>/g) ?? []).length, 4, 'listed under bottom and shelf (K1), shelf and side (K2)')
  assert.match(html, /K2 300 \+0 \/ −0/)
  assert.match(html, /stroke-dasharray="2 1\.2"[^>]*\/><line/, 'to be marked: dashed')
  // the release mark on top, as on every workshop output (utils/releaseText withReleaseMark), and in the title blocks
  assert.match(html, /<div class="release-mark" data-release="draft"[^>]*>Entwurf – nicht freigegeben/)
  assert.match(html, /data-release="draft" data-draft>Entwurf – nicht f/)
})

test('loading: kept with every field, known; entries that are none dropped and said; limits that are none dropped', () => {
  const good = project([clear({ source: 'Datenblatt', compensatedBy: 'side', checkStepId: 's1', mark: false, extra: 'neu' })])
  const loaded = validateProject(structuredClone(good))
  assert.deepEqual(loaded.keyDimensions[0].a, { boardId: 'bottom', face: '+y' })
  assert.equal(loaded.keyDimensions[0].extra, 'neu', 'an unknown field stays')
  assert.deepEqual(describeLoadChanges(good, loaded).filter(isLoadChange), [])
  const names = describeLoadChanges(good, loaded).map((c) => c.field)
  assert.ok(names.every((f) => !/source|compensatedBy|checkStepId|mark|target|minus|plus/.test(f)), names.join(', '))
  // an old file: no key dimensions, nothing added
  assert.equal(validateProject(structuredClone(project(undefined))).keyDimensions, undefined)
  // a face that is none, a target that is no number: the entry goes; a limit below 0: the limit goes
  const bad = project([clear({ id: 'k1' }), clear({ id: 'k2', a: { boardId: 'bottom', face: 'oben' } }), clear({ id: 'k3', target: 'x' }), clear({ id: 'k4', minus: -1 })])
  const loadedBad = validateProject(structuredClone(bad))
  assert.deepEqual(loadedBad.keyDimensions.map((d) => [d.id, d.minus]), [['k1', 0.5], ['k4', undefined]])
  const lines = describeLoadChanges(bad, loadedBad).filter(isLoadChange).map((c) => formatLoadChange(c, 'de'))
  assert.equal(lines.length, 3, lines.join('\n'))
  assert.equal(lines.filter((l) => /Schlüsselmaß \d entfernt/.test(l)).length, 2, lines.join('\n'))
  assert.ok(lines.some((l) => /Grenze unten entfernt \(-1\)/.test(l)), lines.join('\n'))
  // a repeated id gets a new one
  const twice = validateKeyDimensions([clear(), clear()])
  assert.notEqual(twice[0].id, twice[1].id)
})

test('the store adds, replaces and removes a key dimension, one undo step each', () => {
  const store = () => useProjectStore.getState()
  store().loadProject(project(undefined))
  const id = store().setKeyDimension(clear())
  assert.equal(id, 'k1')
  assert.equal(store().project.keyDimensions.length, 1)
  store().setKeyDimension(clear({ target: 281 }))
  assert.deepEqual(store().project.keyDimensions.map((d) => d.target), [281])
  assert.equal(store().setKeyDimension({ name: 'kaputt' }), '', 'not a key dimension: nothing made')
  store().removeKeyDimension('k1')
  assert.deepEqual(store().project.keyDimensions, [])
  assert.equal(useProjectStore.temporal.getState().pastStates.length, 3)
})
