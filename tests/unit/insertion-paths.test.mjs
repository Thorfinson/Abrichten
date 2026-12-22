// Guards the insertion paths (utils/insertionPaths): a part placed in a step must come in along at least one straight
// way — from the front, above, the left, the right or the back — past the parts installed before; a part that cannot
// is reported with the step that closes its last way. Before, only a drawer was checked when put in
// (utils/drawerTravel insertionCheck). Invented data: a shelf unit "Regal".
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
const { insertionPaths, insertionProblems, freeWays, WAY_ROOM_MM } = await import('../../src/renderer/src/utils/insertionPaths.ts')
const { planAssembly } = await import('../../src/renderer/src/utils/assemblySteps.ts')
const { insertionLines, lineText, stepChecksHtml } = await import('../../src/renderer/src/utils/assemblyInstructions.ts')
const { translateFrom } = await import('../../src/renderer/src/services/contactText.ts')
const de = translateFrom((await import('../../src/renderer/src/i18n/de.json', { with: { type: 'json' } })).default)

const board = (id, w, h, d, [x, y, z], extra = {}) => ({
  id, name: id, width: w, height: h, depth: d, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 },
  materialId: 'multiplex-birke', color: '#fff', ...extra
})
const carcass = () => [
  board('sl', 18, 700, 300, [0, 0, 0]), board('sr', 18, 700, 300, [582, 0, 0]),
  board('boden', 564, 18, 300, [18, 0, 0]), board('deckel', 564, 18, 300, [18, 682, 0])
]
const project = (boards, steps, joints = []) => ({
  id: 'p', name: 'Regal', displayUnit: 'mm', language: 'de', createdAt: '', updatedAt: '',
  assemblies: [{ id: 'a', name: 'Regal', visible: true, boards, joints }],
  assemblySteps: steps.map((boardIds, i) => ({ id: `s${i}`, title: `Schritt ${i + 1}`, boardIds }))
})
const of = (p, id) => insertionPaths(p).find((x) => x.id === id)
const BACK = () => board('rueck', 600, 700, 8, [0, 0, -8])
const DOOR = () => board('tuer', 600, 700, 19, [0, 0, 300], { role: 'visible' })
const SHELF = () => board('fb', 564, 18, 280, [18, 340, 10])

test('a shelf goes in from the front while the front is open; with the door and the back on, it cannot', () => {
  const open = project([...carcass(), BACK(), SHELF()], [['sl', 'sr', 'boden', 'deckel'], ['rueck'], ['fb']])
  const fb = of(open, 'fb')
  assert.equal(fb.state, 'free')
  assert.deepEqual(freeWays(fb), ['front'])
  assert.deepEqual(fb.ways.top.by, [{ id: 'deckel', step: 0 }])
  assert.deepEqual(fb.ways.back.by, [{ id: 'rueck', step: 1 }])
  assert.deepEqual(insertionProblems(open), [])

  const shut = project([...carcass(), BACK(), DOOR(), SHELF()], [['sl', 'sr', 'boden', 'deckel'], ['rueck', 'tuer'], ['fb']])
  const blocked = of(shut, 'fb')
  assert.equal(blocked.state, 'blocked')
  assert.deepEqual(blocked.ways.front.by, [{ id: 'tuer', step: 1 }])
  // it must go in before step 2, where the door and the back close its last ways
  assert.equal(blocked.closedAt, 1)
  assert.deepEqual(blocked.closedBy, ['rueck', 'tuer'])
  assert.deepEqual(insertionProblems(shut).map((x) => x.id), ['fb'])
  // the carcass itself, the back and the door go in
  assert.ok(['sl', 'boden', 'deckel', 'rueck', 'tuer'].every((id) => of(shut, id).state === 'free'))
  // in words, the same in the step panel and on the printed step page (and the workshop binder's)
  // the line carries its parts as ids, with a lead and its state (decision 0322); the sentence is derived from it
  const lines = insertionLines(insertionPaths(shut), 2, de)
  assert.deepEqual(lines.map((l) => [l.kind, l.state, l.lead, l.body.filter((s) => typeof s !== 'string')]), [['blocked', 'critical', 'Kein gerader Weg mehr hinein', [{ parts: ['fb'] }, { parts: ['rueck', 'tuer'] }]]])
  assert.deepEqual(lines.map((l) => lineText(l, (id) => `Regal ${id}`)), ['Kein gerader Weg mehr hinein: Regal fb – von allen Seiten verstellt. Vor Schritt 2 war noch ein gerader Weg frei (dort verstellt ihn: Regal rueck, Regal tuer). Kippen ist nicht geprüft'])
  const page = stepChecksHtml(shut, planAssembly(shut), 2, { insertion: insertionPaths(shut) }, de, 'de', (id) => `Regal ${id}`)
  // under "do" in the fixed form of a step (decision 0215); the line's lead in the critical print colour, its sentence
  // in black (decision 0323: a state colours a marker, never a paragraph — the label of the block is not coloured either)
  assert.match(page, /<h3 data-phase="do">Tun<\/h3><h4 style="[^"]*" data-block="insert">Einsetzen<\/h4><ul class="fx"><li data-state="critical"><b style="color:#b91c1c">Kein gerader Weg mehr hinein:<\/b> Regal fb – /)
  assert.doesNotMatch(page, /class="warn"/)
})

