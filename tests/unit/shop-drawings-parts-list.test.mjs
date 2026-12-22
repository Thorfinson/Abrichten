// The parts list of the shop drawings is the cut list (decision 0390). The shop drawings' print held a parts list from
// its own code, a third builder of the cut list beside the cut list's and the binder's: a table per assembly without
// the band thickness, the role and the sizes of what is not sawn. Here:
//  - the list in the shop drawings is the body of the cut list's own print, character for character, in German and
//    English, with and without the check lists of the design module: one function lays both out;
//  - a part's own sheet holds that part's row of the list, found by the part's id and not by its label;
//  - the cells keep their look inside the drawings' document, which has its own style;
//  - the shop drawings put no row together themselves.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { app, translator } from '../../scripts/lib/app.mjs'
import { srcPath } from './src-paths.mjs'

const { validateProject } = await app('renderer/src/utils/validateProject.ts')
const { cutList, cutListBodyHtml, cutListBodyStyle, cutListOfPart, cutListPrintHtml, DEFAULT_CUT_LIST_VIEW } = await app('renderer/src/utils/cutListDocument.ts')
const { shopDrawingsHtml, drawnParts } = await app('renderer/src/utils/binderDrawings.ts')
const { workshopOutput } = await app('renderer/src/utils/machiningOutput.ts')
const { releaseMarkOf } = await app('renderer/src/utils/releaseText.ts')
const de = await translator('de')
const en = await translator('en')

const ROOT = srcPath('../../src/renderer/src/', import.meta.url)

