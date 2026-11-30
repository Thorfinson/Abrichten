// Guards the names of the suggested steps (utils/assemblySteps stepTitleWith, stepsOfOrder, SuggestedDraft.which;
// decision 0337): a step of a group that comes in parts says which of the group's parts it installs — the assembly
// where that tells it apart, else its part when it has one, else what the names of its parts share — and a counter in
// brackets stands only where nothing tells two steps apart. Before, such a group counted its steps: "Sockel (2)",
// "Sockel (3)", "Unterkonstruktion: … Feld 1 (9)". The kind and the path stay the leading part of a title, so the step
// list can read steps that follow each other as one run. Invented models, in the app's own words.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { app, translator } from '../../scripts/lib/app.mjs'

globalThis.performance ??= { now: () => Date.now() }
const { suggestSteps, suggestOrder, stepsOfOrder, stepTitleWith } = await app('renderer/src/utils/assemblySteps.ts')
const { validateProject } = await app('renderer/src/utils/validateProject.ts')
const { musterregal } = await import('../e2e/step-order-fixture.ts')
const de = await translator('de'), en = await translator('en')
const titles = (p, t) => { let n = 0; return suggestSteps(p, stepTitleWith(t), () => `s${++n}`).map((s) => s.title) }

test('the steps of the invented frame say which: no counter, no two alike, in both languages', () => {
  // read as a file is read, so every part has its number and with it its label
  const p = validateProject(musterregal({ grade: 'unknown' }))
  assert.deepEqual(titles(p, de), [
    // the plinth comes in four steps: the pads (what their names share), a cover, one pad, the other cover (each its
    // label and name); the first sill waits for the pad it lies on (decision 0339) and says which it is
    'Sockel: Stellfuß',
    'Unterkonstruktion: Musterregal › Musterrahmen, Feld 1 – verschrauben und verdübeln',
    'Unterkonstruktion: Musterregal › Musterrahmen, Feld 2 – verschrauben und verdübeln',
    'Unterkonstruktion: Musterregal › Musterrahmen, Feld 3 – verschrauben und verdübeln',
    'Sockel: Musterrahmen 37 Sockelblende rechts – verschrauben',
    'Rückwände – verschrauben',
    'Korpus: Musterregal › Fach 1 – verschrauben',
    'Korpus: Musterregal › Fach 2 – verschrauben',
    'Korpus: Musterregal › Fach 3 – verschrauben',
    'Sockel: Musterrahmen 3 Stellfuß',
    'Unterkonstruktion: Musterregal › Musterrahmen, Feld 1 › Musterrahmen 6 Schwelle 1 – verschrauben',
    'Unterkonstruktion: Musterregal › Fach 1 – verschrauben',
    'Sockel: Musterrahmen 36 Sockelblende links – verschrauben',
    'Arbeitsplatte',
    'Schubkästen – verschrauben',
    'Fronten – verschrauben'
  ])
  const english = titles(p, en)
  assert.deepEqual([english[0], english[4], english[9], english[1]], ['Plinth: Stellfuß', 'Plinth: Musterrahmen 37 Sockelblende rechts – screw', 'Plinth: Musterrahmen 3 Stellfuß', 'Substructure: Musterregal › Musterrahmen, bay 1 – screw and dowel'])
  for (const list of [titles(p, de), english]) {
    assert.equal(new Set(list).size, list.length, 'no two steps are named alike')
    assert.ok(list.every((x) => !/\(\d+\)$/.test(x)), 'and none is counted')
  }
  // what tells a step apart is data, not words: the drafts carry it, the window only puts it into its sentence
  const order = suggestOrder(p)
  assert.deepEqual(order.map((d) => d.which), ['Stellfuß', undefined, undefined, undefined, 'Musterrahmen 37 Sockelblende rechts', undefined, undefined, undefined, undefined, 'Musterrahmen 3 Stellfuß', 'Musterrahmen 6 Schwelle 1', undefined, 'Musterrahmen 36 Sockelblende links', undefined, undefined, undefined])
})

