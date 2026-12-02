// The bar plan is a workshop output of its own (decision 0383). It hung under the cut list as that panel's fourth
// list; now it has its own builder (utils/barPlanDocument), its own panel with the bar settings, its own print and CSV,
// and its place in the manufacturing workspace's column, the panel hub and the command palette. Known answers on an
// invented frame "Mustergestell" of battens with one board:
//  - the plan holds every sawn part that counts and is cut from bar stock, each piece with its part's id and label;
//    an unticked assembly is out and said; the bars are what the settings say;
//  - the CSV says the plan's name, the bars it was made for, each section with a row per bar, the parts longer than a
//    bar and the release mark; the print is the workshop binder's bar plan section printed alone;
//  - the set of documents holds the plan as two files, the CSV and the print, under the name it always had;
//  - the binder's section is made by the same builder: it names a piece by its long point, as the plan does;
//  - the cut list holds no bar plan: its builder takes no bars, its print and its CSV name none;
//  - the cross-checks read the plan from its own builder: one that drifts is named;
//  - the window: the panel takes the one frame and edits the bars, its rows name their parts, the column lists it right
//    after the cut list, the hub and the palette open it, and the sheet layout edits the sheet only.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { app, translator } from '../../scripts/lib/app.mjs'
import { srcPath } from './src-paths.mjs'

const mem = new Map([['abrichten-welcomed', '1']])
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) }
})
const { validateProject } = await app('renderer/src/utils/validateProject.ts')
const { barPlan, barPlanCsv, barPlanFileName, barPartIds, barSettingsLine, barPieceName } = await app('renderer/src/utils/barPlanDocument.ts')
const { cutList, cutListCsv, cutListPrintHtml, DEFAULT_CUT_LIST_VIEW } = await app('renderer/src/utils/cutListDocument.ts')
const { DEFAULT_BAR_SETTINGS } = await app('renderer/src/utils/barCutting.ts')
const { DOCUMENT_KINDS, barPlanPrintHtml, defaultDocumentSettings, documentSet, dayDate } = await app('renderer/src/utils/documentSet.ts')
const { binderHtml, DEFAULT_SECTIONS } = await app('renderer/src/utils/binder.ts')
const { binderOptions } = await app('renderer/src/utils/documentSet.ts')
const { crossCheckOutputs, CROSS_CHECKS } = await app('renderer/src/utils/outputCrossCheck.ts')
const { orderList, orderSettingsOf } = await app('renderer/src/utils/orderList.ts')
const { releaseMarkOf } = await app('renderer/src/utils/releaseText.ts')
const { workshopOf } = await app('renderer/src/utils/workshopSettings.ts')
const { DEFAULT_ROWS } = await app('renderer/src/utils/drillings.ts')
const { OUTPUT_FLAGS } = await app('renderer/src/store/useUIStore.ts')
const { HUB_GROUPS } = await app('renderer/src/components/layout/panelHubItems.ts')
const { outputKinds } = await app('renderer/src/components/manufacturing/workshopKinds.ts')
const { WORKSHOP_OUTPUTS, outputNameKey } = await app('renderer/src/components/manufacturing/workshopOutputs.ts')
const de = await translator('de')
const en = await translator('en')

const ROOT = srcPath('../../src/renderer/src/', import.meta.url)
const read = (rel) => readFile(join(ROOT, rel), 'utf8')

const board = (id, name, w, h, d, pos, extra = {}) => ({ id, name, width: w, height: h, depth: d, position: { x: pos[0], y: pos[1], z: pos[2] }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'fichte', color: '#f5deb3', ...extra })
/** An invented frame: two posts, three rails of two sections, a strut sawn at an angle, a shelf of chipboard, an
 *  appliance, and an unticked variant with a batten of its own */
