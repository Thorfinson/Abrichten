// Guards what a step says about before and after, and how its parts come in (decision 0212): the earlier steps it
// builds on, the parts that are only placed and not joined until a later step, the temporary support that can go after
// the step (utils/buildStates stepChecks); the way each part comes in, in words (utils/assemblyInstructions
// insertionWayLines) and as an arrow in the step's picture (utils/insertionArrows), the same in the 3D and the line
// pictures; and the words in the printed instruction. Invented data: a shelf unit "Regal".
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
const { planAssembly } = await import('../../src/renderer/src/utils/assemblySteps.ts')
const { buildStates, stepChecks, proppedIds } = await import('../../src/renderer/src/utils/buildStates.ts')
const { insertionPaths, wayIn } = await import('../../src/renderer/src/utils/insertionPaths.ts')
const { insertionArrows, ARROWS_EACH } = await import('../../src/renderer/src/utils/insertionArrows.ts')
const { checkLines, insertionWayLines, instructionChecks, lineText, lineWarns, stepChecksHtml } = await import('../../src/renderer/src/utils/assemblyInstructions.ts')
const { assemblyLinePictureSvgs } = await import('../../src/renderer/src/utils/assemblyLinePictures.ts')
const { translateFrom } = await import('../../src/renderer/src/services/contactText.ts')
const deWords = (await import('../../src/renderer/src/i18n/de.json', { with: { type: 'json' } })).default
const enWords = (await import('../../src/renderer/src/i18n/en.json', { with: { type: 'json' } })).default

const board = (id, w, h, d, [x, y, z], extra = {}) => ({
  id, name: id, width: w, height: h, depth: d, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 },
  materialId: 'multiplex-birke', color: '#ccbb99', ...extra
})
const SCREWS = [{ id: 's', type: 'wood_screw', diameter: 4, length: 50, quantity: 2, headType: 'countersunk', material: 'steel' }]
const joint = (a, b) => ({ id: `${a}~${b}`, type: 'screw', boardA: a, boardB: b, position: { x: 0, y: 0, z: 0 }, fasteners: SCREWS })
// two sides on the floor, a bottom and a top screwed between them
const BOARDS = [
  board('links', 18, 720, 300, [0, 0, 0]), board('rechts', 18, 720, 300, [582, 0, 0]),
  board('boden', 564, 18, 300, [18, 0, 0]), board('deckel', 564, 18, 300, [18, 702, 0])
]
const JOINTS = [joint('boden', 'links'), joint('boden', 'rechts'), joint('deckel', 'links'), joint('deckel', 'rechts')]
const project = (steps, boards = BOARDS, joints = JOINTS) => ({
  id: 'p', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '', updatedAt: '',
  assemblies: [{ id: 'a', name: 'Regal', visible: true, boards, joints }],
  assemblySteps: steps.map((ids, i) => ({ id: `s${i}`, title: `Schritt ${i + 1}`, boardIds: ids }))
})
const t = translateFrom(deWords)
const name = (id) => id
const item = (list, kind) => list.items.find((i) => i.kind === kind)

test('a step says which earlier steps it builds on, and which parts are only placed until a later step joins them', () => {
  const p = project([['links', 'rechts'], ['boden'], ['deckel']])
  const plan = planAssembly(p)
  // the sides stand on the floor, joined to nothing yet: their first joint is made when the bottom goes in
  const first = stepChecks(p, plan, 0)
  assert.deepEqual(item(first, 'placed'), { kind: 'placed', ids: ['links', 'rechts'], at: 1 })
  assert.equal(item(first, 'earlier'), undefined, 'the first step builds on nothing')
  const second = stepChecks(p, plan, 1)
  assert.deepEqual(item(second, 'earlier'), { kind: 'earlier', steps: [0] })
  assert.equal(item(second, 'placed'), undefined, 'the bottom is joined in its own step')
  const lines = checkLines(first, t, 'de').map((l) => [lineWarns(l), lineText(l, name)])
  assert.ok(lines.some(([warn, text]) => warn && /Hier nur gestellt, noch nicht verbunden: links, rechts .* Schritt 2/.test(text)), JSON.stringify(lines))
  assert.ok(checkLines(second, t, 'de').some((l) => !lineWarns(l) && /Vorher fertig und geprüft: Schritt 1/.test(lineText(l, name))))
  // a part without any joint is not "only placed": nothing says it should be joined
  const loose = project([['links', 'rechts'], ['boden']], BOARDS.slice(0, 3), [])
  assert.equal(item(stepChecks(loose, planAssembly(loose), 0), 'placed'), undefined)
})

test('a temporary support can go after the step that carries its part', () => {
  // the top first: it hangs in the air until the sides are in
  const p = project([['deckel'], ['links', 'rechts'], ['boden']])
  const plan = planAssembly(p)
  const states = buildStates(p)
  assert.deepEqual(proppedIds(states[0]), ['deckel'])
  assert.deepEqual(proppedIds(states[1]), [])
  assert.equal(item(stepChecks(p, plan, 0, states[0]), 'propFree'), undefined)
  assert.deepEqual(item(stepChecks(p, plan, 1, states[1], states[0]), 'propFree'), { kind: 'propFree', ids: ['deckel'] })
  assert.equal(item(stepChecks(p, plan, 2, states[2], states[1]), 'propFree'), undefined)
  // without the state before, nothing is claimed
  assert.equal(item(stepChecks(p, plan, 1, states[1]), 'propFree'), undefined)
  // the printed instruction has it on the step's page (the one computation for every printed page)
  const checks = instructionChecks(p, plan)
  assert.match(stepChecksHtml(p, plan, 1, checks, t, 'de', name), /Die Hilfsstütze kann nach diesem Schritt weg: deckel/)
  assert.doesNotMatch(stepChecksHtml(p, plan, 2, checks, t, 'de', name), /Hilfsstütze kann/)
})

