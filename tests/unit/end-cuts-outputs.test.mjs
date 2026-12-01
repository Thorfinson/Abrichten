// What the workshop reads of a part's end cuts (Board.endCuts, decision 0379), and that a project without them reads
// as it did. Known answers, on an invented frame "Mustergestell" (two posts, two rails, a strut) and a batten:
//  - the words, from the one place that words machining (utils/machining describeMachining): which end, the angle from
//    square, across the width or the thickness, where the long point is, how far the short side lies back (in whole
//    millimetres, decision 0396), where the ridge of two cuts sits, and that the length is the long point — German and
//    English;
//  - the cut list names them in its machining column, marks the length as the long point, and the bar plan names the
//    piece so; an end cut that does not fit is said, marked, and a finding;
//  - the shop drawing draws the cut outline, the DXF cuts it into OUTLINE (across the thickness: a line on MITER);
//  - the plan set's views and the line pictures of the assembly instruction draw the body;
//  - with nothing stated: every document and number is what it is for the same project with empty lists, and the
//    readers that now ask the body give for a box what they gave from its corners.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { app, translator } from '../../scripts/lib/app.mjs'

const { describeMachining, jointMachining, machiningRefs } = await app('renderer/src/utils/machining.ts')
const { validateProject } = await app('renderer/src/utils/validateProject.ts')
const { cutList, cutListCsv, cutListPrintHtml, DEFAULT_CUT_LIST_VIEW } = await app('renderer/src/utils/cutListDocument.ts')
const { DEFAULT_BAR_SETTINGS } = await app('renderer/src/utils/barCutting.ts')
const { barPlan, barPlanCsv } = await app('renderer/src/utils/barPlanDocument.ts')
const { barPlanPrintHtml } = await app('renderer/src/utils/documentSet.ts')
const { DEFAULT_ROWS } = await app('renderer/src/utils/drillings.ts')
const { releaseMarkOf } = await app('renderer/src/utils/releaseText.ts')
const { shopDrawingsHtml } = await app('renderer/src/utils/binderDrawings.ts')
const { workshopOutput } = await app('renderer/src/utils/machiningOutput.ts')
const { dxfDocument } = await app('renderer/src/utils/dxfDocument.ts')
const { drawnParts, planSetHtml, planSetSpecs } = await app('renderer/src/utils/planSet.ts')
const { assemblyLinePictureSvgs } = await app('renderer/src/utils/assemblyLinePictures.ts')
const { planAssembly } = await app('renderer/src/utils/assemblySteps.ts')
const { collectFindings } = await app('renderer/src/utils/findings.ts')
const { projectCollisions } = await app('renderer/src/utils/collision.ts')
const { boardCorners3D } = await app('renderer/src/utils/projection.ts')
const { partBody, bodyBounds } = await app('renderer/src/utils/partBody.ts')
const de = await translator('de'), en = await translator('en')

const board = (id, name, w, h, d, pos = [0, 0, 0], extra = {}) => ({ id, name, width: w, height: h, depth: d, position: { x: pos[0], y: pos[1], z: pos[2] }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'fichte', color: '#d2b48c', role: 'substructure', ...extra })
const rad = (d) => (d * Math.PI) / 180
const ANGLE = 55, W = 60, T = 40, RIDGE = 30
/** The strut of the frame: turned 55° about z, its head in the corner of the right post and the top rail (a plumb and a
 *  level cut that meet there), its foot standing level on the bottom rail */
function strut(cuts) {
  const d = [Math.cos(rad(ANGLE)), Math.sin(rad(ANGLE))], n = [-d[1], d[0]]
  const L = Math.round((((740 - 60) + (W - RIDGE) * d[0]) / d[1]) * 10) / 10
  const o = [700 - L * d[0] - RIDGE * n[0], 740 - L * d[1] - RIDGE * n[1]]
  const c = [o[0] + (L / 2) * d[0] + (W / 2) * n[0], o[1] + (L / 2) * d[1] + (W / 2) * n[1]]
  return board('strebe', 'Strebe', L, W, T, [c[0] - L / 2, c[1] - W / 2, 0], { rotation: { x: 0, y: 0, z: ANGLE }, ...(cuts === undefined ? {} : { endCuts: cuts }) })
}
const STRUT_CUTS = [
  { end: 'max', across: 'width', cuts: [{ angle: 55, long: 'max' }, { angle: 35, long: 'min' }], ridge: RIDGE },
  { end: 'min', across: 'width', cuts: [{ angle: 35, long: 'max' }] }
]
const project = (boards) => validateProject({
  id: 'gestell', name: 'Mustergestell', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  assemblies: [{ id: 'a', name: 'Gestell', visible: true, boards, joints: [] }]
})
const frame = (cuts) => project([
  board('pl', 'Pfosten links', 60, 800, T, [0, 0, 0]), board('pr', 'Pfosten rechts', 60, 800, T, [700, 0, 0]),
  board('ro', 'Riegel oben', 640, 60, T, [60, 740, 0]), board('ru', 'Riegel unten', 640, 60, T, [60, 0, 0]), strut(cuts)
])
const part = (p, id) => p.assemblies[0].boards.find((b) => b.id === id)
const lines = (p, id, t) => describeMachining(part(p, id), jointMachining(p), t)

