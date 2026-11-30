// Guards what a step's picture shows besides its parts (decision 0217): a mark where a fastener of the step is out of
// reach of the tool, from one computation for the 3D and the line pictures (utils/stepPictureMarks), in the palette's
// colour; the edges of the step's own parts dashed where they are hidden; and the picture of the step panel — since
// decision 0290 what stands after the step on the dark chrome, the rest of the piece as an outline
// (utils/assemblyLinePictures stepMapSvg). The line pictures are checked here as SVG; the 3D pictures read the same marks.
// Invented data: two shelf units "Regal" side by side.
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
const { reachProblems } = await import('../../src/renderer/src/utils/drillingReach.ts')
const { stepPictureMarks, markColor, DASHED_PARTS_MAX } = await import('../../src/renderer/src/utils/stepPictureMarks.ts')
const { assemblyLinePictureSvgs, stepMapSvg } = await import('../../src/renderer/src/utils/assemblyLinePictures.ts')
const { assemblyInstructionHtml } = await import('../../src/renderer/src/utils/assemblyInstructions.ts')
const { STATE_COLORS } = await import('../../src/renderer/src/utils/stateColors.ts')
const { translateFrom } = await import('../../src/renderer/src/services/contactText.ts')
const de = translateFrom((await import('../../src/renderer/src/i18n/de.json', { with: { type: 'json' } })).default)

const board = (id, x, y, z, width, height, depth) => ({
  id, name: id, width, height, depth, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', color: '#ddccaa'
})
const screws = (a, b) => ({ id: `${a}~${b}`, type: 'screw', boardA: a, boardB: b, position: { x: 0, y: 0, z: 0 },
  fasteners: [{ id: 'f', type: 'wood_screw', diameter: 4, length: 40, quantity: 3, headType: 'countersunk', material: 'steel' }] })
// the right unit's bottom is screwed through its side from outside; the left unit's side stands 100 mm beside it
const project = (steps) => ({ id: 'p', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '', updatedAt: '',
  assemblies: [{ id: 'a', name: 'Regal', visible: true, joints: [screws('bottom', 'side')],
    boards: [board('neighbour', -118, 0, 0, 18, 720, 300), board('side', 0, 0, 0, 18, 720, 300), board('bottom', 18, 0, 0, 564, 18, 300)] }],
  assemblySteps: steps.map((ids, i) => ({ id: `s${i}`, title: `Schritt ${i + 1}`, boardIds: ids })) })
const closed = project([['neighbour'], ['side', 'bottom']])   // the neighbour first: it closes the access
const open = project([['side', 'bottom'], ['neighbour']])

test('a fastener out of reach is marked where it goes in, at its step; one mark per place, in the colour of its state', () => {
  const plan = planAssembly(closed)
  const reach = reachProblems(closed)
  assert.equal(reach.length, 1)
  assert.equal(reach[0].at[0], 0, 'the screw goes in through the outer face of the side')
  const marks = stepPictureMarks(closed, plan, 1)
  assert.deepEqual(marks.map((m) => [m.severity, m.count]), [['critical', 1]])
  assert.deepEqual(marks[0].at, reach[0].at)
  assert.equal(markColor(marks[0]), STATE_COLORS.critical.print)
  assert.deepEqual(stepPictureMarks(closed, plan, 0), [], 'the step before drives no fastener')
  // with the units the other way round nothing is in the way: no mark anywhere
  const free = planAssembly(open)
  assert.deepEqual([0, 1].flatMap((i) => stepPictureMarks(open, free, i)), [])
  // all three parts in one step: the order within the step decides — a warning, not critical
  const one = project([['neighbour', 'side', 'bottom']])
  assert.deepEqual(stepPictureMarks(one, planAssembly(one), 0).map((m) => m.severity), ['warning'])
})

