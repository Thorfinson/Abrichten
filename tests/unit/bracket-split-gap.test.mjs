// A bracket's own screws (Fastener.fastenFrom 'each', decision 0130) could only be split half and half between the two
// parts, and a bracket across a gap between two parts was not drilled at all: "the parts do not touch". Decision 0200:
//  - how many of the pieces go into part A may be stated (Fastener.intoA), the rest go into part B; of stated positions
//    the first ones are part A's;
//  - where the parts are apart and the bracket's leg reaches over the gap, the screws are drilled where the leg lies on
//    each part, and the list says the gap is bridged; a gap the leg does not reach over is said and not drilled.
// Known answers on an invented shelf unit "Musterregal": a bottom held to a side by 40 mm angle brackets with 4 × 16
// screws. Files without the field and parts that touch drill exactly as before (fastener-direction.test.mjs).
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
const { collectDrillings, bridgedGap, DEFAULT_ROWS, EACH_MIN_ON_PART_MM } = await import('../../src/renderer/src/utils/drillings.ts')
const { reachProblems } = await import('../../src/renderer/src/utils/drillingReach.ts')
const { fastenerBodies } = await import('../../src/renderer/src/utils/drillingBodies.ts')
const { validateProject } = await import('../../src/renderer/src/utils/validateProject.ts')
const { describeLoadChanges, formatLoadChange } = await import('../../src/renderer/src/utils/loadChanges.ts')
const { collectFindings } = await import('../../src/renderer/src/utils/findings.ts')
const { translateFrom } = await import('../../src/renderer/src/services/contactText.ts')
const deWords = (await import('../../src/renderer/src/i18n/de.json', { with: { type: 'json' } })).default
const enWords = (await import('../../src/renderer/src/i18n/en.json', { with: { type: 'json' } })).default

const board = (id, x, y, z, width, height, depth) => ({
  id, name: id, width, height, depth, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', color: '#fff'
})
const fastener = (id, type, diameter, length, quantity, extra = {}) => ({ id, type, diameter, length, quantity, headType: 'countersunk', material: 'steel', ...extra })
const side = board('side', 0, 0, 0, 18, 720, 300)
/** The bottom, `gap` mm away from the side's inner face */
const bottom = (gap = 0) => board('bottom', 18 + gap, 0, 0, 72, 18, 300)
const brackets = (leg = 40) => fastener('w', 'angle_bracket', 40, leg, 2)
const screws = (quantity, extra = {}) => fastener('s', 'wood_screw', 4, 16, quantity, { fastenFrom: 'each', ...extra })
const joint = (fasteners) => ({ id: 'j', type: 'butt', boardA: 'bottom', boardB: 'side', position: { x: 0, y: 0, z: 0 }, fasteners })
const project = (fasteners, boards = [side, bottom()], steps) => ({
  id: 'p', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '', updatedAt: '',
  assemblies: [{ id: 'a', name: 'Regal', visible: true, boards, joints: [joint(fasteners)] }],
  ...(steps ? { assemblySteps: steps.map((ids, i) => ({ id: `s${i}`, title: `Schritt ${i + 1}`, boardIds: ids })) } : {})
})
const rows = { ...DEFAULT_ROWS, mode: 'off' }
const plan = (fasteners, boards) => collectDrillings(project(fasteners, boards), rows)
const reasons = (p) => p.notes.filter((n) => n.source === 'joint').map((n) => n.reason)
const count = (p, id) => (p.byBoard.get(id) ?? []).length

test('a stated split: two screws into the bottom, four into the side; without it half and half as before', () => {
  const before = plan([brackets(), screws(6)])
  assert.deepEqual([count(before, 'bottom'), count(before, 'side')], [3, 3])
  const p = plan([brackets(), screws(6, { intoA: 2 })])
  assert.deepEqual([count(p, 'bottom'), count(p, 'side')], [2, 4])
  assert.deepEqual(reasons(p), ['noDrilling'], 'a stated split is no odd count to tell of')
  // each part's pieces are spread along the contact on their own: two at the end distances, four between them
  assert.deepEqual(p.byBoard.get('bottom').map((h) => h.y).sort((x, y) => x - y), [50, 250])
  assert.deepEqual(p.byBoard.get('side').map((h) => h.x), [50, 116.7, 183.3, 250])
  // an odd count that is stated is not "the one more into part A"
  assert.deepEqual(reasons(plan([brackets(), screws(5, { intoA: 1 })])), ['noDrilling'])
  assert.deepEqual(reasons(plan([brackets(), screws(5)])), ['noDrilling', 'eachOdd'])
})