test('the words of an end cut: which end, the angle, across what, the long point, the set-back, the ridge, and the long-point length', () => {
  // a batten lying along x, 60 high and 40 deep: its face is width × height, E3 its left end and E4 its right one
  const batten = (endCuts) => project([board('latte', 'Latte', 1000, 60, 40, [0, 0, 0], { endCuts })])
  const one = batten([{ end: 'max', across: 'width', cuts: [{ angle: 45, long: 'max' }] }])
  assert.deepEqual(lines(one, 'latte', de), [{ n: 1, endCut: true, warn: false,
    text: 'Schrägschnitt 45° an E4 rechts · über die Breite · lange Spitze: E2 oben · kurze Seite 60 zurück · Länge 1000 = Spitzmaß' }])
  assert.equal(lines(one, 'latte', en)[0].text, 'End cut 45° at E4 right · across the width · long point: E2 top · short side 60 back · length 1000 is over the long point')
  // across the thickness the long point lies on a face, named in the room
  const bevel = batten([{ end: 'min', across: 'thickness', cuts: [{ angle: 22.5, long: 'min' }] }])
  assert.equal(lines(bevel, 'latte', de)[0].text, 'Schrägschnitt 22.5° an E3 links · über die Dicke · lange Spitze: Fläche hinten · kurze Seite 17 zurück · Länge 1000 = Spitzmaß')
  // two cuts: the ridge from the "min" side, each angle with the side it falls toward
  const point = batten([{ end: 'max', across: 'width', cuts: [{ angle: 40, long: 'min' }, { angle: 30, long: 'max' }], ridge: 20 }, { end: 'min', across: 'width', cuts: [{ angle: 10, long: 'min' }] }])
  assert.deepEqual(lines(point, 'latte', de).map((l) => l.text), [
    'Schrägschnitt 10° an E3 links · über die Breite · lange Spitze: E1 unten · kurze Seite 11 zurück · Länge 1000 = Spitzmaß',
    'Spitze an E4 rechts: zwei Schrägschnitte über die Breite · First 20 von E1 unten · 30° zu E1 unten hin (12 zurück) · 40° zu E2 oben hin (34 zurück) · Länge 1000 = Spitzmaß'
  ])
  assert.equal(lines(point, 'latte', en)[1].text,
    'Point at E4 right: two end cuts across the width · ridge 20 from E1 bottom · 30° toward E1 bottom (12 back) · 40° toward E2 top (34 back) · length 1000 is over the long point')
  assert.deepEqual(machiningRefs(part(point, 'latte'), jointMachining(point)), ['endCut:min', 'endCut:max'])
  // after the part's own steps: numbered on
  const withStep = project([board('latte', 'Latte', 1000, 60, 40, [0, 0, 0], { machining: [{ id: 'f', kind: 'chamfer', edge: 'e1', face: 'max', size: 2 }], endCuts: one.assemblies[0].boards[0].endCuts })])
  assert.deepEqual(lines(withStep, 'latte', de).map((l) => [l.n, !!l.endCut]), [[1, false], [2, true]])
  // a cut that does not fit: said, marked, not cut
  const unfit = batten([{ end: 'max', across: 'width', cuts: [{ angle: 30, long: 'max' }, { angle: 40, long: 'min' }], ridge: 70 }])
  assert.deepEqual(lines(unfit, 'latte', de), [{ n: 1, endCut: true, warn: true, text: 'Schrägschnitt an E4 rechts: der First liegt nicht im Querschnitt – nicht ausgeführt, das Ende ist gerade' }])
  assert.equal(lines(unfit, 'latte', en)[0].text, 'End cut at E4 right: the ridge does not lie within the section – not cut, the end is square')
  // a part without the field: the list it had
  assert.deepEqual(lines(batten(undefined), 'latte', de), [])
})

