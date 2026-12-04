// A list is the same list in both languages (spec 13, decision 0425): the workshop lists — the cut list, the bar plan,
// the sheet layout, the drilling list, the order list — say every text a person wrote in the output's language,
// through a print's resolver (utils/textMarks printTextsOf), and are the same lists in German and in English. Known
// answers on an invented shelf "Musterregal", its texts written in German, most of them with English beside them,
// one name only in German, one English name a script wrote and no person read:
//  - the same rows, groups, order and counts, the same keys and the same model fingerprint in both languages; the
//    sort by name and the grouping of identical parts read the fields as the file holds them;
//  - a text in its language as it is, one without a text in that language in the other's with its tag ("[DE]"), one
//    no person read with "†"; a part's label in the language (the word follows it, the number stays); a fitting's
//    and a material's name by their two names; the print's head line and foot note, and the CSV's last lines;
//  - the cut list's filter finds a row in either language, says when it found it only in the other, and finds the
//    same rows whichever language the list is in;
//  - the cross-checks of the outputs compare by ids: no difference in either language, nor between outputs printed
//    in different languages;
//  - a project that states no language for its texts: the lists as before, with no head line and no tag.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { app, translator } from '../../scripts/lib/app.mjs'

const { validateProject } = await app('renderer/src/utils/validateProject.ts')
const { textHash } = await app('renderer/src/utils/texts.ts')
const { printTextsOf } = await app('renderer/src/utils/textMarks.ts')
const { cutList, cutListBodyHtml, cutListCsv, cutListPrintHtml, DEFAULT_CUT_LIST_VIEW } = await app('renderer/src/utils/cutListDocument.ts')
const { barPlan, barPlanCsv } = await app('renderer/src/utils/barPlanDocument.ts')
const { nestingLayout, nestingFiles } = await app('renderer/src/utils/nestingDocument.ts')
const { drillingListCsv, drillingListPrintHtml } = await app('renderer/src/utils/drillingDocument.ts')
const { collectDrillings, DEFAULT_ROWS } = await app('renderer/src/utils/drillings.ts')
const { orderList, orderSettingsOf } = await app('renderer/src/utils/orderList.ts')
const { orderFieldsOf, orderListBodyHtml, orderListCsv, orderListPrintHtml } = await app('renderer/src/utils/orderListDocument.ts')
const { crossCheckOutputs } = await app('renderer/src/utils/outputCrossCheck.ts')
const { releaseMarkOf } = await app('renderer/src/utils/releaseText.ts')
const { releaseSnapshot } = await app('renderer/src/utils/release.ts')
const { workshopOf } = await app('renderer/src/utils/workshopSettings.ts')
const T = { de: await translator('de'), en: await translator('en') }