const mustergestell = (extra = {}) => validateProject({
  id: 'mg', name: 'Mustergestell', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  assemblies: [
    { id: 'g', name: 'Gestell', shortName: 'Gestell', visible: true, joints: [], boards: [
      board('pl', 'Pfosten links', 60, 2000, 40, [0, 0, 0]),
      board('pr', 'Pfosten rechts', 60, 2000, 40, [1500, 0, 0]),
      board('ro', 'Riegel oben', 1440, 60, 40, [60, 1940, 0]),
      board('ru', 'Riegel unten', 1440, 60, 40, [60, 0, 0]),
      board('la', 'Latte', 1440, 30, 50, [60, 900, 0]),
      board('st', 'Strebe', 800, 60, 40, [60, 400, 0], { endCuts: [{ end: 'max', across: 'width', cuts: [{ angle: 45, long: 'max' }] }] }),
      board('bo', 'Musterboden', 1440, 19, 300, [60, 1000, 0], { materialId: 'spanplatte' }),
      board('ge', 'Mustergerät', 560, 700, 380, [1700, 0, 0], { role: 'appliance', materialId: 'stahl' })
    ] },
    { id: 'v', name: 'Variante', shortName: 'Var', visible: false, joints: [], boards: [board('vl', 'Variantenlatte', 3000, 60, 40, [0, 0, 600])] }
  ],
  ...extra
})

test('the plan holds the bar stock of the parts that count, each piece with its part', () => {
  const p = mustergestell()
  const plan = barPlan(p, workshopOf(p).bars, de)
  assert.deepEqual(plan.bars, DEFAULT_BAR_SETTINGS)
  // two sections of spruce: 60 × 40 with two posts, two rails and the strut, 50 × 30 with the batten
  assert.deepEqual(plan.groups.map((g) => [g.materialId, g.width, g.thickness, g.count, g.bars.length, g.tooLong.length]), [['fichte', 60, 40, 5, 3, 0], ['fichte', 50, 30, 1, 1, 0]])
  assert.equal(plan.pieces, 6)
  const first = plan.groups[0].bars[0]
  // longest first on a 4 m bar (3980 usable): a second post does not fit beside the first (2000 + 5 + 2000), a rail does
  assert.deepEqual(first.pieces.map((x) => [x.id, x.labels[0], x.length]), [['pl', 'Gestell 1', 2000], ['ro', 'Gestell 3', 1440]])
  assert.deepEqual(barPartIds(first), ['pl', 'ro'], 'a bar names the parts of its pieces, for its row in the window')
  // neither the sheet part nor the appliance nor the unticked variant is in it
  const ids = plan.groups.flatMap((g) => [...g.bars.flatMap((b) => b.pieces), ...g.tooLong]).map((x) => x.id).sort()
  assert.deepEqual(ids, ['la', 'pl', 'pr', 'ro', 'ru', 'st'])
  assert.equal(plan.hiddenCount, 1)
  assert.deepEqual(plan.scopeNotes, ['1 ausgeblendete Baugruppe nicht enthalten'])
  // a piece whose ends are sawn at an angle says what its length is
  assert.equal(barPieceName(plan.groups[0].bars.flatMap((b) => b.pieces).find((x) => x.id === 'st')), 'Gestell 6 Strebe (Spitzmaß)')
  assert.equal(barPieceName({ name: 'Latte', labels: [''] }), 'Latte', 'a piece without a label is its name')
})

test('the bars are what the settings say: a shorter bar needs more of them, and a part longer than a bar is on none', () => {
  const p = mustergestell({ workshopSettings: { barStockMm: 1500, barKerfMm: 4, barTrimMm: 5 } })
  const plan = barPlan(p, workshopOf(p).bars, de)
  assert.deepEqual(plan.bars, { stockMm: 1500, kerfMm: 4, trimMm: 5 })
  const [wide] = plan.groups
  assert.deepEqual(wide.tooLong.map((x) => x.id), ['pl', 'pr'], 'the posts are longer than a bar of 1500 mm')
  assert.equal(wide.bars.length, 3, 'two rails and the strut, a bar each')
  assert.equal(barSettingsLine(plan.bars, de), 'Stangenlänge 1500 mm · Schnittfuge 4 mm · Kappzugabe je Ende 5 mm')
  assert.equal(barSettingsLine(plan.bars, en), 'Bar length 1500 mm · Kerf 4 mm · Trim per end 5 mm')
})