test('the set-back is said in whole millimetres, and one that rounds to 0 as "under 1"; the stated values stay as typed (decision 0396)', () => {
  const batten = (endCuts, length = 1000) => project([board('latte', 'Latte', length, 60, 40, [0, 0, 0], { endCuts })])
  const text = (p, t = de) => lines(p, 'latte', t).map((l) => l.text)
  // 60 × tan 37.6° = 46.21: said as "46.2" it read as a size to hold. The angle and the length are stated and stay as
  // typed (37.6°, 851.1)
  assert.deepEqual(text(batten([{ end: 'max', across: 'width', cuts: [{ angle: 37.6, long: 'max' }] }], 851.1)),
    ['Schrägschnitt 37.6° an E4 rechts · über die Breite · lange Spitze: E2 oben · kurze Seite 46 zurück · Länge 851.1 = Spitzmaß'])
  // rounded to the nearest: 40 × tan 21° = 15.35 down, 40 × tan 22.5° = 16.57 up, 40 × tan 0.75° = 0.52 up to 1
  const back = (angle) => text(batten([{ end: 'min', across: 'thickness', cuts: [{ angle, long: 'min' }] }]))[0].match(/kurze Seite (.+?) zurück/)[1]
  assert.deepEqual([21, 22.5, 0.75].map(back), ['15', '17', '1'])
  // a flat cut on a thin section sets the end back by less than half a millimetre: it is a cut all the same, so the
  // line never says 0 (40 × tan 0.5° = 0.35)
  const flat = batten([{ end: 'max', across: 'thickness', cuts: [{ angle: 0.5, long: 'max' }] }])
  assert.deepEqual(text(flat), ['Schrägschnitt 0.5° an E4 rechts · über die Dicke · lange Spitze: Fläche vorn · kurze Seite unter 1 zurück · Länge 1000 = Spitzmaß'])
  assert.deepEqual(text(flat, en), ['End cut 0.5° at E4 right · across the thickness · long point: front face · short side under 1 back · length 1000 is over the long point'])
  // two cuts: each set-back whole, the ridge as typed (12.5); the cut toward the near edge is 12.5 × tan 1° = 0.22
  const point = batten([{ end: 'max', across: 'width', cuts: [{ angle: 1, long: 'max' }, { angle: 33.3, long: 'min' }], ridge: 12.5 }])
  assert.deepEqual(text(point), ['Spitze an E4 rechts: zwei Schrägschnitte über die Breite · First 12.5 von E1 unten · 1° zu E1 unten hin (unter 1 zurück) · 33.3° zu E2 oben hin (31 zurück) · Länge 1000 = Spitzmaß'])
  assert.deepEqual(text(point, en), ['Point at E4 right: two end cuts across the width · ridge 12.5 from E1 bottom · 1° toward E1 bottom (under 1 back) · 33.3° toward E2 top (31 back) · length 1000 is over the long point'])
  // no line of any part states a set-back with a decimal
  for (const p of [flat, point, frame(STRUT_CUTS)]) for (const b of p.assemblies[0].boards) for (const l of lines(p, b.id, de)) assert.doesNotMatch(l.text, /\d[.,]\d+ zurück/, l.text)
})