const at = '2026-01-01T00:00:00.000Z'
/** A translation made to the original as it is; `extra`: unread, ahead */
const tr = (text, original, extra = {}) => ({ text, of: textHash(original), ...extra })
const board = (id, name, w, h, d, pos, extra = {}) => ({ id, name, width: w, height: h, depth: d, position: { x: pos[0], y: pos[1], z: pos[2] }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', color: '#d2b48c', ...extra })
const en = (fields) => ({ translations: { en: fields } })

/** "Musterregal": sheet parts, two identical shelves (one with English, one without), a batten on bars, a stone top cut
 *  by the supplier, an appliance, a door with a hinge and an oiled finish, a handle of the project's own with an
 *  accessory, screws */
function musterregal(textLanguage = 'de') {
  return validateProject({
    id: 'mr', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: at, updatedAt: at,
    ...(textLanguage ? { textLanguage } : {}),
    ...en({ name: tr('Sample shelf', 'Musterregal') }),
    customHardware: [{ id: 'griff', name: 'Mustergriff', nameEn: 'Sample handle', category: 'handle', unitPrice: 4,
      accessories: [{ name: 'Schraube M4', quantity: 2 }], ...en({ 'accessories[0].name': tr('Screw M4', 'Schraube M4') }) }],
    assemblies: [{ id: 'regal', name: 'Regal', shortName: 'Regal', visible: true, ...en({ name: tr('Shelf unit', 'Regal'), shortName: tr('Unit', 'Regal') }), boards: [
      board('sl', 'Seite links', 19, 720, 400, [0, 0, 0], { partNo: 1, cutouts: [{ id: 'c1', x: 50, z: 100, width: 60, depth: 60, purpose: 'Kabel' }],
        ...en({ name: tr('Side left', 'Seite links'), 'cutouts[id:c1].purpose': tr('Cable', 'Kabel') }) }),
      // only in German
      board('sr', 'Seite rechts', 19, 720, 400, [581, 0, 0], { partNo: 2 }),
      // a script wrote its English, no person read it
      board('bo', 'Boden', 562, 19, 400, [19, 0, 0], { partNo: 3, ...en({ name: tr('Bottom', 'Boden', { unread: 'script' }) }) }),
      board('tu', 'Tür', 600, 720, 19, [0, 0, 400], { partNo: 4, finish: { kind: 'oiled', note: 'Hartwachsöl' },
        hardware: [{ hardwareId: 'blum-clip-top-110', quantity: 2, edge: 'e3' }, { hardwareId: 'griff', quantity: 1 }],
        ...en({ name: tr('Door', 'Tür'), 'finish.note': tr('hardwax oil', 'Hartwachsöl') }) }),
      board('le', 'Leiste', 1200, 40, 60, [0, 760, 0], { partNo: 5, materialId: 'fichte', ...en({ name: tr('Batten', 'Leiste') }) }),
      board('pl', 'Abdeckplatte', 600, 30, 420, [0, 720, 0], { partNo: 6, materialId: 'granit', ...en({ name: tr('Cover slab', 'Abdeckplatte') }) }),
      board('ge', 'Kühlgerät', 560, 700, 380, [700, 0, 0], { partNo: 7, role: 'appliance', materialId: 'stahl', ...en({ name: tr('Fridge', 'Kühlgerät') }) }),
      // two identical shelves: the same stored words; one has English beside its name and its cut-out's purpose
      board('f1', 'Fachboden', 562, 19, 380, [19, 300, 0], { partNo: 8, cutouts: [{ id: 'v1', x: 200, z: 100, width: 80, depth: 40, purpose: 'Lüftung' }],
        ...en({ name: tr('Shelf board', 'Fachboden'), 'cutouts[id:v1].purpose': tr('Vent', 'Lüftung') }) }),
      board('f2', 'Fachboden', 562, 19, 380, [19, 500, 0], { partNo: 9, cutouts: [{ id: 'v2', x: 200, z: 100, width: 80, depth: 40, purpose: 'Lüftung' }] })
    ], joints: [
      { id: 'j1', type: 'screw', boardA: 'bo', boardB: 'sl', position: { x: 9, y: 9, z: 200 }, fasteners: [{ id: 'f1', type: 'wood_screw', diameter: 4, length: 40, quantity: 3, headType: 'countersunk', material: 'steel' }] },
      { id: 'j2', type: 'screw', boardA: 'bo', boardB: 'sr', position: { x: 590, y: 9, z: 200 }, fasteners: [{ id: 'f2', type: 'wood_screw', diameter: 4, length: 40, quantity: 3, headType: 'countersunk', material: 'steel' }] }
    ] }]
  })
}

const P = musterregal()
const release = (p, lang) => releaseMarkOf(p, T[lang], lang)
const ctx = (p, lang) => ({ t: T[lang], lang, release: release(p, lang), csvDelimiter: ';' })
const list = (p, lang, view = {}) => cutList(p, { ...DEFAULT_CUT_LIST_VIEW, ...view }, T[lang], lang, undefined, printTextsOf(p, lang))
const rowIds = (l) => l.shown.map((r) => r.ids.join('+'))
const rowOf = (l, id) => l.rawRows.find((r) => r.ids.includes(id))
const lines = (csv) => csv.split('\n')
/** A CSV's lines but the ones it says about its texts (a foot note only where a text is marked with "†") */
const rows = (csv) => lines(csv).filter((l) => !/^"?(Texte auf|Texts in|†)/.test(l))

test('the cut list: the same rows, order, groups and counts in both languages; its texts in each', () => {
  const de = list(P, 'de'), enl = list(P, 'en')
  assert.deepEqual(rowIds(enl), rowIds(de), 'the same rows in the same order')
  assert.deepEqual(enl.rawRows.map((r) => r.keys), de.rawRows.map((r) => r.keys), 'the same sort keys, the fields as the file holds them')
  assert.deepEqual([enl.totalPieces, enl.itemRows.length, enl.totalEdgeBandingMm], [de.totalPieces, de.itemRows.length, de.totalEdgeBandingMm])
  // its texts in each language: in step as they are, only German with its tag, not read with "†"
  assert.equal(rowOf(de, 'sl').name, 'Seite links')
  assert.equal(rowOf(enl, 'sl').name, 'Side left')
  assert.equal(rowOf(enl, 'sr').name, 'Seite rechts [DE]')
  assert.equal(rowOf(enl, 'bo').name, 'Bottom†')
  assert.equal(rowOf(de, 'bo').name, 'Boden', 'the German original is read by its writer: no mark in German')
  // the label's word follows the language, the number stays; the assembly's path; a material by its two names
  assert.deepEqual([rowOf(de, 'sl').labels, rowOf(enl, 'sl').labels], [['Regal 1'], ['Unit 1']])
  assert.deepEqual([rowOf(de, 'sl').assemblyName, rowOf(enl, 'sl').assemblyName], ['Regal', 'Shelf unit'])
  assert.notEqual(rowOf(enl, 'sl').material, rowOf(de, 'sl').material, 'a material by its English name in English')
  // a cut-out's purpose and a finish's note in the language
  assert.match(rowOf(de, 'sl').cutLabel, /Kabel/)
  assert.match(rowOf(enl, 'sl').cutLabel, /Cable/)
  assert.match(rowOf(de, 'tu').machLabel, /Hartwachsöl/)
  assert.match(rowOf(enl, 'tu').machLabel, /hardwax oil/)
  // an item in the language, by its id
  assert.deepEqual(enl.itemRows.map((r) => [r.id, r.name]), [['ge', 'Fridge']])
  // counted once per text, over the rows as listed: the head line's numbers
  assert.deepEqual([de.tally.tagged, de.tally.unread], [0, 0])
  assert.ok(enl.tally.tagged >= 2, `${enl.tally.tagged} texts in German in the English list ("Seite rechts", "Fachboden", "Lüftung")`)
  assert.equal(enl.tally.unread, 1)
})

test('the cut list sorted by name and grouped: the fields\' texts decide, the same in both languages', () => {
  for (const view of [{ sortCol: 'name' }, { sortCol: 'name', sortDir: 'desc' }, { sortCol: 'assemblyName' }, { sortCol: 'material' }, { groupIdentical: true }, { groupIdentical: true, sortCol: 'name' }]) {
    assert.deepEqual(rowIds(list(P, 'en', view)), rowIds(list(P, 'de', view)), JSON.stringify(view))
  }
  // the two shelves are one row in both languages, though only one has English words
  const grouped = list(P, 'en', { groupIdentical: true })
  const shelves = grouped.shown.find((r) => r.ids.includes('f1'))
  assert.deepEqual([shelves.ids, shelves.qty], [['f1', 'f2'], 2])
  assert.equal(list(P, 'de', { groupIdentical: true }).shown.length, grouped.shown.length)
})

test('the cut list\'s filter finds a row in either language, and says when it found it in the other', () => {
  const byEnglish = list(P, 'de', { filterText: 'bottom' })
  assert.deepEqual(rowIds(byEnglish), ['bo'])
  assert.equal(byEnglish.shown[0].foundIn, 'en', 'found only in the English words')
  const byGerman = list(P, 'en', { filterText: 'boden' })
  assert.deepEqual(rowIds(byGerman), rowIds(list(P, 'de', { filterText: 'boden' })), 'the same rows whichever language the list is in')
  assert.equal(byGerman.shown.find((r) => r.ids[0] === 'bo').foundIn, 'de')
  assert.equal(byGerman.shown.find((r) => r.ids[0] === 'f2').foundIn, undefined, '"Fachboden" has no English: it stands in German, found in the words shown')
  // a label in either language: "unit 3" and "regal 3" find the same part
  assert.deepEqual(rowIds(list(P, 'de', { filterText: 'unit 3' })), ['bo'])
  assert.deepEqual(rowIds(list(P, 'en', { filterText: 'regal 3' })), ['bo'])
  // the head line counts the rows listed, not the ones the filter hides
  assert.deepEqual([byEnglish.tally.tagged, byEnglish.tally.unread], [0, 0])
  assert.equal(list(P, 'en', { filterText: 'seite rechts' }).tally.tagged, 1)
})

test('the cut list\'s print and CSV: the head line, the tags, "†" and its foot note; the same rows', () => {
  const csvDe = cutListCsv(P, list(P, 'de'), ctx(P, 'de')), csvEn = cutListCsv(P, list(P, 'en'), ctx(P, 'en'))
  assert.equal(rows(csvEn).length, rows(csvDe).length, 'the same lines in both languages')
  assert.equal(lines(csvEn)[0], lines(cutListCsv(P, list(P, 'en'), ctx(P, 'en')))[0], 'the first line stays the columns\' heads')
  assert.match(csvEn, /Seite rechts \[DE\]/)
  assert.match(csvEn, /Bottom†/)
  assert.match(csvEn, /Texts in English · \d+ in the other language \[DE\] · 1 not read by a person \(†\)/)
  assert.match(csvEn, /† Entered by a script or the assistant and not read by a person\./)
  assert.match(csvDe, /Texte auf Deutsch/)
  assert.doesNotMatch(csvDe, /†|\[EN\]|\[DE\]/)
  const html = cutListPrintHtml(P, list(P, 'en'), ctx(P, 'en'))
  assert.match(html, /<h1>Sample shelf — /, 'the project\'s name in the print\'s language')
  assert.match(html, /data-texts-line>Texts in English/)
  assert.match(html, /data-texts-foot>/)
})

test('the release mark and the model\'s fingerprint are the same in both languages', () => {
  assert.equal(release(P, 'en').state, release(P, 'de').state)
  assert.equal(orderList(P, orderSettingsOf(P), 'en').model, orderList(P, orderSettingsOf(P), 'de').model)
  assert.equal(orderList(P, orderSettingsOf(P), 'de').model, releaseSnapshot(P).fingerprint)
})

test('the order list: the same lines, keys, order and quantities in both languages; its names in each', () => {
  const s = orderSettingsOf(P)
  const de = orderList(P, s, 'de'), enl = orderList(P, s, 'en')
  const shape = (l) => l.lines.map((x) => [x.key, x.group, x.qty, x.partIds])
  assert.deepEqual(shape(enl), shape(de))
  const line = (l, key) => l.lines.find((x) => x.key === key)
  const item = (l) => l.lines.find((x) => x.group === 'item')
  assert.deepEqual([item(de).name, item(enl).name], ['Kühlgerät', 'Fridge'])
  assert.deepEqual(item(enl).parts, ['Unit 7 Fridge'])
  // a fitting of the project's own by its two names, its accessory by its translation
  assert.equal(line(enl, 'hw:griff').name, 'Sample handle')
  assert.equal(line(de, 'hw:griff').name, 'Mustergriff')
  const acc = (l) => l.lines.find((x) => x.forItems)
  assert.deepEqual([acc(de).name, acc(enl).name], ['Schraube M4', 'Screw M4'])
  // the supplier's cut names its part in the language
  assert.deepEqual(enl.lines.find((x) => x.group === 'supplier').parts, ['Unit 6 Cover slab'])
  // print and CSV: the head line and the same number of lines
  const csvDe = orderListCsv(de, orderFieldsOf(de), ctx(P, 'de')), csvEn = orderListCsv(enl, orderFieldsOf(enl), ctx(P, 'en'))
  assert.equal(rows(csvEn).length, rows(csvDe).length)
  assert.match(csvEn, /Texts in English/)
  assert.match(orderListPrintHtml(P, enl, orderFieldsOf(enl), ctx(P, 'en')), /data-texts-line>Texts in English/)
})

test('the bar plan and the sheet layout: the same bars and sheets in both languages; their pieces named in each', () => {
  const bars = workshopOf(P).bars
  const de = barPlan(P, bars, T.de, printTextsOf(P, 'de')), enl = barPlan(P, bars, T.en, printTextsOf(P, 'en'))
  const shape = (plan) => plan.groups.map((g) => [g.materialId, g.bars.map((b) => b.pieces.map((p) => p.id)), g.tooLong.map((p) => p.id)])
  assert.deepEqual(shape(enl), shape(de))
  const piece = (plan) => plan.groups[0].bars[0].pieces[0]
  assert.deepEqual([piece(de).name, piece(enl).name, piece(enl).labels], ['Leiste', 'Batten', ['Unit 5']])
  assert.match(barPlanCsv(P, enl, ctx(P, 'en')), /Unit 5 Batten/)
  // without a resolver passed: as the file holds them (an output not yet in two languages)
  assert.equal(piece(barPlan(P, bars, T.en)).name, 'Leiste')

  const sheet = { widthMm: 2800, heightMm: 2070, kerfMm: 4 }
  const placed = (r) => r.groups.map((g) => g.sheets.map((sh) => sh.placed.map((p) => [p.boardId, p.x, p.y, p.w, p.h])))
  const nestDe = nestingLayout(P, sheet, printTextsOf(P, 'de')), nestEn = nestingLayout(P, sheet, printTextsOf(P, 'en'))
  assert.deepEqual(placed(nestEn), placed(nestDe))
  assert.deepEqual(nestEn.leftOut.map((p) => [p.boardId, p.reason]), nestDe.leftOut.map((p) => [p.boardId, p.reason]))
  const name = (r, id) => r.groups.flatMap((g) => g.sheets.flatMap((sh) => sh.placed)).find((p) => p.boardId === id).name
  assert.deepEqual([name(nestDe, 'sl'), name(nestEn, 'sl'), name(nestEn, 'sr')], ['Seite links', 'Side left', 'Seite rechts [DE]'])
  const files = nestingFiles(P, sheet, { t: T.en, lang: 'en', release: release(P, 'en') })
  assert.ok(files.length > 0 && files.every((f) => f.svg.includes('Texts in English')), 'each sheet says the language of its texts')
  assert.ok(files.some((f) => f.svg.includes('Unit 1')), 'a part by its label in the language')
})

test('the drilling list: the same holes in both languages; parts and fittings named in each', () => {
  const plan = collectDrillings(P, DEFAULT_ROWS)
  const csvDe = drillingListCsv(P, plan, ctx(P, 'de')), csvEn = drillingListCsv(P, plan, ctx(P, 'en'))
  assert.equal(rows(csvEn).length, rows(csvDe).length)
  assert.match(csvEn, /"Unit 4";"Shelf unit";"Door";/)
  assert.match(csvDe, /"Regal 4";"Regal";"Tür";/)
  assert.match(csvEn, /"Unit 2";"Shelf unit";"Seite rechts \[DE\]";/)
  assert.match(csvEn, /Screw with Unit 3 Bottom†/)
  assert.match(csvEn, /Texts in English/)
  const html = drillingListPrintHtml(P, plan, ctx(P, 'en'))
  assert.match(html, /Unit 4 Door/)
  assert.match(html, /data-texts-line>Texts in English/)
})

test('the cross-checks compare by ids: no difference in either language, nor between outputs printed in different ones', () => {
  for (const lang of ['de', 'en']) {
    const r = crossCheckOutputs(P, T[lang], lang)
    assert.deepEqual(r.checks.filter((c) => c.differences.length).map((c) => [c.id, c.differences]), [], lang)
  }
  // the report in English, its cut list, bar plan and order list printed in German: the same parts, sizes and counts
  const german = {
    cutList: (p, view, _t, _lang, notes) => cutList(p, view, T.de, 'de', notes, printTextsOf(p, 'de')),
    barPlan: (p, bars) => barPlan(p, bars, T.de, printTextsOf(p, 'de')),
    orderList: (p, s, _lang, notes) => orderList(p, s, 'de', notes, printTextsOf(p, 'de'))
  }
  const mixed = crossCheckOutputs(P, T.en, 'en', undefined, german)
  assert.equal(mixed.differences, 0, JSON.stringify(mixed.checks.filter((c) => c.differences.length)))
  // a difference names its part in the report's language
  const drift = crossCheckOutputs(P, T.en, 'en', undefined, { orderList: (p, s, lang, notes) => { const l = orderList(p, s, lang, notes); return { ...l, lines: l.lines.filter((x) => x.group !== 'item') } } })
  // with the text its words say, the part's name (what a print of it counts, E86)
  const items = drift.checks.find((c) => c.id === 'items').differences
  assert.deepEqual(items.map(({ said, ...d }) => d), [{ what: 'missing', part: 'Unit 7 Fridge', key: 'ge', partId: 'ge' }])
  assert.deepEqual(items[0].said.map((x) => [x.kind, x.owner.id, x.path]), [['board', 'ge', 'name']])
})

test('a document that holds several lists counts their texts through its own resolver, each once', () => {
  // the workshop binder: one resolver for the whole document, handed to each list's fragment
  const doc = printTextsOf(P, 'en')
  const cl = list(P, 'en'), ol = orderList(P, orderSettingsOf(P), 'en')
  cutListBodyHtml(P, cl, { t: T.en, lang: 'en', tx: doc })
  orderListBodyHtml(ol, orderFieldsOf(ol), { t: T.en, lang: 'en', tx: doc })
  const once = doc.tally()
  assert.equal(once.unread, 1, '"Bottom†" once, however many lists name it')
  assert.ok(once.tagged >= cl.tally.tagged)
  // said again, nothing is counted twice
  cutListBodyHtml(P, cl, { t: T.en, lang: 'en', tx: doc })
  orderListBodyHtml(ol, orderFieldsOf(ol), { t: T.en, lang: 'en', tx: doc })
  assert.deepEqual(doc.tally(), once)
  // a CSV and a print with the document's resolver say what it counted; the print's title is counted in it too
  assert.match(cutListCsv(P, cl, { ...ctx(P, 'en'), tx: printTextsOf(P, 'en') }), /Texts in English · 3 in the other language \[DE\] · 1 not read by a person/)
  assert.match(orderListPrintHtml(P, ol, orderFieldsOf(ol), { ...ctx(P, 'en'), tx: printTextsOf(P, 'en') }), /<h1>Sample shelf — [^<]*<\/h1><p data-texts-line>Texts in English/)
  assert.match(barPlanCsv(P, barPlan(P, workshopOf(P).bars, T.en, printTextsOf(P, 'en')), { ...ctx(P, 'en'), tx: printTextsOf(P, 'en') }), /Texts in English/)
})

test('a difference of the outputs carries a key no language changes', () => {
  const drop = (p, s, lang, notes) => { const l = orderList(p, s, lang, notes); return { ...l, lines: l.lines.filter((x) => x.group !== 'item' && x.group !== 'fastener') } }
  const diffs = (lang) => crossCheckOutputs(P, T[lang], lang, undefined, { orderList: drop }).checks.flatMap((c) => c.differences)
  const de = diffs('de'), enl = diffs('en')
  assert.ok(de.length >= 2)
  assert.deepEqual(enl.map((d) => [d.key, d.partId, d.what]), de.map((d) => [d.key, d.partId, d.what]))
  assert.ok(enl.every((d) => typeof d.key === 'string' && d.key))
  assert.deepEqual(enl.filter((d) => d.partId).map((d) => d.part), ['Unit 7 Fridge'])
  assert.deepEqual(de.filter((d) => d.partId).map((d) => d.part), ['Regal 7 Kühlgerät'])
})

test('a project that states no language for its texts: the lists as before, no head line, no tag', () => {
  const plain = musterregal(null)
  for (const lang of ['de', 'en']) {
    const l = list(plain, lang)
    assert.equal(rowOf(l, 'sl').name, 'Seite links', 'the field as written, in either language')
    assert.deepEqual(rowOf(l, 'sl').labels, ['Regal 1'])
    assert.equal(l.tally.stated, false)
    const csv = cutListCsv(plain, l, ctx(plain, lang))
    assert.doesNotMatch(csv, /Texte auf|Texts in|†|\[DE\]|\[EN\]/)
    assert.doesNotMatch(cutListPrintHtml(plain, l, ctx(plain, lang)), /data-texts-line|data-texts-foot/)
  }
})

test('a sheet of the layout and a drilling diagram each say and count the texts they say themselves (E64)', async () => {
  const { drillingDiagramFiles } = await app('renderer/src/utils/drillingDocument.ts')
  const { documentSet, defaultDocumentSettings } = await app('renderer/src/utils/documentSet.ts')
  // sheets small enough that the chipboard parts lie on several
  const sheet = { widthMm: 1000, heightMm: 800, kerfMm: 4 }
  const files = nestingFiles(P, sheet, { t: T.en, lang: 'en', release: release(P, 'en') })
  assert.ok(files.length > 2, `${files.length} sheets`)
  // each sheet counts the names it says itself: the right side and the second shelf in German, the bottom with "†"
  const on = (f) => [...f.group.sheets[f.sheetIndex].placed, ...f.group.unplaced].map((x) => x.boardId)
  for (const f of files) {
    const ids = on(f)
    assert.deepEqual(f.texts, { tagged: ids.filter((id) => id === 'sr' || id === 'f2').length, unread: ids.filter((id) => id === 'bo').length }, `${f.fileName}: ${ids.join(', ')}`)
    assert.match(f.svg, />Texts in English[ <]/)
  }
  const quiet = files.find((f) => f.texts.tagged === 0 && f.texts.unread === 0)
  assert.ok(quiet, 'a sheet that says no text in the other language and none unread')
  assert.doesNotMatch(quiet.svg, /in the other language|not read by a person/, 'it does not say the count of the whole layout')
  assert.deepEqual(files.reduce((n, f) => ({ tagged: n.tagged + f.texts.tagged, unread: n.unread + f.texts.unread }), { tagged: 0, unread: 0 }), { tagged: 2, unread: 1 })
  // a drilling diagram says its line too: the right side by its German name, joined to the bottom a script translated
  const diagrams = drillingDiagramFiles(P, collectDrillings(P, DEFAULT_ROWS), { t: T.en, lang: 'en', release: release(P, 'en') })
  const right = diagrams.find((d) => d.part.id === 'sr')
  assert.deepEqual(right.texts, { tagged: 1, unread: 1 })
  assert.match(right.svg, /data-texts-line>Texts in English · 1 in the other language \[DE\] · 1 not read by a person \(†\)</)
  assert.ok(diagrams.every((d) => d.svg.includes('data-texts-line>Texts in English')))
  // the set counts each file by itself: no sheet and no diagram reads "not counted" any more
  const set = documentSet(P, { ...defaultDocumentSettings(P), sheet }, { t: T.en, lang: 'en' }, ['nesting', 'drillingDiagrams'])
  const svgs = set.files.filter((f) => f.format === 'svg')
  assert.ok(svgs.length > 2)
  assert.ok(svgs.every((f) => f.texts !== null), svgs.filter((f) => f.texts === null).map((f) => f.file).join(', '))
})
