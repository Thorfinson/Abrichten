// What the statics overlay says on the model (decisions 0082, 0285): what fails is a label; what is quiet — a warning,
// a doubt in the numbers, a contact whose class is not known, that moves or whose strength is not proven — a small
// marker in its state's colour with the same text on hover; one mark per part at most; the labels take their places
// selected first, then the load path, then what fails worst. On an invented shelf unit "Musterregal" and parts made up
// for the purpose.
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
const { staticLabel, isLoudLabel, markKind, quietState, labelRank, breaksAt } = await import('../../src/renderer/src/utils/staticMarks.ts')
const { notCheckedShort } = await import('../../src/renderer/src/services/contactText.ts')
const { WORDS, translator } = await import('../../scripts/lib/app.mjs')

const t = (k, p = {}) => `${k}${Object.keys(p).length ? ' ' + JSON.stringify(p) : ''}`
const board = (id, w, h, d, pos, extra = {}) => ({
  id, name: id, width: w, height: h, depth: d,
  position: { x: pos[0], y: pos[1], z: pos[2] }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex-birke', color: '#fff', ...extra
})
const screw = (a, b) => ({ id: `${a}-${b}`, type: 'screw', boardA: a, boardB: b, position: { x: 0, y: 0, z: 0 },
  fasteners: [{ id: 's', type: 'wood_screw', diameter: 4, length: 40, quantity: 4, headType: 'countersunk', material: 'steel' }] })
function musterregal({ loose = false } = {}) {
  const boards = [
    board('links', 18, 720, 300, [0, 0, 0]),
    board('rechts', 18, 720, 300, [582, 0, 0]),
    board('fach', 564, 19, 300, [18, 400, 0]),
    ...(loose ? [board('lose', 400, 18, 300, [100, 900, 0])] : [])
  ]
  return simulateStatics(boards, { payloadKg: 20, joints: [screw('fach', 'links'), screw('fach', 'rechts')] })
}

/** A part's result, made up: only what the marks read */
const part = (o) => ({ boardId: 'x', status: 'ok', uMax: 0.3, sagMax: 0.2, deflectionMm: 0.4, allowableDeflectionMm: 2, governing: 'stress', ...o })

test('what fails is loud: a label that says why, also for a part without support', () => {
  const sim = musterregal({ loose: true })
  const r = sim.results.get('lose')
  assert.equal(r.status, 'unsupported')
  assert.equal(isLoudLabel(r), true)
  // before, only its colour and the legend said it unless it was selected; the labels give way to each other now
  assert.match(staticLabel(r, false, 'stress', t, 'de'), /^sim\.unsupported/)
  assert.equal(markKind(r, staticLabel(r, false, 'stress', t, 'de')), 'label')
  // a part that breaks
  const breaks = part({ status: 'critical', uMax: 1.18 })
  assert.equal(isLoudLabel(breaks), true)
  assert.equal(markKind(breaks, staticLabel(breaks, false, 'stress', t, 'de')), 'label')
  assert.match(staticLabel(breaks, false, 'stress', t, 'de'), /sim\.labelBreak/)
  // a load path that does not reach the floor, a real contact problem
  assert.equal(isLoudLabel(part({ loadPath: { endsIn: ['y'] } })), true)
  assert.equal(isLoudLabel(part({ unproven: [{ class: 'problem' }] })), true)
})