test('all into one part: a row for each part, each of its own size', () => {
  const intoSide = fastener('s1', 'wood_screw', 5, 14, 4, { fastenFrom: 'each', intoA: 0 })
  const intoBottom = fastener('s2', 'wood_screw', 3, 12, 2, { fastenFrom: 'each', intoA: 2 })
  const p = plan([brackets(), intoSide, intoBottom])
  assert.deepEqual(p.byBoard.get('side').map((h) => [h.diameter, h.depth]), Array(4).fill([3, 14]))
  assert.deepEqual(p.byBoard.get('bottom').map((h) => [h.diameter, h.depth]), Array(2).fill([2, 12]))
})

test('stated positions with a split: the first ones are part A\'s, the rest part B\'s', () => {
  const p = plan([brackets(), screws(3, { positions: [60, 150, 240], intoA: 1 })])
  // (the bottom's drawing counts from its front edge: 60 mm from the back of the 300 mm contact is 240 there)
  assert.deepEqual(p.byBoard.get('bottom').map((h) => h.y), [240])
  assert.deepEqual(p.byBoard.get('side').map((h) => h.x), [150, 240])
  // without the split: alternately A, B, as before
  const alt = plan([brackets(), screws(3, { positions: [60, 150, 240] })])
  assert.deepEqual([count(alt, 'bottom'), count(alt, 'side')], [2, 1])
})

test('a bracket across a gap: drilled where its leg lies on each part, and said', () => {
  const p = plan([brackets(), screws(8)], [side, bottom(10)])
  assert.deepEqual(reasons(p), ['eachBridged', 'noDrilling'])
  assert.deepEqual(p.notes.find((n) => n.reason === 'eachBridged').mm, 10)
  // the side (it meets with its face): as where the parts touch, 20 mm above the bottom's top
  assert.deepEqual(p.byBoard.get('side').map((h) => [h.kind, h.into.face, h.y]), Array(4).fill(['pilot', 'max', 38]))
  // the bottom: the leg starts at the side's face and lies on the bottom from 10 to 40 mm, so the screw sits in the
  // middle of that, 15 mm in from the bottom's edge (20 mm where the parts touch)
  assert.deepEqual(p.byBoard.get('bottom').map((h) => [h.kind, h.depth, h.into.face, h.x]), Array(4).fill(['pilot', 16, 'max', 15]))
  // a record, not a finding to act on, in words in both languages
  for (const [lang, words, re] of [['de', deWords, /10 mm auseinander: der Winkel überbrückt den Spalt/], ['en', enWords, /10 mm apart: the bracket bridges the gap/]]) {
    const w = { t: translateFrom(words), lang, unit: 'mm', part: (id) => id }
    const { findings } = collectFindings(validateProject(project([brackets(), screws(8)], [side, bottom(10)])), w, { statics: null, drillings: p })
    const drilling = findings.filter((f) => f.kind === 'drilling')
    assert.deepEqual(drilling.map((f) => f.severity), ['info', 'info'], 'the bridged gap is for the record')
    assert.match(drilling.map((f) => f.text).join(' | '), re)
  }
})