test('the cut list names the cuts, marks the length as the long point, and the bar plan names the piece so', () => {
  const p = frame(STRUT_CUTS)
  const list = cutList(p, DEFAULT_CUT_LIST_VIEW, de, 'de')
  const row = list.rawRows.find((r) => r.name === 'Strebe')
  // the length stays the long point: the size of the stock piece
  assert.equal(row.length, part(p, 'strebe').width)
  assert.equal(row.lengthNote, 'Spitzmaß')
  assert.equal(row.machWarn, false)
  assert.ok(row.machLabel.includes('Schrägschnitt 35° an E3 unten · über die Breite · lange Spitze: E2 links · kurze Seite 42 zurück · Länge 851.1 = Spitzmaß'), row.machLabel)
  assert.ok(row.machLabel.includes('Spitze an E4 oben: zwei Schrägschnitte über die Breite · First 30 von E1 rechts · 55° zu E1 rechts hin (43 zurück) · 35° zu E2 links hin (21 zurück) · Länge 851.1 = Spitzmaß'), row.machLabel)
  for (const r of list.rawRows.filter((x) => x.name !== 'Strebe')) assert.equal(r.lengthNote, undefined, r.name)
  const ctx = { t: de, lang: 'de', release: releaseMarkOf(p, de, 'de'), csvDelimiter: ';' }
  const csv = cutListCsv(p, list, ctx)
  assert.match(csv, /"Gestell 5";"Gestell";"Strebe";[^\n]*Schrägschnitt 35° an E3 unten/)
  assert.match(cutListPrintHtml(p, list, ctx), /Spitze an E4 oben: zwei Schrägschnitte/)
  // the bar plan, an output of its own (decision 0383): the piece by its long point, named as such on the screen's
  // rows, in the CSV and in the print (the binder's section printed alone); the other battens as before
  const plan = barPlan(p, DEFAULT_BAR_SETTINGS, de)
  const names = plan.groups.flatMap((g) => g.bars.flatMap((b) => b.pieces.map((x) => [x.name, x.lengthNote])))
  assert.deepEqual(names.filter(([, note]) => note), [['Strebe', 'Spitzmaß']])
  const barCsv = barPlanCsv(p, plan, ctx)
  const barPrint = barPlanPrintHtml(p, { t: de, lang: 'de', release: ctx.release, date: new Date(2026, 0, 2), rows: DEFAULT_ROWS })
  assert.match(barCsv, /Gestell 5 Strebe \(Spitzmaß\)/)
  assert.match(barPrint, /Gestell 5 Strebe \(Spitzmaß\)/)
  assert.doesNotMatch(barCsv, /Pfosten links \(/)
  assert.doesNotMatch(barPrint, /Pfosten links \(/)
  // and the cut list holds no bar plan any more
  assert.doesNotMatch(csv, /Stangenplan|Spitzmaß\)/)
  assert.doesNotMatch(cutListPrintHtml(p, list, ctx), /Stangenplan/)
  // English
  const listEn = cutList(p, DEFAULT_CUT_LIST_VIEW, en, 'en')
  assert.equal(listEn.rawRows.find((r) => r.name === 'Strebe').lengthNote, 'long point')
  assert.match(listEn.rawRows.find((r) => r.name === 'Strebe').machLabel, /End cut 35° at E3 bottom · across the width/)
})

test('an end cut that does not fit its part is a finding of the machining check, by its end', () => {
  const words = { t: de, lang: 'de', unit: 'mm', part: (id) => id }
  const sources = { statics: null, drillings: null, crossChecks: null, suggested: null, design: null }
  const bad = project([board('latte', 'Latte', 1000, 60, 40, [0, 0, 0], { endCuts: [{ end: 'max', across: 'width', cuts: [{ angle: 30, long: 'max' }, { angle: 40, long: 'min' }], ridge: 70 }] })])
  const found = collectFindings(bad, words, sources).findings.filter((f) => f.kind === 'machining')
  assert.deepEqual(found.map((f) => [f.key, f.severity, f.partIds]), [['machining:latte:endCut:max', 'warning', ['latte']]])
  assert.match(found[0].text, /der First liegt nicht im Querschnitt – nicht ausgeführt/)
  const list = cutList(bad, DEFAULT_CUT_LIST_VIEW, de, 'de')
  assert.equal(list.rawRows[0].machWarn, true)
  assert.equal(list.rawRows[0].lengthNote, undefined, 'not cut: its length is between two square ends')
  // the frame's strut fits: no finding of the machining check, and no collision
  const good = frame(STRUT_CUTS)
  assert.deepEqual(collectFindings(good, words, sources).findings.filter((f) => f.kind === 'machining' || f.kind === 'collision'), [])
  assert.deepEqual(collectFindings(frame(undefined), words, sources).findings.filter((f) => f.kind === 'collision').map((f) => f.key).sort(),
    ['collision:pr:strebe', 'collision:ro:strebe', 'collision:ru:strebe'])
})

test('the shop drawing draws the cut outline, and the DXF cuts it into the outline', () => {
  const p = project([board('latte', 'Latte', 1000, 60, 40, [0, 0, 0], { endCuts: [
    { end: 'max', across: 'width', cuts: [{ angle: 45, long: 'max' }] }, { end: 'min', across: 'thickness', cuts: [{ angle: 20, long: 'min' }] }
  ] })])
  const release = releaseMarkOf(p, de, 'de')
  const drawings = shopDrawingsHtml(p, { lang: 'de', t: de, workshop: workshopOutput(p, de, 'de'), release, date: new Date(2026, 0, 2) })
  // the face as a polygon of four corners, its right end running from the long point (top) to the short one (60 in)
  const polygon = drawings.match(/<polygon data-end-cut-outline points="([^"]+)"/)
  assert.ok(polygon, 'the outline is the cut one')
  const corners = polygon[1].split(' ').map((q) => q.split(',').map(Number))
  assert.equal(corners.length, 4)
  const xs = corners.map((c) => c[0]), ys = corners.map((c) => c[1])
  const scale = (Math.max(...xs) - Math.min(...xs)) / 1000
  const bottomRight = Math.max(...corners.filter((c) => c[1] === Math.max(...ys)).map((c) => c[0]))
  const topRight = Math.max(...corners.filter((c) => c[1] === Math.min(...ys)).map((c) => c[0]))
  assert.ok(Math.abs((topRight - bottomRight) / scale - 60) < 0.01, 'the short point lies 60 back, on the bottom edge')
  // the cut across the thickness: a line where it meets a face with its short point, 14.6 in from the left end
  const line = drawings.match(/<line data-end-cut x1="([\d.]+)" y1="[\d.]+" x2="([\d.]+)"/)
  assert.ok(line)
  assert.ok(Math.abs((Number(line[1]) - Math.min(...xs)) / scale - 40 * Math.tan(rad(20))) < 0.01)
  assert.equal(line[1], line[2])
  assert.match(drawings, /data-machining>M1 Schrägschnitt 20° an E3 links · über die Dicke/)
  assert.doesNotMatch(drawings, /<rect x="30" y="\d+" width="250" height="15" fill="#f5f0e8"/, 'no rectangle under it')
  // the DXF: the outline with the cut corner, and the line of the cut across the thickness on MITER
  const dxf = dxfDocument(p, { t: de, lang: 'de', release })
  const entities = dxf.split('\n0\n')
  const outline = entities.filter((e) => e.startsWith('VERTEX\n8\nOUTLINE')).map((e) => { const m = e.match(/\n10\n([-\d.]+)\n20\n([-\d.]+)/); return [Number(m[1]), Number(m[2])] })
  assert.deepEqual(outline.map((q) => q.join(',')).sort(), ['0,0', '0,60', '1000,60', '940,0'].sort())
  const miter = entities.filter((e) => e.startsWith('LINE\n8\nMITER')).map((e) => { const m = e.match(/\n10\n([-\d.]+)\n20\n([-\d.]+)\n30\n0\.0\n11\n([-\d.]+)\n21\n([-\d.]+)/); return m.slice(1).map(Number) })
  assert.deepEqual(miter, [[14.559, 0, 14.559, 60]])
  assert.match(dxf, /M1 Schrägschnitt 20° an E3 links/)
})

