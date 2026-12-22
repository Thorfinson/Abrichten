// The workshop binder takes its lists from the lists' own builders (decision 0391). Its cut list section had its own
// code — a third table of the parts, the parts not sawn as names, and a table of the fasteners that did not say a
// fastener's material (known defect W43) — because the binder had no order list. Here:
//  - the binder's cut list section is the body of the cut list's own print, character for character, and holds no
//    fastener;
//  - the order list is a section of the binder, the body of the order list's own print: the fasteners stand there with
//    head, size and material, at the order list's counts, and a line that waits for an entry of the design module says
//    so in the binder as in the order list;
//  - its place is after the drilling list, and a new binder holds it;
//  - a choice of sections written before reads as it did and gets exactly what it names; that it holds no fasteners
//    then is said in the set's notes;
//  - a section printed alone carries no rule of a list it does not hold;
//  - the binder puts no row of either list together itself.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { app, translator } from '../../scripts/lib/app.mjs'
import { srcPath } from './src-paths.mjs'

const { validateProject } = await app('renderer/src/utils/validateProject.ts')
const { cutList, cutListBodyHtml, cutListBodyStyle, cutListPrintHtml, DEFAULT_CUT_LIST_VIEW } = await app('renderer/src/utils/cutListDocument.ts')
const { orderList, orderSettingsOf } = await app('renderer/src/utils/orderList.ts')
const { orderFieldsOf, orderListBodyHtml, orderListBodyStyle, orderListPrintHtml } = await app('renderer/src/utils/orderListDocument.ts')
const { binderHtml, BINDER_SECTIONS, BINDER_SECTION_TITLE, DEFAULT_SECTIONS } = await app('renderer/src/utils/binder.ts')
const { barPlanPrintHtml, binderOptions, binderSectionsNote, dayDate, defaultDocumentSettings, documentSet, readDocumentSettings } = await app('renderer/src/utils/documentSet.ts')
const { releaseMarkOf } = await app('renderer/src/utils/releaseText.ts')
const { workshopOf } = await app('renderer/src/utils/workshopSettings.ts')
const { DEFAULT_ROWS } = await app('renderer/src/utils/drillings.ts')
const de = await translator('de')
const en = await translator('en')

const ROOT = srcPath('../../src/renderer/src/', import.meta.url)

