// The part sheet (decision 0207): one part per page at a larger scale, with its drawing, its drillings and its key
// dimensions. Before, the part drawing was a card of 200 px among others, also when one part was drawn alone or
// written as a file of its own by the export command. Known answers on an invented shelf unit "Musterregal":
//  - one part drawn alone is its sheet: a page of its own, the face up to 610 px and never larger than life (a board
//    of 564 × 300 at 610 px instead of 141, a small block at life size), with its 100 mm bar, cutouts, drillings and the
//    key dimension that names it;
//  - all parts are cards as before, unless sheets are asked for: then every part has its own page;
//  - the export set's file per part is the part sheet.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { app, translator } from '../../scripts/lib/app.mjs'

const { shopDrawingsHtml, drawnParts, paperScaleText } = await app('renderer/src/utils/binderDrawings.ts')
const { workshopOutput } = await app('renderer/src/utils/machiningOutput.ts')
const { releaseMarkOf } = await app('renderer/src/utils/releaseText.ts')
const { validateProject } = await app('renderer/src/utils/validateProject.ts')
const { documentSet, defaultDocumentSettings, dayDate } = await app('renderer/src/utils/documentSet.ts')
const { DEFAULT_ROWS } = await app('renderer/src/utils/drillings.ts')
const de = await translator('de')

