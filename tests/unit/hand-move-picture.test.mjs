// Guards the picture of a hand move (utils/assemblyLinePictures handMoveSvg, decision 0325): drawn from the model's
// geometry without WebGL, so the step panel shows it the moment a hand move is opened — the parts of the hand move in
// colour, what stands grey, what does not stand yet as an outline, the arrow of the way in, framed on the hand move —
// and cheap enough for the window's thread on a model of the size the app is made for.
// Invented data: a shelf "Musterregal"; the row of cabinets "Musterzeile" of tests/e2e/large-fixture.ts for the cost.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { app } from '../../scripts/lib/app.mjs'

globalThis.performance ??= { now: () => Date.now() }
const { handMoveSvg, stepMapSvg } = await app('renderer/src/utils/assemblyLinePictures.ts')
const { planAssembly } = await app('renderer/src/utils/assemblySteps.ts')
const { validateProject } = await app('renderer/src/utils/validateProject.ts')
const { largeKitchen } = await import('../e2e/large-fixture.ts')

const board = (id, w, h, d, [x, y, z]) => ({ id, name: id, width: w, height: h, depth: d, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex-birke', color: '#ccbb99' })
const project = () => ({
  id: 'p', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '', updatedAt: '',
  assemblies: [{ id: 'a', name: 'Musterregal', visible: true, joints: [], boards: [
    board('links', 18, 1800, 300, [0, 0, 0]), board('rechts', 18, 1800, 300, [1182, 0, 0]), board('boden', 1164, 18, 300, [18, 0, 0]),
    board('klotz', 40, 40, 40, [600, 18, 100]), board('deckel', 1164, 18, 300, [18, 1782, 0])
  ] }],
  assemblySteps: [{ id: 's1', title: 'Korpus', boardIds: ['links', 'rechts', 'boden'] }, { id: 's2', title: 'Klotz', boardIds: ['klotz'] }, { id: 's3', title: 'Deckel', boardIds: ['deckel'] }]
})
const states = (svg) => [...svg.matchAll(/data-state="(\w+)"/g)].map((m) => m[1])
const count = (list, x) => list.filter((y) => y === x).length
/** The width of the polygons of a state, in picture units */
const widthOf = (svg, state) => {
  const xs = [...svg.matchAll(new RegExp(`<polygon points="([^"]+)"[^>]*data-state="${state}"`, 'g'))].flatMap((m) => m[1].split(' ').map((p) => Number(p.split(',')[0])))
  return Math.max(...xs) - Math.min(...xs)
}

test('the picture of a hand move: its part in colour, what stands grey, the rest an outline, the way in as an arrow', () => {
  const p = project()
  const plan = planAssembly(p)
  const svg = handMoveSvg(p, plan, 1, ['klotz'])
  assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/)
  const s = states(svg)
  assert.ok(count(s, 'current') >= 1 && count(s, 'current') <= 3, 'the faces of the one part of the hand move')
  assert.ok(count(s, 'earlier') >= 3, 'the carcass that stands, grey')
  assert.ok(count(s, 'later') >= 1, 'the top of a later step, as an outline')
  // on the chrome: no ground of its own, no caption; the way in as an arrow (the block is lowered in from above)
  assert.doesNotMatch(svg, /<rect /)
  assert.doesNotMatch(svg, /<text /)
  assert.match(svg, /<g data-arrow="top">/)
  // a part of the same step that is not of the hand move is grey like the rest that stands
  const first = states(handMoveSvg(p, plan, 0, ['boden']))
  assert.ok(count(first, 'earlier') >= 2, 'the two sides of the same step')
  // a line of fasteners is about two parts: both in colour
  assert.ok(count(states(handMoveSvg(p, plan, 0, ['boden', 'links'])), 'current') > count(first, 'current'))
  // nothing to draw: no step, or no part of the hand move in the model
  assert.equal(handMoveSvg(p, plan, 9, ['klotz']), undefined)
  assert.equal(handMoveSvg(p, plan, 1, ['weg']), undefined)
  // the same project gives the same picture
  assert.equal(handMoveSvg(p, plan, 1, ['klotz']), svg)
  // it is shown as an image, so it has to be XML: every attribute has a value (the dashed hidden edges had one without,
  // and a picture with them did not load)
  assert.match(svg, /<g data-hidden-edges="" /)
})

test('it is framed on the hand move: a small part is not a dot in a picture of the whole piece', () => {
  const p = project()
  const plan = planAssembly(p)
  const near = widthOf(handMoveSvg(p, plan, 1, ['klotz']), 'current')
  const whole = widthOf(stepMapSvg(p, plan, 1, ''), 'current')
  assert.ok(near > whole * 3, `the block is ${Math.round(near)} wide in its hand move, ${Math.round(whole)} in the step's picture`)
  // its surroundings are in the picture: it takes about a third of the width, not all of it
  assert.ok(near < 900 / 2, `the block takes ${Math.round(near)} of 900`)
  // a part as large as the piece is framed on the whole piece, never beyond it
  assert.ok(Math.abs(widthOf(handMoveSvg(p, plan, 0, ['links', 'rechts']), 'current') - widthOf(stepMapSvg(p, plan, 0, ''), 'current')) < 400)
})

test('it costs a moment, not a run: far under a long task on a model of the size the app is made for', () => {
  const p = validateProject(largeKitchen())
  const plan = planAssembly(p)
  assert.ok(plan.steps.length > 30 && p.assemblies[0].boards.length > 150)
  const index = Math.floor(plan.steps.length / 2)
  const id = plan.steps[index].boards[0].board.id
  let best = Infinity
  for (let i = 0; i < 3; i++) {
    const t0 = performance.now()
    const svg = handMoveSvg(p, plan, index, [id])
    best = Math.min(best, performance.now() - t0)
    assert.ok(svg.length > 1000)
  }
  // the window's limit for one task is 400 ms (tests/e2e/200-no-long-tasks.spec.ts); the picture takes a small part of it
  assert.ok(best < 200, `the picture of a hand move took ${Math.round(best)} ms`)
})

test('every line picture is XML that loads as an image: no attribute without a value', async () => {
  const { assemblyLinePictureSvgs } = await app('renderer/src/utils/assemblyLinePictures.ts')
  const p = project()
  const plan = planAssembly(p)
  const svgs = assemblyLinePictureSvgs(p, plan, 'Linienbild')
  const all = [svgs.overview, ...svgs.steps, stepMapSvg(p, plan, 1, ''), handMoveSvg(p, plan, 1, ['klotz'])]
  // the step with one part has its hidden edges dashed: the group that carried the attribute without a value
  assert.ok(svgs.steps[1].includes('stroke-dasharray="5 4"'))
  for (const svg of all) {
    assert.ok(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"'))
    for (const tag of svg.match(/<[a-z][^>]*>/g)) {
      // with every name="value" taken out, only the element's name is left
      assert.match(tag.replace(/\s[\w:-]+="[^"]*"/g, ''), /^<[a-z]+\s*\/?>$/, `an attribute without a value in ${tag.slice(0, 90)}`)
    }
  }
})
