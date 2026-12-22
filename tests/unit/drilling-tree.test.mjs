// The drilling list on the screen has three levels (decision 0332, utils/drillingTree): its parts; under a part its
// holes grouped by what is the same — kind, diameter, depth, where it goes in, what it is for — with the parts they
// join by id; under a group the coordinates. What is not drilled stands with its part, with a state from the one rule
// the list of findings reads too. The print and the CSV keep every hole as a row. Invented data: a shelf "Musterregal"
// whose top lies on both sides and whose bottom stands between them, and a back whose joint has no fastener.
import { test } from 'node:test'
import assert from 'node:assert/strict'

import { app, translator } from '../../scripts/lib/app.mjs'

const { collectDrillings } = await app('renderer/src/utils/drillings.ts')
const { drillingParts, partWordOf, drillingListCsv, drillingListPrintHtml } = await app('renderer/src/utils/drillingDocument.ts')
const { drillingTree, holeGroups, holeGroupText, holeGroupSpec, holeDepthWords, partHoleNotes, worstNote, segmentsText, partDiagramScale, PART_DIAGRAM_MAX_SCALE } = await app('renderer/src/utils/drillingTree.ts')
const { releaseMarkOf } = await app('renderer/src/utils/releaseText.ts')
const { collectFindings } = await app('renderer/src/utils/findings.ts')
const de = await translator('de'), en = await translator('en')