test('the plan set and the line pictures draw the body of a part with cut ends', () => {
  const cut = frame(STRUT_CUTS), square = frame(undefined)
  const outlineOf = (p) => drawnParts(p.assemblies[0].boards, { view: 'front' }).find((d) => d.board.id === 'strebe').outline
  // seen from the front: five corners (the ridge, the far ends of the head's two cuts, the two ends of the foot's cut),
  // none past the post or the rails (the strut's length is rounded to a tenth of a millimetre)
  const o = outlineOf(cut)
  assert.equal(o.length, 5)
  assert.ok(Math.max(...o.map((q) => q[0])) <= 700.01 && Math.max(...o.map((q) => q[1])) <= 740.01 && Math.min(...o.map((q) => q[1])) >= 59.99)
  // with square ends: its four corners, reaching past them
  const s = outlineOf(square)
  assert.equal(s.length, 4)
  assert.ok(Math.max(...s.map((q) => q[0])) > 700 && Math.max(...s.map((q) => q[1])) > 740)
  // a section through the frame: the strut's cut face lies within its outline
  const section = drawnParts(cut.assemblies[0].boards, { view: 'front', section: 20 }).find((d) => d.board.id === 'strebe')
  assert.equal(section.cut.length, 5)
  // the line pictures: the strut's faces are those of its body (the square one shows three of six, the cut one more)
  const svgs = (p) => assemblyLinePictureSvgs(p, planAssembly(p), 'Bild').overview
  const polygons = (svg) => (svg.match(/<polygon /g) ?? []).length
  assert.ok(polygons(svgs(cut)) > polygons(svgs(square)))
  const { min, max } = bodyBounds(partBody(part(cut, 'strebe')))
  assert.deepEqual([Math.round(max[0]), Math.round(max[1]), Math.round(min[1])], [700, 740, 60])
})