test('a gap the leg does not reach over is said, and nothing is drilled', () => {
  assert.equal(bridgedGap(joint([brackets(), screws(8)]), bottom(25), side).bridges, true, `a 40 mm leg lies ${EACH_MIN_ON_PART_MM} mm on the part`)
  const p = plan([brackets(), screws(8)], [side, bottom(26)])
  assert.deepEqual(reasons(p), ['eachGapWide'])
  assert.deepEqual([count(p, 'bottom'), count(p, 'side')], [0, 0])
  // a longer bracket reaches
  assert.deepEqual(reasons(plan([brackets(60), screws(8)], [side, bottom(26)])), ['eachBridged', 'noDrilling'])
  // parts that are apart without screws fixed into each part: as before
  assert.deepEqual(reasons(plan([brackets()], [side, bottom(10)])), ['noContact'])
  assert.equal(bridgedGap(joint([brackets()]), bottom(10), side), null)
  // a through-screw beside the bracket's screws has no contact to be drilled along, and is said
  const mixed = plan([brackets(), screws(8), fastener('t', 'wood_screw', 4, 40, 2)], [side, bottom(10)])
  assert.deepEqual(reasons(mixed), ['eachBridged', 'noDrilling', 'noContact'])
})

test('a part between the two does not stop the bracket\'s own screws', () => {
  // a 10 mm filler fills the gap: the bracket reaches over it, the through-screws go through it (decision 0123)
  const filler = board('filler', 18, 0, 0, 10, 18, 300)
  const p = plan([brackets(), screws(8), fastener('t', 'wood_screw', 4, 50, 2)], [side, bottom(10), filler])
  assert.ok(!reasons(p).includes('throughPart'), 'the bracket and its screws are not sent through the filler')
  assert.equal(p.byBoard.get('bottom').filter((h) => h.source.fastenerId === 's').length, 4)
  assert.equal(p.byBoard.get('side').filter((h) => h.source.fastenerId === 's').length, 4)
  assert.equal(p.byBoard.get('filler').filter((h) => h.kind === 'clearance').length, 2, 'the through-screws still pass the filler')
})

test('the bracket\'s body and the reach of its screws follow the gap', () => {
  const touching = fastenerBodies(joint([brackets(), screws(8)]), bottom(), side)
  const apart = fastenerBodies(joint([brackets(), screws(8)]), bottom(10), side)
  // the corner stays on the side's face: the same L, its lower leg now over the gap
  assert.deepEqual(apart, touching)
  assert.equal(apart.length, 4)
  assert.deepEqual(fastenerBodies(joint([brackets(), screws(8)]), bottom(30), side), [], 'a leg that does not reach: no body')
  // a panel standing in the corner earlier blocks the screws into the side, as where the parts touch
  const inCorner = board('inner', 110, 0, 0, 18, 720, 300)
  const each = reachProblems(project([brackets(), screws(8)], [side, bottom(10), inCorner], [['inner'], ['side', 'bottom']]))
  assert.deepEqual(each.map((r) => [r.throughId, r.blockerId, r.count]), [['side', 'inner', 4]])
})

test('loading keeps a usable split and reports an unusable one, in words', () => {
  const raw = project([brackets(), screws(6, { intoA: 2 }), fastener('x', 'wood_screw', 4, 16, 4, { fastenFrom: 'each', intoA: 9 }),
    fastener('y', 'wood_screw', 4, 40, 2, { intoA: 1 }), fastener('z', 'wood_screw', 4, 16, 2, { fastenFrom: 'each', intoA: 0.5 })])
  const loaded = validateProject(raw)
  assert.deepEqual(loaded.assemblies[0].joints[0].fasteners.map((f) => f.intoA), [undefined, 2, undefined, undefined, undefined])
  const lines = describeLoadChanges(raw, loaded).filter((c) => /fasteners/.test(c.field))
  assert.deepEqual(lines.map((c) => [c.kind, c.field]), [
    ['removed', 'joints[0].fasteners[2].intoA'], ['removed', 'joints[0].fasteners[3].intoA'], ['removed', 'joints[0].fasteners[4].intoA']])
  assert.match(formatLoadChange(lines[0], 'de'), /davon in Teil A/)
  assert.match(formatLoadChange(lines[0], 'en'), /pieces into part A/)
  // an old file has no such field and nothing to report
  const old = project([brackets(), screws(6)])
  assert.deepEqual(describeLoadChanges(old, validateProject(structuredClone(old))).filter((c) => /fasteners/.test(c.field)), [])
})
