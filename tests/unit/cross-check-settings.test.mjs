// The cross-checks check what is printed (decision 0330). utils/outputCrossCheck made the sheet layout, the bar plan
// and the order list with the panels' start values, while the outputs are printed with the project's own workshop
// settings (decisions 0265, 0320): a project tuned to another sheet was checked on a sheet nobody prints. Now:
//  - without settings given, the outputs are made with the project's workshop settings, and the report keeps them;
//  - a builder that falls back to its start values is found on a project with its own sheet (it was not before);
//  - the settings are named in the words of the workshop settings' line;
//  - a run still being worked out is "pending" in every row and counts nothing, a failed one is "unknown": never "the same";
//  - one list of the checks, in the report's order.
// An invented shelf unit, "Musterregal".
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { app, translator } from '../../scripts/lib/app.mjs'

const { validateProject } = await app('renderer/src/utils/validateProject.ts')
const { crossCheckOutputs, crossCheckSettingsOf, crossCheckSettingsText, crossCheckRows, crossCheckCounts, crossCheckLines, CROSS_CHECKS, DEFAULT_CROSS_CHECK_SETTINGS } =
  await app('renderer/src/utils/outputCrossCheck.ts')
const { orderList, orderSettingsOf } = await app('renderer/src/utils/orderList.ts')
const { nestingLayout } = await app('renderer/src/utils/nestingDocument.ts')
const { barPlan } = await app('renderer/src/utils/barPlanDocument.ts')
const { workshopOf, WORKSHOP_DEFAULTS } = await app('renderer/src/utils/workshopSettings.ts')
const t = await translator('de')
const en = await translator('en')