test('the kind and the path lead a title, what tells the step apart follows, how it is joined comes last', () => {
  const title = stepTitleWith(de)
  // a kind whose title names no assembly: after a colon
  assert.equal(title('plinth'), 'Sockel')
  assert.equal(title('plinth', undefined, undefined, [], 'Musterregal › Musterrahmen'), 'Sockel: Musterregal › Musterrahmen')
  assert.equal(title('drawer', undefined, undefined, ['screw', 'glue', 'nail'], 'S4 Musterboden'), 'Schubkästen: S4 Musterboden – verschrauben und verleimen')
  // a kind whose title names its assembly: after the path, so the path stays the leading part
  assert.equal(title('carcass', 'Musterschrank', undefined, [], 'K3 Musterboden'), 'Korpus: Musterschrank › K3 Musterboden')
  assert.equal(title('substructureBay', 'Musterregal › Musterrahmen', 2, ['screw'], 'Pfosten'), 'Unterkonstruktion: Musterregal › Musterrahmen, Feld 2 › Pfosten – verschrauben')
  assert.equal(title('substructureOf', 'Musterregal', undefined, [], 'R1 Pfosten'), 'Unterkonstruktion: Musterregal › R1 Pfosten')
  assert.equal(title('other', 'Musterregal › Fach 1', undefined, [], 'F2 Musterseite'), 'Musterregal › Fach 1 › F2 Musterseite')
  assert.equal(stepTitleWith(en)('fronts', undefined, undefined, ['screw'], 'Sample shelf › Bay 2'), 'Fronts: Sample shelf › Bay 2 – screw')
  // both languages have the two sentences
  for (const t of [de, en]) for (const key of ['montage.titleWhich', 'montage.titleWhichIn']) assert.notEqual(t(key, { what: 'a', which: 'b' }), key)
})

test('a counter stands only where nothing tells two steps apart', () => {
  const draft = (kind, which, extra = {}) => ({ kind, joining: [], boardIds: ['x'], ...(which ? { which } : {}), ...extra })
  let n = 0
  const named = (order) => stepsOfOrder(order, stepTitleWith(de), () => `s${++n}`).map((s) => s.title)
  // three steps of one group: two say which, the third cannot — it keeps the plain title, and nothing is counted
  assert.deepEqual(named([draft('plinth', 'Stellfuß'), draft('back'), draft('plinth', 'P7 Musterblende'), draft('plinth')]), ['Sockel: Stellfuß', 'Rückwände', 'Sockel: P7 Musterblende', 'Sockel'])
  // two that nothing tells apart, and two that say the same: counted from the second on
  assert.deepEqual(named([draft('plinth'), draft('plinth'), draft('plinth', 'Stellfuß'), draft('plinth', 'Stellfuß'), draft('plinth')]),
    ['Sockel', 'Sockel (2)', 'Sockel: Stellfuß', 'Sockel: Stellfuß (2)', 'Sockel (3)'])
  // how a step joins its parts tells two steps apart too
  assert.deepEqual(named([draft('worktop', undefined, { joining: ['screw'] }), draft('worktop', undefined, { joining: ['bed'] })]), ['Arbeitsplatte – verschrauben', 'Arbeitsplatte – ins Bett setzen'])
  // a title function that does not say which still gets no two steps of the same name
  n = 0
  assert.deepEqual(stepsOfOrder([draft('plinth', 'Stellfuß'), draft('plinth', 'P7 Musterblende')], (kind) => kind, () => `s${++n}`).map((s) => s.title), ['plinth', 'plinth (2)'])
})

test('a group that comes in parts, each part of it in another assembly, is named by the assembly', () => {
  // "Musterregal": on the left a plinth strip on the floor, on the right a post with a plinth cover screwed to it
  const board = (id, name, [width, height, depth], [x, y, z], role) => ({ id, name, width, height, depth, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex-birke', color: '#fff', role })
  const screws = [{ id: 'f', type: 'wood_screw', diameter: 4, length: 40, quantity: 2, headType: 'countersunk', material: 'steel' }]
  const p = validateProject({ id: 'p', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z', assemblies: [
    { id: 'regal', name: 'Musterregal', visible: true, boards: [], joints: [] },
    { id: 'links', name: 'Links', parentId: 'regal', visible: true, boards: [board('leiste', 'Sockelleiste', [600, 80, 18], [0, 0, 0], 'plinth')], joints: [] },
    { id: 'rechts', name: 'Rechts', parentId: 'regal', visible: true, boards: [
      board('pfosten', 'Pfosten', [40, 700, 40], [700, 0, 0], 'substructure'), board('blende', 'Sockelblende', [600, 80, 18], [700, 20, 40], 'plinth')
    ], joints: [{ id: 'j', type: 'screw', boardA: 'blende', boardB: 'pfosten', position: { x: 0, y: 0, z: 0 }, fasteners: screws, fastenFrom: 'a' }] }
  ] })
  assert.deepEqual(titles(p, de), ['Sockel: Musterregal › Links', 'Unterkonstruktion', 'Sockel: Musterregal › Rechts – verschrauben'])
  assert.deepEqual(titles(p, en), ['Plinth: Musterregal › Links', 'Substructure', 'Plinth: Musterregal › Rechts – screw'])
})