test('with nothing stated every document is as before: the same project with and without the lists, and the body of a box is its corners', () => {
  // a small piece with a turned part, a board with a cut-out and machining, and a joint: no part states an end cut
  const boards = (extra) => [
    board('pl', 'Pfosten links', 60, 800, T, [0, 0, 0], extra), board('pr', 'Pfosten rechts', 60, 800, T, [700, 0, 0], extra),
    board('ro', 'Riegel oben', 640, 60, T, [60, 740, 0], extra), { ...strut(undefined), ...extra },
    board('boden', 'Boden', 640, 19, 300, [60, 400, 0], { role: 'carcass', materialId: 'multiplex-birke', cutouts: [{ id: 'c', x: 100, z: 100, width: 80, depth: 60 }],
      machining: [{ id: 'g', kind: 'groove', edge: 'e1', face: 'max', offset: 20, width: 8, depth: 6 }], edgeBanding: { e2: true, thickness: 1 }, ...extra })
  ]
  const make = (extra) => validateProject({
    id: 'gestell', name: 'Mustergestell', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
    assemblies: [{ id: 'a', name: 'Gestell', visible: true, boards: boards(extra), joints: [{ id: 'j', type: 'screw', boardA: 'ro', boardB: 'pl', position: { x: 60, y: 770, z: 20 },
      fasteners: [{ id: 'f', type: 'wood_screw', diameter: 5, length: 80, quantity: 2, headType: 'countersunk', material: 'steel' }] }] }]
  })
  const documents = (p) => {
    const release = releaseMarkOf(p, de, 'de')
    const list = cutList(p, DEFAULT_CUT_LIST_VIEW, de, 'de')
    const ctx = { t: de, lang: 'de', release, csvDelimiter: ';' }
    const words = { t: de, lang: 'de', unit: 'mm', part: (id) => id }
    return {
      csv: cutListCsv(p, list, ctx), print: cutListPrintHtml(p, list, ctx),
      drawings: shopDrawingsHtml(p, { lang: 'de', t: de, workshop: workshopOutput(p, de, 'de'), release, date: new Date(2026, 0, 2) }),
      dxf: dxfDocument(p, { t: de, lang: 'de', release }),
      planSet: planSetHtml(p, planSetSpecs([{ view: 'front', section: 20 }]), { t: de, lang: 'de', release, revision: 'Rev. 1' }),
      pictures: assemblyLinePictureSvgs(p, planAssembly(p), 'Bild'),
      collisions: projectCollisions(p),
      findings: collectFindings(p, words, { statics: null, drillings: null, crossChecks: null, suggested: null, design: null }).findings.map((f) => [f.key, f.severity, f.text])
    }
  }
  const plain = documents(make({}))
  // an empty list, and the field taken away by a script, are nothing stated
  assert.deepEqual(documents(make({ endCuts: [] })), plain)
  assert.deepEqual(documents(make({ endCuts: null })), plain)
  // none of them speaks of an end cut, and the turned strut still reaches into the post and the rail as its box does
  for (const text of [plain.csv, plain.print, plain.drawings, plain.dxf]) assert.doesNotMatch(text, /Schrägschnitt|Spitzmaß|data-end-cut/)
  assert.deepEqual(plain.collisions.map((c) => [c.boardIdA, c.boardIdB].sort().join('+')).sort(), ['boden+strebe', 'pr+strebe', 'ro+strebe'])
  // the plan set asks the body of a part with cuts and the corners of every other: for a box the two are the same points
  for (const b of make({}).assemblies[0].boards) {
    const corners = boardCorners3D(b).map((q) => [q.x, q.y, q.z].map((v) => Math.round(v * 1e6) / 1e6 + 0).join(',')).sort()
    assert.deepEqual(partBody(b).points.map((q) => q.map((v) => Math.round(v * 1e6) / 1e6 + 0).join(',')).sort(), corners, b.id)
  }
})