const board = (id, name, w, h, d, pos, extra = {}) => ({ id, name, width: w, height: h, depth: d, position: { x: pos[0], y: pos[1], z: pos[2] }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', color: '#d2b48c', ...extra })
/** Six shelves of 1200 × 400 and a batten: one sheet at the start values, several on a small sheet */
const musterregal = (workshopSettings) => validateProject({
  id: 'mr', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  ...(workshopSettings ? { workshopSettings } : {}),
  assemblies: [{ id: 'regal', name: 'Regal', shortName: 'Regal', visible: true, joints: [], boards: [
    ...Array.from({ length: 6 }, (_, i) => board(`b${i + 1}`, `Musterboden ${i + 1}`, 1200, 19, 400, [0, i * 300, 0])),
    board('le', 'Musterleiste', 1200, 40, 60, [0, 1900, 0], { materialId: 'fichte' })
  ] }]
})
const SMALL = { sheetWidthMm: 1250, sheetHeightMm: 850, sheetKerfMm: 4, barStockMm: 2500, barKerfMm: 3, barTrimMm: 20 }

test('without settings given, the outputs are made with the project\'s workshop settings', () => {
  const p = musterregal(SMALL)
  const seen = {}
  const report = crossCheckOutputs(p, t, 'de', undefined, {
    nestingLayout: (project, settings) => { seen.nesting = settings; return nestingLayout(project, settings) },
    orderList: (project, settings, lang) => { seen.order = settings; return orderList(project, settings, lang) },
    // the bar plan has its own builder (decision 0383): it is the one that takes the bars
    barPlan: (project, bars, tt) => { seen.bars = bars; return barPlan(project, bars, tt) }
  })
  const { sheet, bars } = workshopOf(p)
  assert.deepEqual(seen.nesting, { widthMm: 1250, heightMm: 850, kerfMm: 4, allowRotation: sheet.allowRotation, grain: sheet.grain }, 'the sheet layout')
  assert.deepEqual(seen.bars, { stockMm: 2500, kerfMm: 3, trimMm: 20 }, 'the bar plan')
  assert.deepEqual(seen.bars, bars)
  assert.deepEqual(seen.order, orderSettingsOf(p), 'the order list')
  // the report keeps what it compared at, and that is not the start values
  assert.deepEqual(report.settings, crossCheckSettingsOf(p))
  assert.equal(report.settings.order.sheetWidthMm, 1250)
  assert.notDeepEqual(report.settings.order, DEFAULT_CROSS_CHECK_SETTINGS.order)
  assert.equal(report.differences, 0, 'the app\'s own outputs agree on the project\'s sheet too')
})

test('a project that keeps the start values is checked at them, as before', () => {
  const p = musterregal()
  const report = crossCheckOutputs(p, t, 'de')
  assert.deepEqual(report.settings, DEFAULT_CROSS_CHECK_SETTINGS)
  assert.equal(report.settings.order.sheetWidthMm, WORKSHOP_DEFAULTS.sheetWidthMm)
  assert.equal(report.differences, 0)
  // settings a caller names are still taken
  const given = { ...DEFAULT_CROSS_CHECK_SETTINGS, order: { ...DEFAULT_CROSS_CHECK_SETTINGS.order, sheetWidthMm: 1250, sheetHeightMm: 850 } }
  assert.equal(crossCheckOutputs(musterregal(SMALL), t, 'de', given).settings, given)
})

test('an order list that falls back to its start values is found on a project with its own sheet', () => {
  // the drift the old check could not see: one output laid out on the start sheet, the others on the project's
  const drifting = (project, _settings, lang) => orderList(project, DEFAULT_CROSS_CHECK_SETTINGS.order, lang)
  const p = musterregal(SMALL)
  const report = crossCheckOutputs(p, t, 'de', undefined, { orderList: drifting })
  const sheets = report.checks.find((c) => c.id === 'sheets')
  assert.ok(sheets.differences.length > 0, 'the sheets per material differ: the layout on 1250 × 850, the order on 2800 × 2070')
  assert.equal(sheets.differences[0].what, 'count')
  assert.ok(Number(sheets.differences[0].expected) > Number(sheets.differences[0].found), 'more small sheets than large ones')
  // at the start values the same stand-in agrees with the others: this is why the check has to follow the project
  assert.equal(crossCheckOutputs(p, t, 'de', DEFAULT_CROSS_CHECK_SETTINGS, { orderList: drifting }).differences, 0)
})

test('the settings compared at are named in the words of the workshop settings\' line', () => {
  const text = crossCheckSettingsText(crossCheckSettingsOf(musterregal(SMALL)), t, 'de')
  assert.equal(text, 'Platte 1250 × 850 mm · Schnittfuge 4 mm · Stange 2500 mm · Schnittfuge 3 mm · je Ende 20 mm')
  assert.match(crossCheckSettingsText(crossCheckSettingsOf(musterregal()), en, 'en'), /^Sheet 2800 × 2070 mm · kerf 3 mm · Bar 4000 mm/)
})

test('one list of the checks, in the report\'s order', () => {
  const report = crossCheckOutputs(musterregal(), t, 'de')
  assert.deepEqual(report.checks.map(({ id, a, b }) => ({ id, a, b })), CROSS_CHECKS.map(({ id, a, b }) => ({ id, a, b })))
  assert.equal(new Set(CROSS_CHECKS.map((c) => c.id)).size, CROSS_CHECKS.length)
})

test('a run being worked out is "pending" in every row and counts nothing — never "the same"', () => {
  const report = crossCheckOutputs(musterregal(), t, 'de')
  // the result of the version before is at hand, and still no row says it
  const pending = crossCheckRows(report, true)
  assert.equal(pending.length, CROSS_CHECKS.length)
  assert.ok(pending.every((r) => r.state === 'pending' && r.compared === null && r.check === null))
  assert.equal(crossCheckCounts(report, true), null, 'a count still being worked out is no 0')
  assert.equal(crossCheckCounts(null, true), null)
  // the finished run
  const rows = crossCheckRows(report, false)
  assert.ok(rows.every((r) => r.state === 'same' && r.compared === report.checks.find((c) => c.id === r.id).compared))
  assert.deepEqual(crossCheckCounts(report, false), { ok: CROSS_CHECKS.length, differs: 0, unknown: 0 })
})

test('a check that failed, or that a report does not hold, is not known', () => {
  assert.ok(crossCheckRows(null, false).every((r) => r.state === 'unknown' && r.compared === null))
  assert.deepEqual(crossCheckCounts(null, false), { ok: 0, differs: 0, unknown: CROSS_CHECKS.length })
  const report = crossCheckOutputs(musterregal(), t, 'de')
  const partial = { ...report, checks: report.checks.filter((c) => c.id !== 'dxfParts') }
  const rows = crossCheckRows(partial, false)
  assert.equal(rows.find((r) => r.id === 'dxfParts').state, 'unknown')
  assert.equal(crossCheckCounts(partial, false).unknown, 1)
  // a difference is a difference, with its check for the words
  const differing = { ...report, differences: 1, checks: report.checks.map((c) => (c.id === 'parts' ? { ...c, differences: [{ what: 'missing', part: 'Regal 1 Musterboden 1' }] } : c)) }
  const row = crossCheckRows(differing, false).find((r) => r.id === 'parts')
  assert.equal(row.state, 'differs')
  assert.equal(row.check.differences.length, 1)
  assert.deepEqual(crossCheckCounts(differing, false), { ok: CROSS_CHECKS.length - 1, differs: 1, unknown: 0 })
})

test('the window: the dialog and the column read one run, name the settings, and show a table', async () => {
  const src = (rel) => readFile(new URL(`../../src/renderer/src/${rel}`, import.meta.url), 'utf8')
  const dialog = await src('components/onboarding/FileChecksDialog.tsx')
  assert.doesNotMatch(dialog, /DEFAULT_CROSS_CHECK_SETTINGS/, 'the dialog no longer names the start values')
  assert.match(dialog, /useCrossCheckRun\(open === 'cross'\)/)
  assert.match(dialog, /crossCheckSettingsText\(/)
  assert.match(dialog, /crossCheckRows\(report, cross\.pending\)/)
  assert.match(dialog, /<table[^>]*data-testid="file-checks-table"/)
  const column = await src('components/manufacturing/ManufacturingWorkspace.tsx')
  assert.match(column, /useCrossCheckRun\(shown\)/)
  assert.match(column, /crossCheckSettingsText\(/)
  assert.match(column, /crossCheckCounts\(/)
  const run = await src('components/manufacturing/crossCheckRun.ts')
  assert.match(run, /pending: true/, 'until the run for the project as it is now is there')
  // the text of the report is still what "Copy" gives and a script prints
  assert.equal(crossCheckLines(crossCheckOutputs(musterregal(), t, 'de'), t).length, CROSS_CHECKS.length)
})

test('the differences are counted in words that take the plural, never "(e)" or "(s)"', () => {
  const report = crossCheckOutputs(musterregal(), t, 'de')
  const one = [{ what: 'missing', part: 'Regal 1 Musterboden 1' }]
  const differing = (n) => ({ ...report, differences: n, checks: report.checks.map((c) => (c.id === 'parts' ? { ...c, differences: Array(n).fill(one[0]) } : c)) })
  assert.equal(crossCheckLines(differing(1), t)[0], 'Zuschnittliste und Plattenzuschnitt, jedes gesägte Teil einmal, im Zuschnittmaß: 1 Unterschied')
  assert.equal(crossCheckLines(differing(2), t)[0], 'Zuschnittliste und Plattenzuschnitt, jedes gesägte Teil einmal, im Zuschnittmaß: 2 Unterschiede')
  assert.match(crossCheckLines(differing(1), en)[0], /: 1 difference$/)
  assert.match(crossCheckLines(differing(3), en)[0], /: 3 differences$/)
  // the dialog's summary and a check's result, the same way
  assert.equal(t('crossCheck.differences', { count: 1 }), '1 Unterschied zwischen den Ausgaben.')
  assert.equal(t('crossCheck.differences', { count: 4 }), '4 Unterschiede zwischen den Ausgaben.')
  assert.equal(t('crossCheck.result.differs', { count: 1 }), '1 Unterschied')
  assert.equal(en('crossCheck.result.differs', { count: 2 }), '2 differences')
  // a check that agrees still says how many it compared
  assert.match(crossCheckLines(report, t)[0], /: gleich \(7 geprüft\)$/)
})