test('the CSV: the plan\'s name, its bars, a row per bar, what is longer than a bar, what is left out, the release mark', () => {
  const p = mustergestell({ workshopSettings: { barStockMm: 1500 } })
  const release = releaseMarkOf(p, de, 'de')
  const plan = barPlan(p, workshopOf(p).bars, de)
  const lines = barPlanCsv(p, plan, { t: de, lang: 'de', release, csvDelimiter: ';' }).split('\n')
  assert.deepEqual(lines.slice(0, 5), [
    '"Stangenplan"',
    '"Stangenlänge 1500 mm · Schnittfuge 5 mm · Kappzugabe je Ende 10 mm"',
    '',
    '"Fichte 60 × 40 mm";"5 Stück, 7,68 m · 3 Stangen à 1,5 m"',
    '"Stange";"Stücke (mm)";"Rest (mm)";"Teile"'
  ])
  assert.ok(lines.includes('1;"1440";"35";"Gestell 3 Riegel oben"'), lines.join('\n'))
  assert.ok(lines.includes('3;"800";"675";"Gestell 6 Strebe (Spitzmaß)"'))
  assert.ok(lines.includes('"Länger als eine Stange: Gestell 1 Pfosten links (2000 mm), Gestell 2 Pfosten rechts (2000 mm)"'))
  assert.ok(lines.includes('"1 ausgeblendete Baugruppe nicht enthalten"'))
  assert.equal(lines.at(-1), '"Entwurf – nicht freigegeben"')
  // another delimiter, and a plan without bar stock says so instead of being an empty file
  assert.match(barPlanCsv(p, plan, { t: de, lang: 'de', release, csvDelimiter: ',' }), /"Stange","Stücke \(mm\)","Rest \(mm\)","Teile"/)
  const none = validateProject({ ...structuredClone(p), assemblies: [{ ...p.assemblies[0], boards: p.assemblies[0].boards.filter((b) => b.id === 'bo') }] })
  assert.deepEqual(barPlanCsv(none, barPlan(none, DEFAULT_BAR_SETTINGS, de), { t: de, lang: 'de', release, csvDelimiter: ';' }).split('\n').slice(0, 4),
    ['"Stangenplan"', '"Stangenlänge 4000 mm · Schnittfuge 5 mm · Kappzugabe je Ende 10 mm"', '', '"Keine Teile aus Stangenware."'])
  assert.equal(barPlanFileName(p, 'csv', { t: de, release }), 'Mustergestell_bar_plan_Entwurf.csv')
  assert.equal(barPlanFileName(p, 'html', { t: de, release }), 'Mustergestell_bar_plan_Entwurf.html')
})

test('the print is the binder\'s bar plan section printed alone, and holds what the CSV holds', () => {
  const p = mustergestell()
  const release = releaseMarkOf(p, de, 'de')
  const date = dayDate('2026-01-02')
  const print = barPlanPrintHtml(p, { t: de, lang: 'de', release, date, rows: DEFAULT_ROWS })
  const w = workshopOf(p)
  const alone = binderHtml(p, binderOptions(p, { sections: ['bars'], date, sheet: w.sheet, bars: w.bars, rows: DEFAULT_ROWS, planSections: [], revision: '' }, de, 'de'), { t: de, lang: 'de', release })
  assert.equal(print, alone)
  assert.match(print, /<h1>Stangenplan<\/h1>/)
  assert.match(print, /<p>Stangenlänge 4000 mm · Schnittfuge 5 mm · Kappzugabe je Ende 10 mm<\/p>/)
  assert.equal((print.match(/data-bar-group/g) ?? []).length, 2)
  // every bar of the CSV is a row of the print, with the same pieces and the same rest
  const plan = barPlan(p, w.bars, de)
  for (const g of plan.groups) for (const b of g.bars) {
    assert.ok(print.includes(`${b.pieces.map((x) => x.length).join(' + ')}<br><small>${b.pieces.map(barPieceName).join(' · ')}</small></td><td class="n">${b.restMm}</td>`), b.pieces.map((x) => x.name).join(', '))
  }
  assert.match(print, /Gestell 6 Strebe \(Spitzmaß\)/, 'the piece by its long point, as the plan names it')
  // other bars when a script names them
  assert.match(barPlanPrintHtml(p, { t: de, lang: 'de', release, date, rows: DEFAULT_ROWS, bars: { stockMm: 3000, kerfMm: 5, trimMm: 10 } }), /Stangenlänge 3000 mm/)
  // and the whole binder's section is the same section
  const whole = binderHtml(p, binderOptions(p, { sections: DEFAULT_SECTIONS, date, sheet: w.sheet, bars: w.bars, rows: DEFAULT_ROWS, planSections: [], revision: '' }, de, 'de'), { t: de, lang: 'de', release })
  assert.match(whole, /Gestell 6 Strebe \(Spitzmaß\)/)
})