test('the way a part comes in: from above where that is free, else another free way; in words, the parts of a way in one line', () => {
  const p = project([['links', 'rechts'], ['boden'], ['deckel']])
  const ways = Object.fromEntries(insertionPaths(p).map((x) => [x.id, wayIn(x)]))
  assert.deepEqual(ways, { links: 'top', rechts: 'top', boden: 'top', deckel: 'top' })
  assert.deepEqual(insertionWayLines(insertionPaths(p), 0, t).map((l) => [l.lead, l.body, lineText(l, name)]), [['Von oben', [{ parts: ['links', 'rechts'] }], 'Von oben: links, rechts']])
  // with the top in before it, the bottom cannot come from above any more: from the front
  const under = project([['links', 'rechts'], ['deckel'], ['boden']])
  assert.equal(wayIn(insertionPaths(under).find((x) => x.id === 'boden')), 'front')
  assert.deepEqual(insertionWayLines(insertionPaths(under), 2, translateFrom(enWords)).map((l) => lineText(l, name)), ['From the front: boden'])
  // the printed page of the step says it under "Einsetzen"
  const plan = planAssembly(under)
  assert.match(stepChecksHtml(under, plan, 2, instructionChecks(under, plan), t, 'de', name), /Einsetzen<\/h4>.*Von vorn: boden/s)
})

test('the arrow of a part starts outside and ends on its face on that side; many parts with one way share one arrow', () => {
  const p = project([['links', 'rechts'], ['deckel'], ['boden']])
  const plan = planAssembly(p)
  const [arrow] = insertionArrows(p, plan, 2)
  assert.deepEqual([arrow.way, arrow.ids], ['front', ['boden']])
  assert.deepEqual(arrow.to, [300, 9, 300], 'the middle of the bottom\'s front face')
  assert.ok(arrow.from[2] > arrow.to[2] && arrow.from[0] === arrow.to[0] && arrow.from[1] === arrow.to[1], 'it comes from the front')
  assert.equal(insertionArrows(p, plan, 0).length, 2, 'two sides, an arrow each')
  // five shelves in one step: the topmost comes from above; the four under it would pass a shelf of their own step
  // that way, so they come from the front, and being more than a few they share one arrow
  const shelves = [0, 1, 2, 3, 4].map((k) => board(`f${k}`, 564, 18, 280, [18, 100 + 100 * k, 0]))
  const many = project([['links', 'rechts'], shelves.map((s) => s.id)], [...BOARDS.slice(0, 2), ...shelves], [])
  assert.ok(4 > ARROWS_EACH)
  const shared = insertionArrows(many, planAssembly(many), 1)
  assert.deepEqual(shared.map((a) => [a.way, a.ids]), [['front', ['f0', 'f1', 'f2', 'f3']], ['top', ['f4']]])
  assert.equal(shared[0].to[1], (100 + 418) / 2, 'in the middle of the four shelves')
  // asked for one part (the picture of a hand move): its own arrow
  assert.deepEqual(insertionArrows(many, planAssembly(many), 1, ['f2']).map((a) => a.ids), [['f2']])
  // a part that cannot be put in gets no arrow: a shelf boxed in on every side
  const box = [board('u', 600, 18, 300, [0, 0, 0]), board('o', 600, 18, 300, [0, 318, 0]), board('l', 18, 300, 300, [0, 18, 0]), board('r', 18, 300, 300, [582, 18, 0]),
    board('v', 600, 336, 18, [0, 0, 300]), board('h', 600, 336, 18, [0, 0, -18]), board('innen', 500, 18, 250, [50, 150, 25])]
  const shut = project([['u', 'o', 'l', 'r', 'v', 'h'], ['innen']], box, [])
  assert.equal(insertionPaths(shut).find((x) => x.id === 'innen').state, 'blocked')
  assert.deepEqual(insertionArrows(shut, planAssembly(shut), 1), [])
})

test('the line pictures draw the arrows of each step, none on the overview, and the same bytes twice', () => {
  const p = project([['links', 'rechts'], ['deckel'], ['boden']])
  const plan = planAssembly(p)
  const a = assemblyLinePictureSvgs(p, plan, 'Strichbild')
  const count = (svg) => (svg.match(/data-arrow=/g) ?? []).length
  assert.equal(count(a.overview), 0)
  assert.deepEqual(a.steps.map(count), [2, 1, 1])
  assert.match(a.steps[2], /data-arrow="front"/)
  assert.deepEqual(assemblyLinePictureSvgs(p, plan, 'Strichbild'), a)
  // a step with a view of its own keeps its arrows
  const own = { ...p, assemblySteps: p.assemblySteps.map((s, i) => (i === 2 ? { ...s, view: { from: { x: -1, y: 0.8, z: 1.35 }, frame: 'step' } } : s)) }
  assert.equal(count(assemblyLinePictureSvgs(own, planAssembly(own), 'Strichbild').steps[2]), 1)
})
