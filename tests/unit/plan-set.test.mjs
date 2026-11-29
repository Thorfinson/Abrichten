// Plan sets (utils/planSet, utils/planSetLog, decision 0103): the parts that count seen from the front, the right
// and above as the app's 2D views show them, sections across a chosen plane, dimension chains (overall, per bay,
// per part), and a change list of the printed sets kept by the model's fingerprint.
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
const { drawnParts, dimensionChains, planSheetSvg, planSetHtml, planSetSpecs, sheetTitle } = await import('../../src/renderer/src/utils/planSet.ts')
const { modelFingerprint, changesBetween, modelPrints, withPrintedSet, changesSinceLastSet, revisionLine, changeText, validatePlanSets } = await import('../../src/renderer/src/utils/planSetLog.ts')
const { validateProject } = await import('../../src/renderer/src/utils/validateProject.ts')
const { describeLoadChanges, isLoadChange } = await import('../../src/renderer/src/utils/loadChanges.ts')

const t = (k, o) => (o ? `${k}${JSON.stringify(o)}` : k)
const board = (id, x, y, z, width, height, depth, extra = {}) => ({
  id, name: id, width, height, depth, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', color: '#d2b48c', partNo: 1, ...extra
})
// the shelf unit "Musterregal", 600 × 720 × 300: two sides and a middle one, bottom, shelf, top, a back and a door
const boards = () => [
  board('left', 0, 0, 0, 18, 720, 300, { partNo: 1 }), board('right', 582, 0, 0, 18, 720, 300, { partNo: 2 }), board('middle', 291, 18, 6, 18, 684, 294, { partNo: 3 }),
  board('bottom', 18, 0, 6, 564, 18, 294, { partNo: 4 }), board('shelf', 18, 300, 6, 273, 18, 294, { partNo: 5 }), board('top', 18, 702, 6, 564, 18, 294, { partNo: 6 }),
  board('back', 18, 18, 0, 564, 684, 6, { partNo: 7 }), board('door', 0, 0, 300, 600, 720, 19, { partNo: 8 })
]
const project = (list = boards(), extra = {}) => ({ name: 'Musterregal <A&B>', assemblies: [{ id: 'a', name: 'Regal', visible: true, boards: list, joints: [] }], ...extra })
const ext = (p, axis) => { const v = p.outline.map((q) => q[axis]); return [Math.min(...v), Math.max(...v)] }
const byId = (parts) => new Map(parts.map((p) => [p.board.id, p]))

test('the three views see the parts as the app\'s 2D views do', () => {
  const front = byId(drawnParts(project().assemblies[0].boards, { view: 'front' }))
  assert.deepEqual([ext(front.get('middle'), 0), ext(front.get('middle'), 1)], [[291, 309], [18, 702]])
  // far first: the back before the shelf before the door
  const order = drawnParts(project().assemblies[0].boards, { view: 'front' }).map((p) => p.board.id)
  assert.ok(order.indexOf('back') < order.indexOf('shelf') && order.indexOf('shelf') < order.indexOf('door'))
  // from the right: depth runs to the left (the back on the right)
  const side = byId(drawnParts(project().assemblies[0].boards, { view: 'side' }))
  assert.deepEqual(ext(side.get('back'), 0), [-6, 0])
  assert.deepEqual(ext(side.get('door'), 0), [-319, -300])
  // from above: the wall side at the top
  const top = byId(drawnParts(project().assemblies[0].boards, { view: 'top' }))
  assert.deepEqual(ext(top.get('door'), 1), [-319, -300])
})

test('a section leaves out what lies before the plane and cuts what crosses it', () => {
  const parts = byId(drawnParts(project().assemblies[0].boards, { view: 'front', section: 150 }))
  assert.equal(parts.has('door'), false, 'in front of the plane')
  assert.equal(parts.get('back').cut, undefined, 'behind the plane: seen, not cut')
  const shelf = parts.get('shelf')
  assert.deepEqual([ext({ outline: shelf.cut }, 0), ext({ outline: shelf.cut }, 1)], [[18, 291], [300, 318]], 'its cross-section')
  // from above at 310 mm: a floor plan through the shelf
  const plan = byId(drawnParts(project().assemblies[0].boards, { view: 'top', section: 310 }))
  assert.ok(plan.get('shelf').cut && !plan.has('top'))
})

test('dimension chains: overall, per bay between the dividing panels, per part; repeats left out', () => {
  const parts = drawnParts(project().assemblies[0].boards, { view: 'front' })
  const across = dimensionChains(parts, 0, 'x')
  assert.deepEqual(across.overall, [0, 600])
  assert.deepEqual(across.bays, [0, 18, 291, 309, 582, 600])
  assert.deepEqual(across.parts, [], 'every part ends where a bay does: not repeated')
  const up = dimensionChains(parts, 1, 'y')
  assert.deepEqual(up.overall, [0, 720])
  // the bottom, the top and the shelf divide the height (the shelf spans less than the full width, but a third of it)
  assert.deepEqual(up.bays, [0, 18, 300, 318, 702, 720])
})