test('the line picture of a step carries the mark and the dashed hidden edges of its own parts; the overview neither', () => {
  const svgs = assemblyLinePictureSvgs(closed, planAssembly(closed), 'Linienbild')
  assert.match(svgs.steps[1], new RegExp(`<g data-mark="reach" data-severity="critical"><circle [^>]*fill="${STATE_COLORS.critical.print}"`))
  assert.doesNotMatch(svgs.steps[0], /data-mark=/)
  assert.doesNotMatch(svgs.overview, /data-mark=|data-hidden-edges/)
  // every edge of the step's own parts once more, dashed: 12 per part
  for (const [i, parts] of [[0, 1], [1, 2]]) {
    const dashed = svgs.steps[i].match(/<g data-hidden-edges[^>]*stroke-dasharray="5 4"[^>]*>(.*?)<\/g>/s)
    assert.ok(dashed, `step ${i + 1}`)
    assert.equal((dashed[1].match(/<path /g) ?? []).length, parts)
    assert.equal((dashed[1].match(/M[\d.,-]+ L/g) ?? []).length, 12 * parts)
  }
  // drawn after the parts, so it shows through them
  assert.ok(svgs.steps[1].indexOf('data-hidden-edges') > svgs.steps[1].indexOf('<polygon'))
  // a step of very many parts has no dashed edges: its picture would be lines only
  const many = { ...closed, assemblies: [{ ...closed.assemblies[0], joints: [], boards: Array.from({ length: DASHED_PARTS_MAX + 1 }, (_, i) => board(`p${i}`, i * 40, 0, 0, 18, 720, 300)) }],
    assemblySteps: [{ id: 's', title: 'Alle', boardIds: Array.from({ length: DASHED_PARTS_MAX + 1 }, (_, i) => `p${i}`) }] }
  assert.doesNotMatch(assemblyLinePictureSvgs(many, planAssembly(many), 'x').steps[0], /data-hidden-edges/)
  // the same project gives the same bytes
  assert.equal(assemblyLinePictureSvgs(closed, planAssembly(closed), 'Linienbild').steps[1], svgs.steps[1])
})

test('the printed instruction says what the mark in the picture is, where there is a picture', () => {
  const plan = planAssembly(closed)
  const svgs = assemblyLinePictureSvgs(closed, plan, 'Linienbild')
  const url = (svg) => `data:image/svg+xml;base64,${Buffer.from(svg, 'utf8').toString('base64')}`
  const withPictures = assemblyInstructionHtml(closed, plan, { overview: url(svgs.overview), steps: svgs.steps.map(url), lines: 'Linienbild' }, de, 'de', reachProblems(closed))
  // said once, with what the checks cover on the cover (decision 0322), not under the fasteners of every step
  assert.equal(withPictures.match(/Im Bild eines Schritts zeigt ein Pfeil[^<]*„!“/g)?.length, 1)
  const without = assemblyInstructionHtml(closed, plan, { steps: [] }, de, 'de', reachProblems(closed))
  assert.doesNotMatch(without, /Im Bild eines Schritts/)
  assert.match(without, /ist im Weg/, 'the words stay without a picture')
})

test('the picture of a step in the step panel: what stands after it, the rest as an outline, on the chrome, one frame for every step', () => {
  const plan = planAssembly(open)
  const first = stepMapSvg(open, plan, 0, '')
  const second = stepMapSvg(open, plan, 1, '')
  // every part is drawn in both, three boxes, three faces each: what stands filled, what a later step installs as an outline
  for (const svg of [first, second]) assert.equal((svg.match(/<polygon /g) ?? []).length, 9)
  const faces = (svg, state) => (svg.match(new RegExp(`<polygon [^>]*data-state="${state}"`, 'g')) ?? []).length
  // after step 1 the right unit stands (its two parts this step's), the left one is still to come
  assert.deepEqual(['current', 'earlier', 'later'].map((s) => faces(first, s)), [6, 0, 3])
  // after step 2 everything stands: the left unit is this step's, the right one stood before
  assert.deepEqual(['current', 'earlier', 'later'].map((s) => faces(second, s)), [3, 6, 0])
  // what is still to come is an outline only, under what stands
  assert.match(first, /<polygon [^>]*fill="none"[^>]*data-state="later"/)
  assert.ok(first.indexOf('data-state="later"') < first.indexOf('data-state="current"'))
  // never the same picture at every step
  assert.notEqual(first, second)
  // on the dark chrome: no white ground, none of the print's dark outlines, no caption without a label
  for (const svg of [first, second]) {
    assert.doesNotMatch(svg, /<rect |fill="#ffffff"|stroke="#111827"|<text /)
    assert.match(svg, /data-state="current"/)
  }
  assert.match(first, /<polygon [^>]*stroke="#f4f4f5"[^>]*data-state="current"/)
  assert.doesNotMatch(first, /data-arrow|data-mark|data-hidden-edges/)
  // no picture without the step, nor for a step without parts (rather than the picture of the step before)
  assert.equal(stepMapSvg(open, plan, 7, ''), undefined)
  const empty = project([['side', 'bottom'], [], ['neighbour']])
  assert.equal(stepMapSvg(empty, planAssembly(empty), 1, ''), undefined)
  // one frame: the same part lies at the same place in both pictures
  const points = (svg) => [...svg.matchAll(/points="([^"]+)"/g)].map((m) => m[1]).sort()
  assert.deepEqual(points(first), points(second))
  // the print keeps its pictures: white ground, the dark outline of "this step", nothing tagged
  const print = assemblyLinePictureSvgs(open, plan, 'Linienbild')
  for (const svg of print.steps) {
    assert.match(svg, /<rect width="900" height="600" fill="#ffffff"\/>/)
    assert.doesNotMatch(svg, /data-state=/)
  }
  assert.match(print.steps[0], /stroke="#111827"/)
})