const board = (id, name, w, h, d, pos, extra = {}) => ({ id, name, width: w, height: h, depth: d, position: { x: pos[0], y: pos[1], z: pos[2] }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', color: '#d2b48c', ...extra })
const f = (id, type, diameter, length, quantity, headType = 'countersunk', material = 'steel') => ({ id, type, diameter, length, quantity, headType, material })
/** An invented cabinet "Musterschrank": screws of one size in steel and in stainless steel, dowels, a banded side, an
 *  appliance, and a variant that does not count */
const musterschrank = () => validateProject({
  id: 'ms', name: 'Musterschrank', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  assemblies: [
    { id: 'k', name: 'Korpus', shortName: 'Korpus', visible: true, boards: [
      board('sl', 'Seite links', 19, 720, 400, [0, 0, 0], { role: 'carcass', edgeBanding: { e1: true, thickness: 2 } }), board('sr', 'Seite rechts', 19, 720, 400, [581, 0, 0]),
      board('bo', 'Boden', 562, 19, 400, [19, 0, 0]), board('le', 'Leiste', 562, 40, 60, [19, 600, 0], { materialId: 'fichte' }),
      board('ge', 'Mustergerät', 560, 700, 380, [700, 0, 0], { role: 'appliance', materialId: 'stahl' })
    ], joints: [
      { id: 'j1', type: 'screw', boardA: 'bo', boardB: 'sl', position: { x: 9, y: 9, z: 200 }, fasteners: [f('a', 'wood_screw', 4, 40, 3), f('b', 'dowel_pin', 8, 40, 2)] },
      { id: 'j2', type: 'screw', boardA: 'bo', boardB: 'sr', position: { x: 590, y: 9, z: 200 }, fasteners: [f('c', 'wood_screw', 4, 40, 3), f('d', 'wood_screw', 4, 40, 2, 'countersunk', 'stainless')] }
    ] },
    { id: 'v', name: 'Variante', shortName: 'Var', visible: false, boards: [board('va', 'Seite', 19, 720, 400, [900, 0, 0])], joints: [] }
  ]
})
/** What an entries file beside the project would say of the bottom (utils/partNotes): an entry not checked yet */
const notes = () => ({ notes: new Map([['bo', { checks: [], notOk: [{ kind: 'unchecked', text: 'ungeprüft: E1', ids: ['E1'] }] }]]) })

const binder = (p, t, lang, sections, design, extra = {}) => {
  const w = workshopOf(p)
  const options = binderOptions(p, { sections, date: dayDate('2026-01-02'), sheet: w.sheet, bars: w.bars, rows: DEFAULT_ROWS, planSections: [], revision: '', ...(design ? { notes: design } : {}) }, t, lang)
  return binderHtml(p, { ...options, ...extra }, { t, lang, release: releaseMarkOf(p, t, lang) })
}
/** A section of the binder, from its opening tag to its end */
const section = (html, name) => {
  const from = html.indexOf(`<section class="binder" data-section="${name}">`)
  assert.ok(from > 0, `the binder holds the section ${name}`)
  return html.slice(from, html.indexOf('</section>', from))
}
/** What stands in a box of a section: the list as its builder laid it out */
const boxed = (text, attr) => {
  const open = `<div ${attr}>`
  const from = text.indexOf(open)
  assert.ok(from > 0, `the section holds the box ${attr}`)
  return text.slice(from + open.length, text.lastIndexOf('</div>'))
}
const sectionsOf = (html) => [...html.matchAll(/data-section="(\w+)"/g)].map((m) => m[1])

test('the binder\'s cut list section is the body of the cut list\'s print, character for character, and holds no fastener', () => {
  for (const [t, lang] of [[de, 'de'], [en, 'en']]) {
    for (const design of [undefined, notes()]) {
      const p = musterschrank()
      const list = cutList(p, DEFAULT_CUT_LIST_VIEW, t, lang, design)
      const inBinder = boxed(section(binder(p, t, lang, ['cutList'], design), 'cutList'), 'data-cut-list')
      assert.equal(inBinder, cutListBodyHtml(p, list, { t, lang }), `${lang}: the section is laid out by the cut list's own function`)
      const print = cutListPrintHtml(p, list, { t, lang, release: releaseMarkOf(p, t, lang), csvDelimiter: ';' })
      assert.ok(print.includes(`</h1>\n${inBinder}\n</body>`), `${lang}: the cut list's print holds the same, below its title`)
    }
  }
  const cut = section(binder(musterschrank(), de, 'de', ['cutList'], notes()), 'cutList')
  // what the old section did not say: the band's thickness, the role, the size of what is not sawn, what the list
  // leaves out, the check list of the design module
  assert.match(cut, /<td>Korpus 1<\/td><td>Seite links<\/td><td>Korpus<\/td><td>Spanplatte<\/td><td class="n">720<\/td><td class="n">398<\/td><td class="n">19<\/td><td><\/td><td>E1 hinten · 2 mm<\/td>/)
  assert.match(cut, /<td>Korpus 5<\/td><td>Mustergerät<\/td><td>Korpus<\/td><td>560 × 700 × 380<\/td><td>Einbaugerät<\/td>/)
  assert.match(cut, /<p class="scope"><b>1 ausgeblendete Baugruppe nicht enthalten<\/b><\/p>/)
  assert.match(cut, /<td class="d w" data-design-notes>Nicht OK – ungeprüft: E1<\/td>/)
  assert.doesNotMatch(cut, /Verbindungsmittel|Holzschraube|Holzdübel|Senkkopf|Edelstahl/)
  // a binder of a project without a sawn part says so, as before
  const none = musterschrank()
  none.assemblies[0].boards = none.assemblies[0].boards.filter((b) => b.role === 'appliance')
  none.assemblies[0].joints = []
  assert.ok(section(binder(none, de, 'de', ['cutList']), 'cutList').endsWith(`</div><p class="muted">${de('cutting.noBoards')}</p>`))
})

test('the order list is a section of the binder: the body of the order list\'s print, the fasteners with their material', () => {
  for (const [t, lang] of [[de, 'de'], [en, 'en']]) {
    for (const design of [undefined, notes()]) {
      const p = musterschrank()
      const list = orderList(p, orderSettingsOf(p), lang, design)
      const inBinder = boxed(section(binder(p, t, lang, ['orderList'], design), 'orderList'), 'data-order-list')
      assert.equal(inBinder, orderListBodyHtml(list, orderFieldsOf(list), { t, lang }), `${lang}: the section is laid out by the order list's own function`)
      const print = orderListPrintHtml(p, list, orderFieldsOf(list), { t, lang, release: releaseMarkOf(p, t, lang), csvDelimiter: ';' })
      assert.ok(print.includes(`</h1>${inBinder}</body>`), `${lang}: the order list's print holds the same, below its title`)
    }
  }
  // steel and stainless screws of one size are two lines that say which is which (known defect W43), at the order
  // list's counts, with the box they are bought in
  const order = section(binder(musterschrank(), de, 'de', ['orderList']), 'orderList')
  assert.match(order, /<tr class="g"><td colspan="7">Verbindungsmittel<\/td><\/tr>/)
  assert.match(order, /<td>Holzschraube Senkkopf 4 × 40 Stahl \(1 Paket à 200 Stück \(Richtwert\)\)<\/td><td class="r">6<\/td><td>Stück<\/td>/)
  assert.match(order, /<td>Holzschraube Senkkopf 4 × 40 Edelstahl \(1 Paket à 200 Stück \(Richtwert\)\)<\/td><td class="r">2<\/td><td>Stück<\/td>/)
  assert.match(order, /<td>Holzdübel 8 × 40<\/td><td class="r">2<\/td>/)
  // what the list was made for and the model it holds for, as on the order list's own paper
  assert.match(order, /<p>Platten 2800 × 2070 mm, Schnittfuge 3 mm; Stangen 4000 mm<\/p><p data-order-model>Modellstand [0-9a-f]+ /)
  // never a "ready to order" the order list itself does not give: a line whose part has an entry not checked yet waits
  const open = (html) => (html.match(/<td class="o">offen: ungeprüft: E1<\/td>/g) ?? []).length
  assert.equal(open(order), 0)
  assert.ok(open(section(binder(musterschrank(), de, 'de', ['orderList'], notes()), 'orderList')) >= 3, 'the sheet of the bottom and the fasteners of its joints')
})

test('the order list stands after the drilling list, under its one name, and a new binder holds it', () => {
  assert.deepEqual([...BINDER_SECTIONS], ['cover', 'cutList', 'nesting', 'bars', 'drawings', 'drillings', 'orderList', 'assembly', 'planSet', 'labels'])
  assert.deepEqual(DEFAULT_SECTIONS, BINDER_SECTIONS.filter((s) => s !== 'labels'))
  assert.equal(BINDER_SECTION_TITLE.orderList, 'order.title')
  const p = musterschrank()
  const html = binder(p, de, 'de', DEFAULT_SECTIONS)
  assert.deepEqual(sectionsOf(html), DEFAULT_SECTIONS)
  assert.match(section(html, 'orderList'), /<div class="head"><h1>Bestellliste<\/h1>/)
  assert.match(section(html, 'cover'), /<li>Bohrliste<\/li><li>Bestellliste<\/li><li>Montageanleitung<\/li>/)
  // the words that say what the binder holds name it, in both languages
  assert.match(de('binder.desc'), /Bohrliste, Bestellliste, Montageanleitung/)
  assert.match(en('binder.desc'), /drilling list, order list, assembly instruction/)
  // sizes that are no numbers: the section says so and lists nothing, as the sheet layout and the bar plan do
  const bad = binder(p, de, 'de', ['orderList'], undefined, { sheet: { widthMm: Number.NaN, heightMm: 2070, kerfMm: 3 } })
  assert.match(section(bad, 'orderList'), /<p class="muted">Ein Maß ist keine Zahl: Plattenbelegung, Stangenplan bzw\. Bestellliste bleiben leer und sagen es\.<\/p>$/)
})

test('a choice of sections from before reads as it did and gets what it names; that it holds no fasteners is said', () => {
  const p = musterschrank()
  // every section a settings file could name before the binder had the order list
  const before = ['cover', 'cutList', 'nesting', 'bars', 'drawings', 'drillings', 'assembly', 'planSet', 'labels']
  const { settings, problems } = readDocumentSettings({ binderSections: before, pictures: 'none' }, p)
  assert.deepEqual(problems, [])
  assert.deepEqual(settings.binderSections, before)
  const old = documentSet(p, settings, { t: de, lang: 'de' }, ['binder'])
  assert.deepEqual(sectionsOf(old.files[0].content), before, 'exactly the sections named: none gained')
  assert.doesNotMatch(old.files[0].content, /Holzschraube Senkkopf 4 × 40/)
  assert.deepEqual(old.notes.filter((n) => n.startsWith('binder:')), [binderSectionsNote(before)])
  assert.match(binderSectionsNote(before), /^binder: the sections named hold the cut list and not the order list \("orderList"\); the fasteners, .* stand in the order list only, so this binder holds none$/)
  // a set made with the start values holds the order list, and has nothing to say
  const now = documentSet(p, { ...defaultDocumentSettings(p), pictures: 'none' }, { t: de, lang: 'de' }, ['binder'])
  assert.deepEqual(sectionsOf(now.files[0].content), DEFAULT_SECTIONS)
  assert.match(now.files[0].content, /Holzschraube Senkkopf 4 × 40 Edelstahl/)
  assert.deepEqual(now.notes.filter((n) => n.startsWith('binder:')), [])
  // said only of a choice that would have held the fasteners: the cut list without the order list
  assert.equal(binderSectionsNote(['cover', 'cutList', 'orderList']), undefined)
  assert.equal(binderSectionsNote(['bars']), undefined)
  assert.equal(typeof binderSectionsNote(['cutList']), 'string')
  // a name the binder never had is refused, as before
  assert.deepEqual(readDocumentSettings({ binderSections: ['fasteners'] }, p).problems, [`"binderSections" is a list of ${BINDER_SECTIONS.join(', ')}`])
  // the set hands the design module's notes to the binder, as to the cut list and the order list
  const withNotes = documentSet(p, { ...defaultDocumentSettings(p), pictures: 'none' }, { t: de, lang: 'de', notes: notes() }, ['binder']).files[0].content
  assert.match(section(withNotes, 'cutList'), /data-design-notes>Nicht OK – ungeprüft: E1</)
  assert.match(section(withNotes, 'orderList'), /<td class="o">offen: ungeprüft: E1<\/td>/)
})

test('inside the binder the lists\' cells keep their look, and a section printed alone carries no rule of a list it does not hold', () => {
  const p = musterschrank()
  const cutRules = cutListBodyStyle('[data-cut-list]')
  const orderRules = orderListBodyStyle('[data-order-list]')
  const whole = binder(p, de, 'de', DEFAULT_SECTIONS, notes())
  assert.ok(whole.includes(cutRules) && whole.includes(orderRules))
  // every class a cell of a list carries has its rule: in the box's own rules, or in the tables' rules of the binder
  const classes = (text) => [...new Set([...text.matchAll(/<t[dr] class="([^"]+)"/g)].flatMap((m) => m[1].split(' ')))].sort()
  assert.deepEqual(classes(section(whole, 'cutList')), ['d', 'n', 'w'])
  assert.deepEqual(classes(section(whole, 'orderList')), ['g', 'o', 'r', 'u'])
  for (const rule of ['td.d{', 'td.d.w{', 'td:first-child{', 'tr.g td{']) assert.ok(cutRules.includes(`[data-cut-list] ${rule}`), rule)
  for (const rule of ['td.r{', 'td.o{', 'tfoot td.u{', 'tr.g td{', 'tfoot td{']) assert.ok(orderRules.includes(`[data-order-list] ${rule}`), rule)
  assert.match(whole, /td\.n,th\.n\{text-align:right/)
  for (const rules of [cutRules, orderRules]) for (const rule of rules.split('}').filter(Boolean)) assert.match(rule, /^\[data-(cut|order)-list\] /)
  // one section alone: the bar plan's print and "print all sheets" are the binder's section printed alone
  const bars = binder(p, de, 'de', ['bars'])
  assert.doesNotMatch(bars, /data-cut-list|data-order-list/)
  assert.doesNotMatch(barPlanPrintHtml(p, { t: de, lang: 'de', release: releaseMarkOf(p, de, 'de'), date: dayDate('2026-01-02'), rows: DEFAULT_ROWS }), /data-cut-list|data-order-list/)
  const cutOnly = binder(p, de, 'de', ['cutList'])
  assert.ok(cutOnly.includes(cutRules) && !cutOnly.includes('data-order-list'))
})

test('the binder puts no row of the cut list or the order list together itself, and its panel hands the notes over', async () => {
  const source = (await readFile(join(ROOT, 'utils/binder.ts'), 'utf8')).replace(/\r\n/g, '\n')
  assert.doesNotMatch(source, /fastenerSummary|describeCutouts|bandedEdges|edgeBandingLengthMm|cutting\.fasteners/)
  // the lists' builders get the binder's words and its texts in its language (spec 13), and nothing else
  assert.match(source, /const words = \{ t, lang, tx \}/)
  assert.match(source, /cutList: \(\) => \{\n      const list = cutList\(project, DEFAULT_CUT_LIST_VIEW, t, lang, opts\.notes\)\n      return `<div data-cut-list>\$\{cutListBodyHtml\(project, list, words\)\}<\/div>/)
  assert.match(source, /return `<div data-order-list>\$\{orderListBodyHtml\(list, orderFieldsOf\(list\), words\)\}<\/div>`/)
  const panel = await readFile(join(ROOT, 'components/panels/BinderPanel.tsx'), 'utf8')
  assert.match(panel, /const notes = usePartNotes\(\)/)
  assert.match(panel, /planSections, revision, load: \{ payloadKg, outsideLoad \}, \.\.\.\(notes \? \{ notes \} : \{\}\)/)
  // the words only the binder's own fastener table read are gone with it
  for (const t of [de, en]) for (const key of ['cutting.fasteners', 'cutting.fastenerSize']) assert.equal(t(key), key, key)
})