test('a sheet: parts in their tone, hidden edges dashed, chains, a title block with the revision and the draft mark', () => {
  const words = { title: 'Ansicht von vorn', revision: 'Rev. 2 · 29.11.2026 · Modell 0a1b2c3d', release: { state: 'draft', title: 'Entwurf – nicht freigegeben', changes: [], line: 'Entwurf – nicht freigegeben' }, projectName: 'Musterregal <A&B>',
    scale: (n) => `M 1:${n}`, chainNames: { overall: 'Gesamt', bays: 'Fächer', parts: 'Teile' }, empty: 'leer', lang: 'de' }
  const svg = planSheetSvg(project(), { view: 'front' }, words)
  assert.match(svg, /data-plan-sheet="front"/)
  assert.match(svg, /Musterregal &lt;A&amp;B&gt;/, 'the project name escaped')
  assert.doesNotMatch(svg, /<A&B>/)
  assert.match(svg, /data-revision>Rev\. 2 · 29\.11\.2026 · Modell 0a1b2c3d</)
  assert.match(svg, /data-draft>Entwurf – nicht freigegeben</)
  assert.match(svg, /M 1:10</, '600 × 720 fits at 1:10')
  assert.equal((svg.match(/data-chain="bays"/g) ?? []).length, 2)
  assert.equal((svg.match(/data-chain="overall"/g) ?? []).length, 2)
  assert.match(svg, />600</)
  assert.match(svg, />273</, 'a bay')
  assert.match(svg, /stroke-dasharray="3 2.5"/, 'hidden edges')
  const section = planSheetSvg(project(), { view: 'front', section: 150 }, { ...words, title: 'Schnitt' })
  assert.match(section, /data-cut/)
  assert.match(section, /url\(#hatch\)/)
  const empty = planSheetSvg(project([]), { view: 'top' }, words)
  assert.match(empty, />leer</)
  // the document: one page per sheet, three views and the sections asked for
  const specs = planSetSpecs([{ view: 'side', section: 100 }])
  assert.deepEqual(specs.map((s) => [s.view, s.section]), [['front', undefined], ['side', undefined], ['top', undefined], ['side', 100]])
  const html = planSetHtml(project(), specs, { t, lang: 'de', release: { state: 'draft', title: 'Entwurf', changes: [], line: 'Entwurf' }, revision: 'Rev. 1' })
  assert.equal((html.match(/class="plan-sheet"/g) ?? []).length, 4)
  assert.doesNotMatch(html, /<script/i)
  assert.match(sheetTitle({ view: 'side', section: 100 }, t, 'de'), /planSet\.section\{"axis":"x","at":"100"/)
})

test('the change list: fingerprint, what changed since the last printed set, numbered revisions', () => {
  const p = project()
  assert.equal(modelFingerprint(p), modelFingerprint(project()), 'the same model, the same fingerprint')
  assert.equal(changesSinceLastSet(p), null, 'no set printed yet')
  const first = withPrintedSet(p, '2026-11-29T10:00:00.000Z')
  assert.deepEqual(first.revisions.map((r) => [r.n, r.changes]), [[1, []]])
  // the shelf moved up and got higher, the door removed, a new filler, a joint added
  const list = boards().filter((b) => b.id !== 'door').map((b) => (b.id === 'shelf' ? { ...b, height: 19, position: { ...b.position, y: 310 } } : b))
  const changed = project([...list, board('filler', 600, 0, 0, 50, 720, 18, { partNo: 9 })], { planSets: first })
  changed.assemblies[0].joints = [{ id: 'j', type: 'glued', boardA: 'left', boardB: 'bottom', position: { x: 0, y: 0, z: 0 }, fasteners: [] }]
  const since = changesSinceLastSet(changed)
  assert.deepEqual(since.map((c) => [c.kind, c.label, c.what]), [
    ['changed', 'Regal 5 shelf', ['size', 'position']], ['added', 'Regal 9 filler', undefined], ['removed', 'Regal 8 door', undefined], ['joints', '', undefined]
  ])
  assert.equal(changeText(since[0], t), 'planSet.change.changed{"part":"Regal 5 shelf","what":"planSet.what.size, planSet.what.position"}')
  const second = withPrintedSet(changed, '2026-11-30T10:00:00.000Z')
  assert.deepEqual(second.revisions.map((r) => [r.n, r.changes.length]), [[1, 0], [2, 4]])
  assert.notEqual(second.revisions[1].fingerprint, second.revisions[0].fingerprint)
  assert.deepEqual(changesSinceLastSet({ ...changed, planSets: second }), [], 'printed: nothing changed since')
  assert.match(revisionLine(second.revisions[1], t, 'de', false), /^planSet\.rev\{"n":2\} · 30\.11\.2026 · planSet\.fingerprint\{"hash":"[0-9a-f]{8}"\} · planSet\.since\{"n":1,/)
  // unticked parts do not count
  assert.deepEqual(modelPrints({ assemblies: [{ ...project().assemblies[0], visible: false }] }).parts, {})
})

test('loading: the change list is kept and known; revisions that are none are dropped and said', () => {
  const log = withPrintedSet(project(), '2026-11-29T10:00:00.000Z')
  const file = project(boards(), { planSets: log })
  const loaded = validateProject(structuredClone(file))
  assert.deepEqual(loaded.planSets, log)
  assert.deepEqual(describeLoadChanges(file, loaded), [], 'nothing changed, nothing unknown')
  assert.equal(validateProject(structuredClone(project())).planSets, undefined)
  const bad = project(boards(), { planSets: { ...log, revisions: [...log.revisions, { n: 'zwei', date: 'x', fingerprint: 'y', changes: [] }] } })
  const loadedBad = validateProject(structuredClone(bad))
  assert.equal(loadedBad.planSets.revisions.length, 1)
  assert.equal(describeLoadChanges(bad, loadedBad).filter(isLoadChange).length, 1)
  assert.equal(validatePlanSets('nein'), undefined)
})
