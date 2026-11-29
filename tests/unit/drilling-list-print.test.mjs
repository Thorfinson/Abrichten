// The drilling list grouped by part, printable, with diagrams that fit (decision 0270). Before, it was a flat table that
// repeated each part's assembly and name in every row, with two columns headed "Nr.", it could not be printed, and one
// long rail at the scale of the tallest part stretched the strip of diagrams far beyond the dialog. Known answers on an
// invented shelf "Musterregal": two sides screwed to a bottom, and a long rail with a hole.
//  - the groups are the drilled parts in list order, each with its holes;
//  - the print has one head per drilled part with its number of holes, every hole once, the notes, and the release mark;
//  - the set holds the print beside the CSV;
//  - the diagrams' one scale keeps the tallest at most 120 px high and the widest at most 360 px wide.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { app, translator } from '../../scripts/lib/app.mjs'

const { drillingGroups, drillingListPrintHtml, diagramScale, DIAGRAM_HEIGHT_PX, DIAGRAM_WIDTH_PX } = await app('renderer/src/utils/drillingDocument.ts')
const { collectDrillings } = await app('renderer/src/utils/drillings.ts')
const { faceDrawing } = await app('renderer/src/utils/faceDrawing.ts')
const { documentSet, defaultDocumentSettings } = await app('renderer/src/utils/documentSet.ts')
const { translateFrom } = await app('renderer/src/services/contactText.ts')

const t = await translator('de')
const release = { state: 'draft', title: 'Entwurf – nicht freigegeben', changes: [], line: 'Entwurf – nicht freigegeben' }
const board = (id, name, [x, y, z], [w, h, d]) => ({ id, name, width: w, height: h, depth: d, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', color: '#d2b48c' })
const project = {
  id: 'mr', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  assemblies: [{ id: 'r', name: 'Regal', visible: true, boards: [
    board('links', 'Seite links', [0, 0, 0], [18, 700, 300]),
    board('rechts', 'Seite rechts', [582, 0, 0], [18, 700, 300]),
    board('boden', 'Boden', [18, 0, 0], [564, 18, 300])
  ], joints: [
    { id: 'j1', type: 'screw', boardA: 'boden', boardB: 'links', position: { x: 9, y: 9, z: 150 }, fasteners: [{ id: 'f1', type: 'wood_screw', diameter: 4, length: 40, quantity: 2, headType: 'countersunk', material: 'steel' }] },
    { id: 'j2', type: 'screw', boardA: 'boden', boardB: 'rechts', position: { x: 591, y: 9, z: 150 }, fasteners: [{ id: 'f2', type: 'wood_screw', diameter: 4, length: 40, quantity: 2, headType: 'countersunk', material: 'steel' }] }
  ] }]
}

test('grouped by part, every hole once, printable with its mark', () => {
  const plan = collectDrillings(project)
  const groups = drillingGroups(project, plan)
  assert.ok(groups.length >= 2, groups.map((g) => g.part.name).join(', '))
  const holes = groups.reduce((n, g) => n + g.holes.length, 0)
  assert.equal(holes, [...plan.byBoard.values()].reduce((n, l) => n + l.length, 0))
  const html = drillingListPrintHtml(project, plan, { t, lang: 'de', release })
  assert.equal((html.match(/<h2 data-drilling-part>/g) ?? []).length, groups.length)
  for (const g of groups) assert.ok(html.includes(`${g.holes.length === 1 ? '1 Loch' : `${g.holes.length} Löcher`}`), g.part.name)
  assert.equal((html.match(/<tbody>/g) ?? []).length, groups.length)
  assert.equal([...html.matchAll(/<tr><td class="n">/g)].length, holes)
  assert.match(html, /<th>Loch<\/th>/, 'the hole column says what it counts; "Nr." is the part label')
  assert.match(html, /Entwurf – nicht freigegeben/)
  const set = documentSet(project, defaultDocumentSettings(project), { t, lang: 'de' }, ['drillingList'])
  assert.deepEqual(set.files.map((f) => f.format).sort(), ['csv', 'html'])
  assert.equal(set.files.find((f) => f.format === 'html').file, 'Musterregal_boring_Entwurf.html')
})

test('one scale for the diagrams, bounded in height and in width', () => {
  const tall = board('a', 'Seite', [0, 0, 0], [18, 2000, 300])
  const long = board('b', 'Latte', [0, 0, 0], [3000, 45, 45])
  const k = diagramScale([tall, long])
  for (const b of [tall, long]) {
    const f = faceDrawing(b)
    assert.ok(f.height * k <= DIAGRAM_HEIGHT_PX + 1e-9 && f.width * k <= DIAGRAM_WIDTH_PX + 1e-9, `${b.name}: ${f.width * k} × ${f.height * k}`)
  }
})