const board = (id, name, w, h, d, pos, extra = {}) => ({ id, name, width: w, height: h, depth: d, position: { x: pos[0], y: pos[1], z: pos[2] }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', color: '#d2b48c', ...extra })
/** An invented cabinet "Musterschrank": a banded side, a side with a cutout, a batten sawn at an angle, an appliance,
 *  a bought part, and a variant that does not count */
const musterschrank = () => validateProject({
  id: 'ms', name: 'Musterschrank', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  assemblies: [
    { id: 'k', name: 'Korpus', shortName: 'Korpus', visible: true, boards: [
      board('sl', 'Seite links', 19, 720, 400, [0, 0, 0], { role: 'carcass', edgeBanding: { e1: true, e3: true, thickness: 2 }, grainDirection: 'height' }),
      board('sr', 'Seite rechts', 19, 720, 400, [581, 0, 0], { role: 'carcass', cutouts: [{ id: 'c1', x: 100, z: 100, width: 60, depth: 40, purpose: 'Kabel' }] }),
      board('bo', 'Boden', 562, 19, 400, [19, 0, 0]),
      board('le', 'Leiste', 562, 40, 60, [19, 600, 0], { materialId: 'fichte', endCuts: [{ end: 'max', across: 'width', cuts: [{ angle: 30, long: 'max' }] }] }),
      board('ge', 'Mustergerät', 560, 700, 380, [700, 0, 0], { role: 'appliance', materialId: 'stahl' }),
      board('gl', 'Musterglasboden', 560, 6, 300, [19, 300, 0], { role: 'bought', materialId: 'glas' })
    ], joints: [] },
    { id: 'v', name: 'Variante', shortName: 'Var', visible: false, boards: [board('va', 'Seite', 19, 720, 400, [900, 0, 0])], joints: [] }
  ]
})
/** What an entries file beside the project would say of the bottom (utils/partNotes) */
const notes = () => ({ notes: new Map([['bo', { checks: [{ entry: 'E1', text: 'E1 Boden mindestens 19 mm', result: 'met', resultText: 'erfüllt (19 mm)' }], notOk: [{ kind: 'unchecked', text: 'ungeprüft: E1', ids: ['E1'] }] }]]) })

const drawingCtx = (p, t, lang, extra = {}) => ({ lang, t, workshop: workshopOutput(p, t, lang), release: releaseMarkOf(p, t, lang), date: new Date(2026, 0, 2), ...extra })
/** The parts list of a shop drawings document: what stands in its box, the last thing of the page */
const listOf = (html) => {
  const open = '<div data-parts-list>'
  const from = html.indexOf(open), to = html.lastIndexOf('</div>\n</section>\n</body>')
  assert.ok(from > 0 && to > from, 'the document holds the parts list as its last box')
  return html.slice(from + open.length, to)
}
const count = (text, re) => (text.match(re) ?? []).length

test('the parts list of the shop drawings is the body of the cut list\'s print, character for character', () => {
  for (const [t, lang] of [[de, 'de'], [en, 'en']]) {
    for (const design of [undefined, notes()]) {
      const p = musterschrank()
      const list = cutList(p, DEFAULT_CUT_LIST_VIEW, t, lang, design)
      const inDrawings = listOf(shopDrawingsHtml(p, drawingCtx(p, t, lang, design ? { notes: design } : {})))
      assert.equal(inDrawings, cutListBodyHtml(p, list, { t, lang }), `${lang}: the list is laid out by the cut list's own function`)
      const print = cutListPrintHtml(p, list, { t, lang, release: releaseMarkOf(p, t, lang), csvDelimiter: ';' })
      assert.ok(print.includes(`</h1>\n${inDrawings}\n</body>`), `${lang}: the cut list's print holds the same, below its title`)
    }
  }
})

test('what the list says of a part: sizes as cut, the long point, grain, edges with the band, what is not sawn with its size', () => {
  const p = musterschrank()
  const list = listOf(shopDrawingsHtml(p, drawingCtx(p, de, 'de', { notes: notes() })))
  assert.match(list, /<thead><tr><th>Nr\.<\/th><th>Name<\/th><th>Baugruppe<\/th><th>Material<\/th><th>Länge \(mm\)<\/th><th>Breite \(mm\)<\/th><th>Dicke \(mm\)<\/th><th>Faser<\/th><th>Kantenband<\/th><th>Ausschnitte<\/th><th>Bearbeitung<\/th><th>Prüfliste \(Entwurf\)<\/th><th>Bauteilart<\/th><\/tr><\/thead>/)
  // the banded side is sawn smaller by its band, and the list says the band's thickness
  assert.match(list, /<tr><td>Korpus 1<\/td><td>Seite links<\/td><td>Korpus<\/td><td>Spanplatte<\/td><td class="n">718<\/td><td class="n">398<\/td><td class="n">19<\/td><td>längs<\/td><td>E1 hinten \+ E3 unten · 2 mm<\/td>/)
  assert.match(list, /<td>Ausschnitt Höhe 60 × Tiefe 40 · 100 von unten, 100 von hinten · für Kabel<\/td>/)
  // the batten sawn at an angle: its length is the length over the long points, and the list says so
  assert.match(list, /<td>Korpus 4<\/td><td>Leiste<\/td>.*?<td class="n">562<\/td>.*?Schrägschnitt 30° .*?Länge 562 = Spitzmaß<\/td>/)
  assert.match(list, /<td class="d w" data-design-notes>☐ E1 Boden mindestens 19 mm – Modell: ✓ erfüllt \(19 mm\)\nNicht OK – ungeprüft: E1<\/td>/)
  assert.match(list, /<p>Kantenband gesamt: 1,12 m<\/p>/)
  assert.match(list, /<h2>Nicht gesägt: Einbaugeräte und Kaufteile<\/h2>/)
  assert.match(list, /<td>Korpus 5<\/td><td>Mustergerät<\/td><td>Korpus<\/td><td>560 × 700 × 380<\/td><td>Einbaugerät<\/td>/)
  assert.match(list, /<td>Korpus 6<\/td><td>Musterglasboden<\/td><td>Korpus<\/td><td>560 × 6 × 300<\/td><td>Kaufteil<\/td>/)
  // the variant that does not count is left out, and the list says so, as the cut list does
  assert.match(list, /<p class="scope"><b>1 ausgeblendete Baugruppe nicht enthalten<\/b><\/p>/)
  assert.doesNotMatch(list, /Var 1/)
})

test('a part\'s own sheet holds its row of the list, under the list\'s columns, and nothing of the other parts', () => {
  const p = musterschrank()
  const whole = cutList(p, DEFAULT_CUT_LIST_VIEW, de, 'de')
  const print = cutListPrintHtml(p, whole, { t: de, lang: 'de', release: releaseMarkOf(p, de, 'de'), csvDelimiter: ';' })
  for (const part of drawnParts(p)) {
    const sheet = listOf(shopDrawingsHtml(p, drawingCtx(p, de, 'de'), part.id))
    const rows = sheet.match(/<tbody>(.*)<\/tbody>/)[1].match(/<tr>.*?<\/tr>/g)
    assert.equal(rows.length, 1, part.label)
    assert.ok(rows[0].startsWith(`<tr><td>${part.label}</td>`), part.label)
    assert.ok(print.includes(rows[0]), `${part.label}: the row is the cut list's`)
    assert.equal(sheet.match(/<thead>.*?<\/thead>/)[0], print.match(/<thead>.*?<\/thead>/)[0], 'under the whole list\'s columns')
    assert.doesNotMatch(sheet, /Nicht gesägt|class="scope"/)
  }
  // the edge banding below the row is that part's own
  assert.match(listOf(shopDrawingsHtml(p, drawingCtx(p, de, 'de'), 'sl')), /<p>Kantenband gesamt: 1,12 m<\/p>/)
  assert.doesNotMatch(listOf(shopDrawingsHtml(p, drawingCtx(p, de, 'de'), 'bo')), /Kantenband gesamt/)
  // the builder's narrowed list: the rows of the part, no items, no scope notes; a part that is not sawn has no row
  const one = cutListOfPart(whole, 'le')
  assert.deepEqual([one.shown.map((r) => r.ids), one.itemRows, one.scopeNotes, one.totalPieces], [[['le']], [], [], 1])
  assert.deepEqual(cutListOfPart(whole, 'ge').shown, [])
})

test('a row is found by its part, not by its label: two assemblies with one short word', () => {
  const p = musterschrank()
  p.assemblies[1] = { ...p.assemblies[1], shortName: 'Korpus', visible: true }
  const list = cutList(p, DEFAULT_CUT_LIST_VIEW, de, 'de')
  assert.deepEqual(list.rawRows.filter((r) => r.labels[0] === 'Korpus 1').map((r) => r.ids), [['sl'], ['va']], 'two parts carry one label')
  const sheet = listOf(shopDrawingsHtml(p, drawingCtx(p, de, 'de'), 'va'))
  assert.equal(count(sheet, /<tr><td>Korpus 1<\/td>/g), 1)
  assert.match(sheet, /<td>Korpus 1<\/td><td>Seite<\/td><td>Variante<\/td>/)
  // grouped, a row names every part it stands for
  const grouped = cutList(p, { ...DEFAULT_CUT_LIST_VIEW, groupIdentical: true }, de, 'de')
  for (const r of grouped.shown) assert.equal(r.ids.length, r.qty, r.name)
  assert.deepEqual(grouped.shown.flatMap((r) => r.ids).sort(), ['bo', 'le', 'sl', 'sr', 'va'])
})

test('inside the drawings\' document the cells of the list keep their look', () => {
  const p = musterschrank()
  const html = shopDrawingsHtml(p, drawingCtx(p, de, 'de', { notes: notes() }))
  const style = cutListBodyStyle('[data-parts-list]')
  assert.ok(html.includes(style), 'the document carries the list\'s cell rules, scoped to the list\'s box')
  // every class a cell of the list carries has its rule: in the box's own rules, or in the tables' rules of the document
  const classes = new Set([...listOf(html).matchAll(/<t[dr] class="([^"]+)"/g)].flatMap((m) => m[1].split(' ')))
  assert.deepEqual([...classes].sort(), ['d', 'n', 'w'])
  assert.match(style, /\[data-parts-list\] td\.d\{white-space:pre-line\}/)
  assert.match(style, /\[data-parts-list\] td\.d\.w\{color:#[0-9a-f]{6}\}/)
  assert.match(style, /\[data-parts-list\] td:first-child\{white-space:nowrap;font-weight:bold\}/)
  assert.match(style, /\[data-parts-list\] tr\.g td\{/)
  assert.match(html, /\n  td\.n\{text-align:right\}/)
  // every rule is the box's own: a table of holes on a part's sheet is not touched
  for (const rule of style.split('}').filter(Boolean)) assert.ok(rule.startsWith('[data-parts-list] '), rule)
})

test('the shop drawings put no row of the list together themselves', async () => {
  const source = (await readFile(join(ROOT, 'utils/binderDrawings.ts'), 'utf8')).replace(/\r\n/g, '\n')
  const from = source.indexOf('export function partsListSection')
  const body = source.slice(from, source.indexOf('\n}\n', from))
  assert.ok(from > 0)
  assert.match(body, /cutList\(project, DEFAULT_CUT_LIST_VIEW, t, ctx\.lang, ctx\.notes\)/)
  assert.match(body, /cutListBodyHtml\(project, only === undefined \? list : cutListOfPart\(list, only\)/)
  assert.doesNotMatch(body, /<t[rdh]|cuttingDims|bandedEdges|describeCutouts|machiningText/)
})