const board = (id, name, size, pos, extra = {}) => ({ id, name, width: size[0], height: size[1], depth: size[2], position: { x: pos[0], y: pos[1], z: pos[2] }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', color: '#d2b48c', ...extra })
const screw = (id) => ({ id, type: 'wood_screw', diameter: 4, length: 40, quantity: 2, headType: 'countersunk', material: 'steel' })
const musterregal = () => validateProject({
  id: 'musterregal', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-02-03T10:00:00.000Z',
  assemblies: [{ id: 'regal', name: 'Regal', visible: true, boards: [
    board('seite-l', 'Seite links', [18, 720, 300], [0, 0, 0], { partNo: 1 }),
    board('seite-r', 'Seite rechts', [18, 720, 300], [582, 0, 0], { partNo: 2 }),
    board('boden', 'Boden', [564, 18, 300], [18, 0, 0], { partNo: 3 }),
    board('fach', 'Fachboden', [564, 18, 280], [18, 360, 0], { partNo: 4, cutouts: [{ id: 'kabel', x: 100, z: 200, width: 60, depth: 40 }] })
  ], joints: [
    { id: 'j1', type: 'screw', boardA: 'boden', boardB: 'seite-l', position: { x: 0, y: 0, z: 0 }, fasteners: [screw('f1')] },
    { id: 'j2', type: 'screw', boardA: 'boden', boardB: 'seite-r', position: { x: 0, y: 0, z: 0 }, fasteners: [screw('f2')] }
  ] }],
  keyDimensions: [{ id: 'k1', name: 'Lichte Höhe', a: { boardId: 'boden', face: '+y' }, b: { boardId: 'fach', face: '-y' }, target: 342, minus: 0, plus: 1 }]
})
const ctx = (p, extra = {}) => ({ lang: 'de', t: de, workshop: workshopOutput(p, de, 'de', DEFAULT_ROWS), release: releaseMarkOf(p, de, 'de'), date: dayDate('2026-02-03'), ...extra })
const count = (html, re) => (html.match(re) ?? []).length
const svgWidth = (html) => Number(/<svg[^>]*\swidth="([\d.]+)"/.exec(html)[1])

test('one part drawn alone is its sheet: a page of its own, at a larger scale, with all that belongs to it', () => {
  const p = musterregal()
  const sheet = shopDrawingsHtml(p, ctx(p), 'boden')
  assert.equal(count(sheet, /data-part-sheet/g), 1)
  assert.match(sheet, /<h2>Teilblätter<\/h2>/)
  assert.match(sheet, />1:3,5</, 'a board of 564 mm over 610 px: 161 mm on paper at 96 px to the inch (decision 0469)')
  assert.match(sheet, />100 mm</, 'with its 100 mm bar')
  assert.ok(svgWidth(sheet) > 600, 'the drawing takes the page\'s width')
  assert.ok(count(sheet, /data-drilling/g) >= 2, 'its drillings, listed below')
  assert.match(sheet, /data-key-dimension/)
  assert.match(sheet, /break-after:page/)
  // a tall part is fitted to the page, never larger than life
  const side = shopDrawingsHtml(p, ctx(p), 'seite-l')
  assert.match(side, />1:4,5</)
  const shelf = shopDrawingsHtml(p, ctx(p), 'fach')
  assert.match(shelf, /60 × 40|60 x 40|Ausschnitt/i, 'its cutout is said')
})

test('all parts are cards as before; with sheets asked for, every part has its own page', () => {
  const p = musterregal()
  const cards = shopDrawingsHtml(p, ctx(p))
  assert.equal(count(cards, /data-part-sheet/g), 0)
  // one name for the shop drawings in the dialog, the binder and here (decision 0269); it was "Bauteilzeichnungen"
  assert.match(cards, /<h2>Werkstattzeichnungen<\/h2>/)
  assert.match(cards, />1:15</)
  assert.ok(svgWidth(cards) < 300)
  const sheets = shopDrawingsHtml(p, ctx(p, { sheets: true }))
  assert.equal(count(sheets, /data-part-sheet/g), drawnParts(p).length)
  assert.match(sheets, /<h2>Teilblätter<\/h2>/)
  assert.doesNotMatch(sheets, />1:15</)
})

test('the scale written on a drawing is the one on paper, as its 100 mm bar is', () => {
  // 96 px of a printed page are one inch, 25.4 mm: 3.78 px per mm is life size
  assert.equal(paperScaleText(96 / 25.4, 'de'), '1:1')
  assert.equal(paperScaleText(1, 'de'), '1:3,8')
  assert.equal(paperScaleText(1, 'en'), '1:3.8')
  assert.equal(paperScaleText(0.25, 'de'), '1:15')
  const p = musterregal()
  const sheet = shopDrawingsHtml(p, ctx(p), 'boden')
  const bar = /<line x1="30" y1="([\d.]+)" x2="([\d.]+)" y2="\1" stroke="#666"/.exec(sheet)
  const barOnPaper = (Number(bar[2]) - 30) * 25.4 / 96
  assert.ok(Math.abs(100 / barOnPaper - 3.5) < 0.05, 'the bar and the number say the same')
  // a small part is drawn at life size, not larger
  const small = musterregal()
  small.assemblies[0].boards.push({ ...small.assemblies[0].boards[0], id: 'klotz', name: 'Klotz', partNo: 9, width: 18, height: 60, depth: 40, position: { x: 900, y: 0, z: 0 } })
  assert.match(shopDrawingsHtml(small, ctx(small), 'klotz'), />1:1</)
})

test('the export set\'s file per part is the part sheet', () => {
  const p = musterregal()
  const set = documentSet(p, { ...defaultDocumentSettings(p), pictures: 'none' }, { t: de, lang: 'de' }, ['partDrawings', 'shopDrawings'])
  const perPart = set.files.filter((f) => f.document === 'partDrawings')
  assert.equal(perPart.length, 4)
  for (const f of perPart) assert.equal(count(f.content, /data-part-sheet/g), 1, f.file)
  assert.equal(count(set.files.find((f) => f.document === 'shopDrawings').content, /data-part-sheet/g), 0)
})

test('nothing on a portrait page is wider than it, and the parts list has landscape pages of its own', () => {
  // the browser prints a document with one box wider than its page smaller as a whole: every scale on it would be wrong
  const p = musterregal()
  for (const html of [shopDrawingsHtml(p, ctx(p)), shopDrawingsHtml(p, ctx(p, { sheets: true })), shopDrawingsHtml(p, ctx(p), 'seite-l')]) {
    for (const m of html.matchAll(/<svg[^>]*\swidth="([\d.]+)"/g)) assert.ok(Number(m[1]) <= 680, `a drawing of ${m[1]} px`)
    assert.match(html, /@media print\{.*body\{margin:0\}\.parts-page\{page:landscape\}/)
    assert.ok(html.indexOf('<section class="parts-page">') < html.indexOf('data-parts-list>'), 'the list is in its section')
  }
})

test('a part\'s own paper says what is not drilled on it: on its sheet, on its card and in the DXF', async () => {
  const p = musterregal()
  // a screw too short to reach the second part, and a nail, which needs no hole and no line
  p.assemblies[0].joints[0].fasteners[0].length = 12
  p.assemblies[0].joints[1].fasteners.push({ ...screw('n1'), type: 'nail', diameter: 2, length: 50, quantity: 3 })
  const said = /<div style="color:[^"]*font-weight:bold;text-align:left" data-hole-note>Schraubenverbindung mit [^<]*Regal 1 Seite links[^<]*<\/div>/
  assert.match(shopDrawingsHtml(p, ctx(p), 'boden'), said)
  assert.match(shopDrawingsHtml(p, ctx(p)), said)
  assert.equal(count(shopDrawingsHtml(p, ctx(p), 'boden'), /data-hole-note/g), 1, 'the nail is not said')
  const lines = ctx(p).workshop.dxf.lines.get('boden')
  assert.equal(lines.filter((l) => l.startsWith('! Schraubenverbindung mit')).length, 1)
})