const board = (id, name, [x, y, z], [w, h, d]) => ({ id, name, width: w, height: h, depth: d, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', color: '#d2b48c' })
const screws = (id, a, b, position, fasteners = [{ id: `${id}f`, type: 'wood_screw', diameter: 4, length: 40, quantity: 2, headType: 'countersunk', material: 'steel' }]) => ({ id, type: 'screw', boardA: a, boardB: b, position, fasteners })
const project = {
  id: 'musterregal', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  assemblies: [{ id: 'regal', name: 'Regal', visible: true, boards: [
    board('sl', 'Musterseite links', [0, 0, 0], [18, 700, 300]), board('sr', 'Musterseite rechts', [582, 0, 0], [18, 700, 300]),
    board('bo', 'Musterboden', [18, 0, 0], [564, 18, 300]), board('de', 'Musterdeckel', [0, 700, 0], [600, 18, 300]),
    board('rw', 'Musterrückwand', [0, 0, -5], [600, 718, 5]), board('lo', 'Musterleiste lose', [900, 0, 0], [300, 18, 50])
  ], joints: [
    screws('j1', 'bo', 'sl', { x: 18, y: 9, z: 150 }), screws('j2', 'bo', 'sr', { x: 582, y: 9, z: 150 }),
    screws('j3', 'de', 'sl', { x: 9, y: 700, z: 150 }), screws('j4', 'de', 'sr', { x: 591, y: 700, z: 150 }),
    screws('j5', 'rw', 'sl', { x: 9, y: 350, z: 0 }, [])
  ] }]
}
const plan = collectDrillings(project)
const parts = drillingParts(project)
const word = partWordOf(parts)
const tree = drillingTree(parts, plan, de, 'de')
const of = (id) => tree.find((p) => p.part.id === id)

test('the first level: every part with a hole, and a part without one that has a note — no part with neither', () => {
  assert.deepEqual(tree.map((p) => [p.part.name, p.holes.length, p.groups.length, p.notes.length]), [
    ['Musterseite links', 4, 2, 0], ['Musterseite rechts', 4, 2, 0], ['Musterboden', 4, 2, 0], ['Musterdeckel', 4, 1, 0], ['Musterrückwand', 0, 0, 1]
  ])
  assert.equal(tree.reduce((n, p) => n + p.holes.length, 0), [...plan.byBoard.values()].reduce((n, h) => n + h.length, 0), 'every hole of the plan is in the tree')
})

test('the second level: holes that differ only in their place are one group, and the parts they join are listed with it', () => {
  // the top lies on both sides: four holes through its face, two into each side — one line, two parts
  const top = of('de').groups
  assert.equal(top.length, 1)
  assert.equal(holeGroupText(top[0], word), '4 × Durchgangsloch Ø 4, Senkung Ø 8, durch (18), Fläche oben — Holzschraube · Schraubenverbindung mit Musterseite links, Musterseite rechts')
  assert.deepEqual(top[0].partners, ['sl', 'sr'])
  assert.deepEqual(top[0].from, ['Holzschraube · Schraubenverbindung mit ', { parts: ['sl', 'sr'] }], 'the parts by id, never by name')
  assert.equal(top[0].source, 'joint')
  // the bottom stands between the sides: its holes go into two different edges, so they are two groups
  assert.deepEqual(of('bo').groups.map((g) => holeGroupText(g, word)), [
    '2 × Vorbohrung Ø 2.5, 22 tief, Kante E3 links, mittig (9 von oben) — Holzschraube · Schraubenverbindung mit Musterseite links',
    '2 × Vorbohrung Ø 2.5, 22 tief, Kante E4 rechts, mittig (9 von oben) — Holzschraube · Schraubenverbindung mit Musterseite rechts'
  ])
  // a side: clearance holes through its face for the bottom, pilot holes into its top edge for the top
  assert.deepEqual(of('sl').groups.map((g) => [g.holes.length, holeGroupSpec(g), g.partners]), [
    [2, 'Durchgangsloch Ø 4, Senkung Ø 8, durch (18), Fläche links', ['bo']],
    [2, 'Vorbohrung Ø 2.5, 22 tief, Kante E4 oben, mittig (9 von links)', ['de']]
  ])
  // no two groups of a part share a key, and every hole is in exactly one
  for (const p of tree) {
    assert.equal(new Set(p.groups.map((g) => g.key)).size, p.groups.length)
    assert.deepEqual(p.groups.flatMap((g) => g.holes.map((d) => d.n)).sort((a, b) => a - b), p.holes.map((d) => d.n))
  }
})

test('the third level: a group holds its holes with their numbers and coordinates, in the order of the part', () => {
  assert.deepEqual(of('de').groups[0].holes.map((d) => [d.n, d.x, d.y, d.source.partnerId]), [[1, 9, 250, 'sl'], [2, 9, 50, 'sl'], [3, 591, 250, 'sr'], [4, 591, 50, 'sr']])
})

test('a depth is said in words: through, so deep, or not known — never a silent number', () => {
  const hole = { boardId: 'x', n: 1, x: 0, y: 0, diameter: 35, kind: 'cup', into: { face: 'min' }, shown: true, source: { kind: 'hardware', hardwareId: 'h', name: 'Musterband', nameEn: 'Sample hinge' } }
  assert.equal(holeDepthWords({ ...hole, depth: 18, through: true }, de), 'durch (18)')
  assert.equal(holeDepthWords({ ...hole, depth: 12.5, through: false }, de), '12.5 tief')
  assert.equal(holeDepthWords({ ...hole, depth: null, through: false }, de), 'Tiefe nicht bekannt')
  assert.equal(holeDepthWords({ ...hole, depth: null, through: false }, en), 'depth not known')
  // a fitting's holes are a group by the fitting, a row's by its side
  const side = project.assemblies[0].boards[0]
  const groups = holeGroups(side, [
    { ...hole, depth: null, through: false }, { ...hole, n: 2, y: 600, depth: null, through: false },
    { ...hole, n: 3, diameter: 5, depth: 13, through: false, kind: 'row', source: { kind: 'row', side: 'left' } },
    { ...hole, n: 4, x: 32, diameter: 5, depth: 13, through: false, kind: 'row', source: { kind: 'row', side: 'right' } }
  ], en, 'en')
  assert.deepEqual(groups.map((g) => holeGroupText(g, word)), [
    '2 × cup Ø 35, depth not known, left face — Sample hinge',
    '1 × row hole Ø 5, 13 deep, left face — 32 mm row left',
    '1 × row hole Ø 5, 13 deep, left face — 32 mm row right'
  ])
})

test('what is not drilled stands with its part, with the state the list of findings gives it', () => {
  const back = of('rw')
  assert.equal(segmentsText(back.notes[0].body, word), 'Schraubenverbindung mit Musterseite links · kein Verbindungsmittel eingetragen – keine Bohrungen')
  assert.deepEqual(back.notes[0].body[1], { parts: ['sl'] }, 'the other part by id')
  assert.equal(back.notes[0].state, 'warning')
  assert.deepEqual(worstNote(back.notes), { state: 'warning', count: 1 })
  assert.deepEqual(worstNote(of('de').notes), { count: 0 })
  // the same severity as the finding of that note
  const finding = collectFindings(project, { t: de, lang: 'de', unit: 'mm', part: word }, { drillings: plan }).findings.find((f) => f.kind === 'drilling')
  assert.equal(finding?.severity, 'warning')
  // a note for the record carries no state and is not counted; the worst comes first
  const notes = partHoleNotes({ notes: [
    { boardId: 'sl', source: 'joint', reason: 'noDrilling', jointType: 'nail', fastenerType: 'nail', partnerId: 'rw', count: 6 },
    { boardId: 'sl', source: 'joint', reason: 'tooShort', jointType: 'screw', fastenerType: 'wood_screw', partnerId: 'bo', mm: 4 },
    { boardId: 'sr', source: 'joint', reason: 'tooShort', jointType: 'screw', fastenerType: 'wood_screw', partnerId: 'bo', mm: 4 }
  ] }, 'sl', de, 'de')
  assert.deepEqual(notes.map((n) => [n.note.reason, n.state]), [['tooShort', 'critical'], ['noDrilling', undefined]])
  assert.deepEqual(worstNote(notes), { state: 'critical', count: 1 })
  // notes that say the same about the joints with several parts are one line that names those parts, and count as many
  const same = partHoleNotes({ notes: [
    { boardId: 'de', source: 'joint', reason: 'endDistance', jointType: 'screw', fastenerType: 'wood_screw', partnerId: 'sl', mm: 50 },
    { boardId: 'de', source: 'joint', reason: 'endDistance', jointType: 'screw', fastenerType: 'wood_screw', partnerId: 'sr', mm: 50 },
    { boardId: 'de', source: 'joint', reason: 'endDistance', jointType: 'screw', fastenerType: 'wood_screw', partnerId: 'bo', mm: 30 }
  ] }, 'de', de, 'de')
  assert.deepEqual(same.map((n) => [n.count, n.body.find((s) => typeof s !== 'string')]), [[2, { parts: ['sl', 'sr'] }], [1, { parts: ['bo'] }]])
  assert.match(segmentsText(same[0].body, word), /^Schraubenverbindung mit Musterseite links, Musterseite rechts · Holzschraube: /)
  assert.deepEqual(worstNote(same), { state: 'warning', count: 3 })
})

test('a part\'s diagram beside its holes is as large as its place allows, and a small part is not blown up', () => {
  const [side, , bottom, , , rail] = project.assemblies[0].boards
  assert.ok(partDiagramScale(side) > 0.3 && partDiagramScale(side) <= PART_DIAGRAM_MAX_SCALE)
  assert.ok(partDiagramScale(bottom) * 564 <= 300.001, 'a wide part fits the width')
  assert.equal(partDiagramScale({ ...rail, width: 100, depth: 40 }), PART_DIAGRAM_MAX_SCALE)
})

test('the print and the CSV keep every hole as a row with its coordinates', () => {
  const ctx = { t: de, lang: 'de', release: releaseMarkOf(project, de, 'de'), csvDelimiter: ';' }
  const csv = drillingListCsv(project, plan, ctx).split('\n')
  assert.equal(csv[0], '"Nr.";"Baugruppe";"Name";"Loch";"Bohrung";"X (mm)";"Y (mm)";"Ø (mm)";"Bohrtiefe (mm)";"Wo";"Herkunft"')
  const rows = csv.filter((l) => /"Musterdeckel";\d+;/.test(l))
  assert.equal(rows.length, 4)
  assert.match(rows[2], /"Musterdeckel";3;"Durchgangsloch, Senkung Ø 8";591;250;4;"durch \(18\)";"Fläche oben";"Holzschraube · Schraubenverbindung mit Musterseite rechts"/)
  assert.equal(csv.filter((l) => /^"";"Regal";"Muster/.test(l)).length, 16, 'sixteen holes, sixteen rows')
  const html = drillingListPrintHtml(project, plan, ctx)
  assert.equal((html.match(/<h2 data-drilling-part/g) ?? []).length, 4)
  assert.equal((html.match(/<tr><td class="n">\d+<\/td>/g) ?? []).length, 16)
  assert.match(html, /<td class="n">591<\/td><td class="n">250<\/td><td class="n">4<\/td><td>durch \(18\)<\/td>/)
})