test('the set of documents holds the bar plan as its CSV and its print', () => {
  const p = mustergestell()
  assert.ok(DOCUMENT_KINDS.includes('barPlan'))
  const settings = defaultDocumentSettings(p)
  const set = documentSet(p, settings, { t: de, lang: 'de' }, ['barPlan'])
  assert.deepEqual(set.files.map((f) => [f.file, f.document, f.format]), [
    ['Mustergestell_bar_plan_Entwurf.csv', 'barPlan', 'csv'], ['Mustergestell_bar_plan_Entwurf.html', 'barPlan', 'html']])
  const release = releaseMarkOf(p, de, 'de')
  assert.equal(set.files[0].content, barPlanCsv(p, barPlan(p, settings.bars, de), { t: de, lang: 'de', release, csvDelimiter: ';' }))
  assert.equal(set.files[1].content, barPlanPrintHtml(p, { t: de, lang: 'de', release, date: dayDate(settings.date), rows: settings.rows, bars: settings.bars }))
})

test('the cut list holds no bar plan: its builder takes no bars, and its print and CSV name none', () => {
  const p = mustergestell()
  const list = cutList(p, DEFAULT_CUT_LIST_VIEW, de, 'de')
  assert.equal('barGroups' in list, false)
  assert.equal('bars' in list, false)
  assert.equal(list.rawRows.length, 7, 'the sawn parts, the battens among them')
  const ctx = { t: de, lang: 'de', release: releaseMarkOf(p, de, 'de'), csvDelimiter: ';' }
  for (const doc of [cutListCsv(p, list, ctx), cutListPrintHtml(p, list, ctx)]) {
    assert.doesNotMatch(doc, /Stangenplan|Stangenlänge|Kappzugabe|Rest \(mm\)/)
    assert.match(doc, /Riegel oben/)
  }
})

test('the cross-checks read the bar plan from its own builder, at the project\'s bars; one that drifts is named', () => {
  const p = mustergestell({ workshopSettings: { barStockMm: 3000 } })
  assert.deepEqual(CROSS_CHECKS.filter((c) => c.a === 'barPlan' || c.b === 'barPlan').map((c) => [c.id, c.a, c.b]), [['bars', 'barPlan', 'orderList'], ['barParts', 'nesting', 'barPlan']])
  const seen = {}
  const report = crossCheckOutputs(p, de, 'de', undefined, { barPlan: (project, bars, t) => { seen.bars = bars; return barPlan(project, bars, t) } })
  assert.deepEqual(seen.bars, { stockMm: 3000, kerfMm: 5, trimMm: 10 })
  const by = Object.fromEntries(report.checks.map((c) => [c.id, c]))
  assert.deepEqual([by.bars.compared, by.bars.differences.length], [2, 0])
  assert.deepEqual([by.barParts.compared, by.barParts.differences.length], [6, 0])
  // the order list plans the same bars
  const ordered = orderList(p, orderSettingsOf(p), 'de').lines.filter((l) => l.group === 'bar')
  assert.deepEqual(ordered.map((l) => l.qty).sort(), barPlan(p, workshopOf(p).bars, de).groups.map((g) => g.bars.length).sort())
  // a plan that lost a bar and a piece: both checks name it
  const drifted = crossCheckOutputs(p, de, 'de', undefined, { barPlan: (project, bars, t) => {
    const plan = barPlan(project, bars, t)
    return { ...plan, groups: plan.groups.map((g, i) => (i === 0 ? { ...g, bars: g.bars.slice(1) } : g)) }
  } })
  const bad = Object.fromEntries(drifted.checks.map((c) => [c.id, c.differences]))
  assert.equal(bad.bars.length, 1)
  assert.equal(bad.bars[0].what, 'count')
  assert.ok(bad.barParts.length >= 1 && bad.barParts.every((d) => d.what === 'missing'), JSON.stringify(bad.barParts))
})

