// The shop drawings on the screen (decision 0333). The preview shows one part's sheet enlarged for the screen only:
// the page it shows is the printed page plus one style that applies on a screen, and what is printed is the page
// without it. On the sheet the hole list is a compact table — number, hole, X, Y, where, source — instead of a line of
// prose per hole; the overview's cards and the workshop binder keep their lines. Invented data: a shelf "Musterregal".
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { app, translator } from '../../scripts/lib/app.mjs'

const { fitZoom, nextZoom, previewHtml, SHEET_PAGE_PX, ZOOM_MIN, ZOOM_MAX, ZOOM_FIT_MAX } = await app('renderer/src/utils/sheetPreview.ts')
const { shopDrawingsHtml, partDrawingsSection, DRAWING_STYLE, HOLE_TABLE_STYLE } = await app('renderer/src/utils/binderDrawings.ts')
const { binderHtml } = await app('renderer/src/utils/binder.ts')
const { DEFAULT_BAR_SETTINGS } = await app('renderer/src/utils/barCutting.ts')
const { workshopOutput } = await app('renderer/src/utils/machiningOutput.ts')
const { releaseMarkOf } = await app('renderer/src/utils/releaseText.ts')
const { validateProject } = await app('renderer/src/utils/validateProject.ts')
const { dayDate, binderOptions } = await app('renderer/src/utils/documentSet.ts')
const { DEFAULT_ROWS } = await app('renderer/src/utils/drillings.ts')
const { drillingLine } = await app('renderer/src/utils/drillingText.ts')
const de = await translator('de')

test('the sheet is shown as wide as its preview, never smaller than the paper', () => {
  assert.equal(fitZoom(0), 1, 'not measured yet: the paper\'s size')
  assert.equal(fitZoom(600), 1, 'a narrow preview: the paper\'s size, it scrolls')
  assert.equal(fitZoom(SHEET_PAGE_PX + 20), 1)
  assert.equal(fitZoom(1140), 1.55, 'the dialog at 1440 × 900')
  assert.equal(fitZoom(5000), ZOOM_FIT_MAX)
  // steps of a quarter, within the limits
  assert.equal(nextZoom(1, 1), 1.25)
  assert.equal(nextZoom(1.55, 1), 1.75)
  assert.equal(nextZoom(1.55, -1), 1.5)
  assert.equal(nextZoom(1.5, -1), 1.25)
  assert.equal(nextZoom(ZOOM_MAX, 1), ZOOM_MAX)
  assert.equal(nextZoom(ZOOM_MIN, -1), ZOOM_MIN)
})

test('the preview is the page plus one style for the screen; the page itself is not changed', () => {
  const page = '<!DOCTYPE html><html><head><style>body{margin:20px}</style></head><body><p>Blatt</p></body></html>'
  assert.equal(previewHtml(page, 1), page, 'at the paper\'s size the preview is the page')
  const shown = previewHtml(page, 1.55)
  assert.equal(shown.replace('<style data-preview>@media screen{html{zoom:1.55}}</style>', ''), page, 'one style added, nothing else')
  assert.match(shown, /<style data-preview>@media screen\{html\{zoom:1\.55\}\}<\/style><\/head>/, 'for the screen only: a print of it would not be enlarged')
  assert.equal(previewHtml('<p>ohne Kopf</p>', 2), '<p>ohne Kopf</p>')
  assert.equal(previewHtml(page, NaN), page)
})