test('a part is followed along its way by its own length and a metre more: what stands farther off is not in its way', () => {
  // a strip put in last, low under what lies over it; the other run of furniture stands across the aisle
  const run = [board('rahmen', 900, 60, 300, [0, 0, 0]), board('platte', 900, 20, 340, [0, 60, 0])]
  const strip = board('blende', 900, 55, 12, [0, 0, 300])
  const plan = (gap) => of(project([...run, board('gegenueber', 900, 800, 300, [0, 0, 312 + 12 + gap]), strip], [['rahmen', 'platte', 'gegenueber'], ['blende']]), 'blende')
  assert.deepEqual(freeWays(plan(WAY_ROOM_MM + 10)), ['front', 'left', 'right'])
  assert.deepEqual(freeWays(plan(WAY_ROOM_MM - 10)), ['left', 'right'])
})

test('in one step with the door and the back, the order within the step decides', () => {
  const p = project([...carcass(), BACK(), DOOR(), SHELF()], [['sl', 'sr', 'boden', 'deckel'], ['rueck', 'tuer', 'fb']])
  const fb = of(p, 'fb')
  assert.equal(fb.state, 'free')
  assert.equal(fb.orderInStep, true)
  assert.deepEqual(fb.ways.front.sameStep, ['tuer'])
})

test('a shelf in grooves: a groove through to the front lets it slide in, a stopped one holds it', () => {
  // the shelf reaches 10 mm into each side (the dado's groove, utils/machining jointGroove)
  const dado = (id, side) => ({ id, type: 'dado', boardA: side, boardB: 'fb', position: { x: 0, y: 0, z: 0 }, fasteners: [] })
  const joints = [dado('j1', 'sl'), dado('j2', 'sr')]
  const through = project([...carcass(), board('fb', 584, 18, 300, [8, 340, 0])], [['sl', 'sr', 'boden', 'deckel'], ['fb']], joints)
  assert.deepEqual(freeWays(of(through, 'fb')), ['front', 'back'])
  const stopped = project([...carcass(), board('fb', 584, 18, 280, [8, 340, 10])], [['sl', 'sr', 'boden', 'deckel'], ['fb']], joints)
  const fb = of(stopped, 'fb')
  assert.equal(fb.state, 'blocked')
  assert.deepEqual(fb.ways.front.by, [{ id: 'sl', step: 0 }, { id: 'sr', step: 0 }])
  assert.equal(fb.closedAt, 0)
})

test('a notch lets a post through: from above, and towards the notch\'s open side only', () => {
  const post = (z) => board('pfosten', 40, 700, 40, [0, 0, z], { materialId: 'fichte' })
  // a bottom notched round a post at its front left corner: from the front its material behind the notch hits the post
  const front = board('boden', 600, 18, 300, [0, 300, 0], { cutouts: [{ id: 'k', x: 0, z: 260, width: 40, depth: 40 }] })
  const p = project([post(260), front], [['pfosten'], ['boden']])
  const b = of(p, 'boden')
  assert.equal(b.ways.front.state, 'blocked')
  assert.equal(b.ways.top.state, 'free', 'lowered over the post through the notch')
  assert.equal(b.ways.left.state, 'blocked')
  // the notch at the back left corner: sliding in from the front, the post stays in the notch
  const back = board('boden', 600, 18, 300, [0, 300, 0], { cutouts: [{ id: 'k', x: 0, z: 0, width: 40, depth: 40 }] })
  assert.equal(of(project([post(0), back], [['pfosten'], ['boden']]), 'boden').ways.front.state, 'free')
})

test('a part turned at an angle in the way is not known, never free; parts in no step block nothing', () => {
  const turned = board('strebe', 40, 600, 40, [300, 100, 330], { rotation: { x: 0, y: 30, z: 0 } })
  const p = project([...carcass(), BACK(), SHELF(), turned], [['sl', 'sr', 'boden', 'deckel', 'rueck', 'strebe'], ['fb']])
  assert.equal(of(p, 'fb').ways.front.state, 'unknown')
  assert.equal(of(p, 'fb').state, 'unknown')
  const none = project([...carcass(), SHELF(), DOOR()], [['sl', 'sr', 'boden', 'deckel'], ['fb']])
  assert.equal(of(none, 'fb').ways.front.state, 'free', 'the door is in no step: not installed')
  assert.equal(of(none, 'tuer'), undefined)
})

test('a part turned at an angle is asked by its real body, cut ends and all: the way it clears is free, any other is not known (decision 0463)', () => {
  // two rails that meet in a corner, and a brace at 45° across it between them, its ends cut to their faces
  const rails = [board('leiste1', 1000, 60, 40, [0, 0, 0]), board('leiste2', 40, 60, 900, [0, 0, 40])]
  const cut = (end) => ({ end, across: 'thickness', cuts: [{ angle: 45, long: 'max' }] })
  const w = 340, d = 35, half = ((w - d) / 2) * Math.SQRT1_2
  const brace = board('kopfband', w, 60, d, [40 + half - w / 2, 0, 40 + half - d / 2], { rotation: { x: 0, y: 45, z: 0 }, grainDirection: 'width', endCuts: [cut('min'), cut('max')] })
  const p = project([...rails, brace], [['leiste1', 'leiste2'], ['kopfband']])
  const way = of(p, 'kopfband').ways
  // lowered in from above, along both rails' faces, and from the front or the right past the other rail's end: not through a rail
  assert.equal(way.top.state, 'free')
  assert.equal(way.back.state, 'unknown', 'through the rail behind it: never free, and never called blocked')
  assert.equal(way.left.state, 'unknown')
  assert.equal(of(p, 'kopfband').state, 'free')
  // a lid over the corner: from above it is not free any more
  const lid = project([...rails, board('platte', 1000, 20, 940, [0, 60, 0]), brace], [['leiste1', 'leiste2', 'platte'], ['kopfband']])
  assert.equal(of(lid, 'kopfband').ways.top.state, 'unknown')
})