test('the window: a panel of its own in the one frame, with the bars; listed after the cut list; opened from the hub and the palette', async () => {
  const panel = await read('components/panels/BarPlanPanel.tsx')
  assert.equal((panel.match(/<OutputFrame\b/g) ?? []).length, 1)
  assert.match(panel, /title=\{t\('cutting\.barPlan'\)\}/)
  assert.match(panel, /<OutputReleaseMark mark=\{release\} \/>/)
  assert.match(panel, /<WorkshopSettingsFields show="bars" \/>/, 'the bars are edited where the plan is read')
  assert.match(panel, /barPlan\(project, workshopOf\(project\)\.bars, ot, printTextsOf\(project, lang\)\)/, 'the plan is the builder\'s, at the project\'s bars, in the outputs\' language (spec 13)')
  assert.match(panel, /barPlanCsv\(project, plan,/)
  assert.match(panel, /barPlanPrintHtml\(project,/)
  assert.match(panel, /data-testid="bar-row" data-part-id=\{barPartIds\(b\)\.join\(' '\) \|\| undefined\}/, 'a bar\'s row names its parts')
  // the cut list's panel no longer draws it, and the old section is gone
  const cut = await read('components/panels/CuttingList.tsx')
  assert.doesNotMatch(cut, /BarCutPlan|barGroups|bar-plan|WorkshopSettingsLine/)
  await assert.rejects(read('components/panels/BarCutPlan.tsx'))
  // the sheet layout edits the sheet only
  assert.match(await read('components/panels/NestingPanel.tsx'), /<WorkshopSettingsFields show="sheet" /)
  const fields = await read('components/panels/WorkshopSettingsFields.tsx')
  assert.match(fields, /show === 'sheet' && <fieldset/)
  assert.match(fields, /show === 'bars' && <fieldset/)
  assert.match(fields, /testId: 'workshop-change', open: \(\) => ui\(\)\.setShowNestingPanel\(true\)/, 'the sheet\'s "change" opens the sheet layout')
  assert.match(fields, /testId: 'workshop-change-bars', open: \(\) => ui\(\)\.setShowBarPlanPanel\(true\)/, 'the bars\' "change" opens the bar plan')
  // one of the outputs, right after the cut list: in the store, and in the one list of the outputs, which the
  // column, the hub and the palette read (decision 0388, workshop-outputs.test.mjs)
  assert.equal(OUTPUT_FLAGS[OUTPUT_FLAGS.indexOf('showCuttingList') + 1], 'showBarPlanPanel')
  assert.deepEqual(WORKSHOP_OUTPUTS.map((o) => o.id), ['cutList', 'barPlan', 'nesting', 'drilling', 'drawings', 'dxf', 'order', 'binder', 'planSet', 'keyDims'])
  const listed = WORKSHOP_OUTPUTS.find((o) => o.id === 'barPlan')
  assert.equal(listed.icon, 'bars')
  assert.deepEqual(listed.panel, { flag: 'showBarPlanPanel', setter: 'setShowBarPlanPanel', titleIn: 'components/panels/BarPlanPanel.tsx' })
  assert.match(await read('components/manufacturing/ManufacturingWorkspace.tsx'), /const outputs = WORKSHOP_OUTPUTS\.map\(/)
  assert.deepEqual(outputKinds('barPlan'), [], 'no check\'s findings concern the bar plan alone')
  const menu = HUB_GROUPS.find((g) => g.id === 'outputs').items
  assert.equal(menu[menu.findIndex((i) => i.id === 'cutList') + 1].id, 'barPlan')
  assert.deepEqual(menu.find((i) => i.id === 'barPlan').action, { kind: 'panel', setter: 'setShowBarPlanPanel' })
  assert.match(await read('components/layout/CommandPalette.tsx'), /\.\.\.PANEL_OUTPUTS\.map\(\(o\): Command => \(\{ id: o\.id, category: 'outputs',/)
  assert.match(await read('App.tsx'), /<BarPlanPanel \/>/)
  // the column names each output by one thing, the title of its document (workshopOutputs, decision 0387)
  assert.equal(outputNameKey('cutList'), 'cutting.title')
  assert.equal(de(outputNameKey('cutList')), 'Zuschnittliste')
  assert.equal(outputNameKey('barPlan'), 'cutting.barPlan')
  assert.equal(de(outputNameKey('barPlan')), 'Stangenplan')
  assert.equal(en(outputNameKey('barPlan')), 'Bar plan')
})