const board = (id, name, size, pos, extra = {}) => ({ id, name, width: size[0], height: size[1], depth: size[2], position: { x: pos[0], y: pos[1], z: pos[2] }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', color: '#d2b48c', ...extra })
const screw = (id) => ({ id, type: 'wood_screw', diameter: 4, length: 40, quantity: 2, headType: 'countersunk', material: 'steel' })
const project = validateProject({
  id: 'musterregal', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-02-03T10:00:00.000Z',
  assemblies: [{ id: 'regal', name: 'Regal', visible: true, boards: [
    board('seite-l', 'Musterseite links', [18, 720, 300], [0, 0, 0], { partNo: 1 }),
    board('seite-r', 'Musterseite rechts', [18, 720, 300], [582, 0, 0], { partNo: 2 }),
    board('boden', 'Musterboden', [564, 18, 300], [18, 0, 0], { partNo: 3 }),
    board('lose', 'Musterleiste lose', [300, 18, 50], [900, 0, 0], { partNo: 4 })
  ], joints: [
    { id: 'j1', type: 'screw', boardA: 'boden', boardB: 'seite-l', position: { x: 0, y: 0, z: 0 }, fasteners: [screw('f1')] },
    { id: 'j2', type: 'screw', boardA: 'boden', boardB: 'seite-r', position: { x: 0, y: 0, z: 0 }, fasteners: [screw('f2')] }
  ] }]
})
const workshop = workshopOutput(project, de, 'de', DEFAULT_ROWS)
const ctx = (extra = {}) => ({ lang: 'de', t: de, workshop, release: releaseMarkOf(project, de, 'de'), date: dayDate('2026-02-03'), ...extra })
const count = (html, re) => (html.match(re) ?? []).length

test('on a part sheet the holes are a compact table: number, hole, X, Y, where, source', () => {
  const sheet = shopDrawingsHtml(project, ctx(), 'boden')
  const holes = workshop.plan.byBoard.get('boden')
  assert.equal(holes.length, 4)
  assert.equal(count(sheet, /<table class="h" data-drillings>/g), 1)
  assert.match(sheet, /<thead><tr><th class="n">Loch<\/th><th>Bohrung<\/th><th class="n">X \(mm\)<\/th><th class="n">Y \(mm\)<\/th><th>Wo<\/th><th>Herkunft<\/th><\/tr><\/thead>/)
  assert.equal(count(sheet, /<tr data-drilling[ >]/g), 4, 'a row per hole')
  // holes that follow each other and are the same but for their place say what they share once, beside their rows
  assert.match(sheet, /<tr data-drilling class="g"><td class="n">1<\/td><td rowspan="2">Vorbohrung Ø 2\.5 × 22<\/td><td class="n">0<\/td><td class="n">250<\/td><td rowspan="2">Kante E3 links, mittig \(9 von oben\)<\/td><td rowspan="2">Holzschraube · Schraubenverbindung mit Regal 1 Musterseite links<\/td><\/tr><tr data-drilling><td class="n">2<\/td><td class="n">0<\/td><td class="n">50<\/td><\/tr>/)
  assert.equal(count(sheet, /<tr data-drilling class="g">/g), 2, 'two joints, two groups of rows')
  // every number and word of the lines it replaces is in the table: each hole's number and place in its row, what it
  // shares with its neighbours in the first row of their group
  const text = (html) => html.replace(/<[^>]+>/g, ' ')
  const groups = sheet.match(/<tr data-drilling class="g">.*?(?=<tr data-drilling class="g">|<\/tbody>)/g)
  for (const d of holes) {
    const group = groups.find((g) => new RegExp(`<tr data-drilling[^>]*><td class="n">${d.n}</td>`).test(g))
    const row = text(new RegExp(`<tr data-drilling[^>]*><td class="n">${d.n}</td>.*?</tr>`).exec(group)[0])
    for (const n of [d.n, d.x, d.y]) assert.ok(row.split(' ').includes(String(n)), `hole ${d.n}: ${n} in its row`)
    for (const piece of drillingLine(project.assemblies[0].boards[2], d, de, 'de', workshop.name).split(' · ').filter((s) => !/^X \d/.test(s))) {
      for (const word of piece.split(' ').slice(piece.startsWith(`${d.n} `) ? 1 : 0)) assert.ok(text(group).includes(word), `hole ${d.n}: "${word}" of "${piece}"`)
    }
  }
  assert.doesNotMatch(sheet, /<div[^>]*data-drilling>/, 'no line of prose per hole on a sheet')
  // the table's own style: a row is a line, no boxes, a rule above each group
  assert.match(sheet, /table\.h th,table\.h td\{border:0;padding:0 4px;vertical-align:top\}/)
  assert.match(sheet, /table\.h tr\.g td\{border-top:1px solid #ddd\}/)
  // a part without holes has no table
  assert.equal(count(shopDrawingsHtml(project, ctx(), 'lose'), /data-drillings/g), 0)
  // with a sheet per part for every part: a table per drilled part
  assert.equal(count(shopDrawingsHtml(project, ctx({ sheets: true })), /<table class="h" data-drillings>/g), 3)
})

test('the overview\'s cards and the binder keep a line per hole: a card is too narrow for six columns', () => {
  const cards = shopDrawingsHtml(project, ctx())
  assert.equal(count(cards, /data-drillings/g), 0)
  assert.equal(count(cards, /<div style="color:#374151;text-align:left" data-drilling>/g), 8)
  assert.match(cards, /data-drilling>1 Vorbohrung Ø 2\.5 × 22 · X 0 Y 250 · Kante E3 links, mittig \(9 von oben\) · Holzschraube · Schraubenverbindung mit Regal 1 Musterseite links<\/div>/)
  // the binder draws its parts as cards (utils/binder): its pages hold what they held
  assert.equal(count(partDrawingsSection(project, ctx()), /data-drillings/g), 0)
  // the table's styles go only with a document of part sheets: the overview and the binder carry none of them
  assert.doesNotMatch(cards, /table\.h/)
  assert.doesNotMatch(DRAWING_STYLE, /table\.h/)
  assert.match(HOLE_TABLE_STYLE, /table\.h tr\.g td/)
  const binder = binderHtml(project, binderOptions(project, { sections: ['drawings'], date: dayDate('2026-02-03'), sheet: { widthMm: 2800, heightMm: 2070, kerfMm: 3 }, bars: DEFAULT_BAR_SETTINGS, rows: DEFAULT_ROWS, planSections: [], revision: '' }, de, 'de'), { t: de, lang: 'de', release: releaseMarkOf(project, de, 'de') })
  assert.doesNotMatch(binder, /table\.h|data-drillings/)
  assert.equal(count(binder, /data-drilling>/g), 8, 'the binder says each hole in a line, as before')
})