test('what is quiet is a marker in its state colour, with the same text it would have had as a label', () => {
  const warning = part({ status: 'warning', uMax: 0.85 })
  const text = staticLabel(warning, false, 'stress', t, 'de')
  assert.match(text, /sim\.labelMax/)
  assert.equal(markKind(warning, text), 'marker')
  assert.equal(quietState(warning), 'warning')
  // doubts: an elastic bed, an order the result depends on, a contact whose class is not known, one that moves
  for (const o of [{ unsure: [{ reason: 'bett' }] }, { unsure: [{ reason: 'folge' }] }, { unproven: [{ class: 'unknown' }] }, { unproven: [{ class: 'movable' }] }, { unproven: [{ class: 'unproven' }] }]) {
    const r = part(o)
    const said = staticLabel(r, false, 'stress', t, 'de')
    assert.ok(said, JSON.stringify(o))
    assert.equal(isLoudLabel(r), false, JSON.stringify(o))
    assert.equal(markKind(r, said), 'marker', JSON.stringify(o))
    assert.equal(quietState(r), 'unknown', 'a doubt is unknown, never a warning or OK')
  }
  // one mark per part: the most serious note and how many more
  const many = part({ status: 'warning', unsure: [{ reason: 'bett' }], unproven: [{ class: 'unknown' }] })
  assert.match(staticLabel(many, false, 'stress', t, 'de'), /sim\.moreNotes \{"count":1\}/)
  // the label of what fails names what fails, and counts its quiet notes; their words stay in the full text
  const fails = part({ status: 'unsupported', uMax: 0, unproven: [{ class: 'unknown' }, { class: 'unproven' }] })
  assert.equal(staticLabel(fails, false, 'stress', t, 'de', { quietAsCount: true }), 'sim.unsupported sim.moreNotes {"count":2}')
  assert.match(staticLabel(fails, false, 'stress', t, 'de'), /^sim\.unsupported · sim\.unprovenShort/)
  const broken = part({ status: 'critical', uMax: 1.2, loadPath: { endsIn: [] }, unsure: [{ reason: 'bett' }] })
  assert.equal(staticLabel(broken, false, 'stress', t, 'de', { quietAsCount: true }), 'sim.labelBreak {"u":120} · sim.loadPathShort sim.moreNotes {"count":1}')
  // a quiet part selected, or on the load path the statics view shows, is labelled
  assert.equal(markKind(warning, text, { selected: true }), 'label')
  assert.equal(markKind(warning, text, { onPath: true }), 'label')
  // nothing to say: nothing drawn
  const ok = part({})
  assert.equal(staticLabel(ok, false, 'stress', t, 'de'), null)
  assert.equal(markKind(ok, null), null)
})

test('a part that is not checked is never drawn as one that breaks, whatever number it carries', () => {
  // a post whose top nothing holds: 200 % as a free post, not checked (decision 0471)
  const post = part({ status: 'notChecked', uMax: 2, governing: 'buckling', notChecked: { reason: 'freeTop', uFree: 2, uHeld: 0.53 } })
  assert.equal(breaksAt(post, 'stress'), false)
  assert.equal(breaksAt(part({ status: 'critical', uMax: 1.18 }), 'stress'), true)
  assert.equal(breaksAt(part({ status: 'critical', uMax: 1.18 }), 'deflection'), false, 'the map of the sag shows no break')
  assert.equal(breaksAt(part({ status: 'critical', uMax: 0.4 }), 'stress'), false, 'critical by its sag')
  assert.equal(isLoudLabel(post), false)
})

test('the label of a part that is not checked is a few words; the whole sentence with what to do is its text on hover', async () => {
  const post = part({ status: 'notChecked', uMax: 2, notChecked: { reason: 'freeTop', uFree: 2, uHeld: 0.53 } })
  const de = await translator('de')
  assert.equal(staticLabel(post, true, 'stress', de, 'de', { short: true }), 'nicht geprüft: oben hält es nichts')
  assert.match(staticLabel(post, true, 'stress', de, 'de'), /200 %.*befestige es an der Wand$/)
  assert.equal(staticLabel(post, false, 'stress', de, 'de', { short: true }), null, 'not selected: no label, as before')
  // every reason has its few words, in both languages: the ones the whole sentences have
  const reasons = Object.keys(WORDS.de.sim.notCheckedWhy).filter((k) => !/Way/.test(k)).sort()
  for (const lang of ['de', 'en']) {
    const few = WORDS[lang].sim.notCheckedFew
    assert.deepEqual(Object.keys(few).sort(), reasons, lang)
    for (const [k, v] of Object.entries(few)) assert.ok(v.length <= 48, `${lang} ${k}: ${v}`)
  }
  assert.equal(notCheckedShort({ notChecked: { reason: 'grain', grain: 'thickness', ways: [] } }, de), WORDS.de.sim.notCheckedFew.grainThickness)
  assert.equal(notCheckedShort({}, de), null)
})

test('the labels take their places selected first, then the load path, then the worst', () => {
  const a = { r: part({ boardId: 'a', status: 'critical', uMax: 1.4 }) }
  const b = { r: part({ boardId: 'b', status: 'critical', uMax: 1.1 }) }
  const c = { r: part({ boardId: 'c', status: 'unsupported', uMax: 0 }) }
  const d = { r: part({ boardId: 'd', status: 'warning', uMax: 0.8 }), selected: true }
  const e = { r: part({ boardId: 'e', status: 'ok', uMax: 0.2 }), onPath: true }
  const f = { r: part({ boardId: 'f', loadPath: { endsIn: [] } }) }
  const order = [f, c, b, a, e, d].sort(labelRank).map((x) => x.r.boardId)
  assert.deepEqual(order, ['d', 'e', 'a', 'b', 'c', 'f'])
  // the same every time: equals by id
  const g = { r: part({ boardId: 'g', status: 'critical', uMax: 1.1 }) }
  assert.deepEqual([g, b].sort(labelRank).map((x) => x.r.boardId), ['b', 'g'])
})
