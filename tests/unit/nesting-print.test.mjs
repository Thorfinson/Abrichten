// The sheet layout prints every sheet at once, and its numbers are figures, not states (decision 0268). Before, its one
// export wrote only the sheet on screen (one of many), there was no print, the yield and the waste stood in the critical
// red, "18.4 %" had a decimal point in German, and the screen showed the draft mark twice (in the dialog's bar and on
// the sheet). Known answers on an invented shelf "Musterregal" whose parts need two sheets:
//  - the print holds every sheet of every group, with the release mark and the sheet size it was laid out on;
//  - the set's nesting document is that print, beside a file per sheet;
//  - the sheet for the screen has no mark of its own, the file and the print have it;
//  - a share reads in the reader's numbers.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { app } from '../../scripts/lib/app.mjs'

const { nestingPrintHtml, documentSet, defaultDocumentSettings } = await app('renderer/src/utils/documentSet.ts')
const { nestingLayout, nestingSheetSvg, percentText } = await app('renderer/src/utils/nestingDocument.ts')
const { DEFAULT_ROWS } = await app('renderer/src/utils/drillings.ts')
const { partLabels } = await app('renderer/src/utils/partLabel.ts')
const { releaseMarkOf } = await app('renderer/src/utils/releaseText.ts')
const { translateFrom } = await app('renderer/src/services/contactText.ts')

const t = translateFrom(JSON.parse(await readFile(new URL('../../src/renderer/src/i18n/de.json', import.meta.url), 'utf8')))
const board = (id, name, y) => ({ id, name, width: 1200, height: 19, depth: 1000, position: { x: 0, y, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', color: '#d2b48c' })
const project = {
  id: 'mr', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  workshopSettings: { sheetWidthMm: 2500, sheetHeightMm: 1250 },
  assemblies: [{ id: 'r', name: 'Regal', visible: true, joints: [], boards: [board('a', 'Boden 1', 0), board('b', 'Boden 2', 40), board('c', 'Boden 3', 80), board('d', 'Boden 4', 120), board('e', 'Boden 5', 160)] }]
}
const release = releaseMarkOf(project, t, 'de')

test('the print holds every sheet, with the mark and the sheet it was laid out on', () => {
  const result = nestingLayout(project, { widthMm: 2500, heightMm: 1250, kerfMm: 3 })
  assert.ok(result.totalSheets >= 2, `two sheets at least, ${result.totalSheets}`)
  const html = nestingPrintHtml(project, { t, lang: 'de', release, date: new Date('2026-01-02T12:00:00'), rows: { ...DEFAULT_ROWS } })
  assert.equal((html.match(/data-nesting-sheet/g) ?? []).length, result.totalSheets)
  assert.match(html, /Platte 2500 × 1250 mm, Schnittfuge 3 mm/)
  assert.match(html, /Entwurf – nicht freigegeben/)
  // the set's nesting document is the same print, beside a file per sheet
  const set = documentSet(project, defaultDocumentSettings(project), { t, lang: 'de' }, ['nesting'])
  const prints = set.files.filter((f) => f.format === 'html')
  assert.equal(prints.length, 1)
  assert.equal(prints[0].file, 'Musterregal_nesting_Entwurf.html')
  assert.equal((prints[0].content.match(/data-nesting-sheet/g) ?? []).length, result.totalSheets)
  assert.equal(set.files.filter((f) => f.format === 'svg').length, result.totalSheets)
})

test('the sheet on the screen has no mark of its own; the file has it', () => {
  const g = nestingLayout(project, { widthMm: 2500, heightMm: 1250, kerfMm: 3 }).groups[0]
  const labels = partLabels(project.assemblies)
  assert.match(nestingSheetSvg(g, 0, labels, t, release), /Entwurf – nicht freigegeben/)
  assert.doesNotMatch(nestingSheetSvg(g, 0, labels, t, release, false), /Entwurf – nicht freigegeben/)
})

test('a share in the reader\'s numbers', () => {
  assert.equal(percentText(0.184, 'de', 1), '18,4 %')
  assert.equal(percentText(0.184, 'en', 1), '18.4 %')
  assert.equal(percentText(0.5, 'de', 0), '50 %')
})
