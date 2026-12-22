// What is bought as one piece is ordered once (decision 0472, utils/supplyUnits). Before: an angle drawn as two strips
// was two bars of strip in the order list, an appliance drawn as boxes an item per box, and four equal feet four lines.
// Known answers on an invented shelf unit "Musterregal":
//  - an angle 24 × 14 × 2 of two strips is one bar line "L 24 × 14 × 2" and one piece of the bar plan;
//  - an angle after a site survey whose foot is drawn as three strips in line is one profile by its length;
//  - an appliance drawn as boxes is one item with its outer size; equal feet named by their corners are one line of 4;
//  - bought parts whose names differ in anything but the place are not one line: another model, colour or thing;
//  - what the project does not say is one piece stays apart, and so do glued battens, a piece from sheet material and a
//    piece of which one plate is sawn and one bought ready, or one bought and one from stock; the note says how to say it;
//  - a piece of which one plate waits for the site survey is not ready to order;
//  - every part that counts is in exactly one line, and the outputs agree.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { registerHooks } from 'node:module'

registerHooks({
  resolve(spec, ctx, next) {
    try { return next(spec, ctx) } catch (e) {
      if (spec.startsWith('.') && !/\.\w+$/.test(spec)) return next(spec + '.ts', ctx)
      throw e
    }
  }
})
globalThis.performance ??= { now: () => Date.now() }
const src = '../../src/renderer/src/'
const { orderList, orderLineCells, orderNotes, orderSettingsOf } = await import(`${src}utils/orderList.ts`)
const { orderListCsv, orderFieldsOf, orderText } = await import(`${src}utils/orderListDocument.ts`)
const { orderRowView } = await import(`${src}utils/orderRows.ts`)
const { barGroupTitle, barPartIds, barPieceName, barPlan } = await import(`${src}utils/barPlanDocument.ts`)
const { cutList, DEFAULT_CUT_LIST_VIEW, lengthFormat } = await import(`${src}utils/cutListDocument.ts`)
const { crossCheckOutputs } = await import(`${src}utils/outputCrossCheck.ts`)
const { onePartOf, supplyUnits } = await import(`${src}utils/supplyUnits.ts`)
const { pieces, pieceProblemTexts, sectionLabel } = await import(`${src}utils/pieces.ts`)
const { releaseMarkOf } = await import(`${src}utils/releaseText.ts`)
const { notOkOf } = await import(`${src}utils/partNotes.ts`)
const { validateProject } = await import(`${src}utils/validateProject.ts`)
/** The app's words without the i18n runtime, with its plural keys (key_one / key_other) */
const words = (lang) => {
  const all = JSON.parse(readFileSync(new URL(`${src}i18n/${lang}.json`, import.meta.url), 'utf8'))
  const at = (key) => key.split('.').reduce((o, k) => o?.[k], all)
  return (key, params = {}) => {
    const v = typeof params.count === 'number' && typeof at(`${key}_one`) === 'string' ? at(params.count === 1 ? `${key}_one` : `${key}_other`) : at(key)
    return typeof v === 'string' ? v.replace(/\{\{(\w+)\}\}/g, (_, k) => String(params[k] ?? '')) : key
  }
}
const de = words('de'), en = words('en')

// a part from its extents in the room
const box = (id, x0, x1, y0, y1, z0, z1, extra = {}) => ({ id, name: id, width: x1 - x0, height: y1 - y0, depth: z1 - z0,
  position: { x: x0, y: y0, z: z0 }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'aluminium', color: '#cccccc', ...extra })
const project = (boards, extra = {}) => validateProject({ id: 'p', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: 'x', updatedAt: 'x',
  assemblies: [{ id: 'r', name: 'Regal', visible: true, joints: extra.joints ?? [], boards }], ...{ ...extra, joints: undefined } })
const list = (p, lang = 'de') => orderList(p, orderSettingsOf(p), lang)
const ALU_BARS = { materialStock: { aluminium: [{ kind: 'bar', lengthMm: 2000 }] } }

/** An angle 24 × 14 × 2 from two strips, `z` long */
const angle = (id, x, z, extra = {}) => [
  box(`${id}-steht`, x, x + 2, 0, 24, 0, z, { name: `Musterwinkel ${id}, Schenkel`, ...extra }),
  box(`${id}-liegt`, x + 2, x + 14, 0, 2, 0, z, { name: `Musterwinkel ${id}, Fuß`, pieceOf: `${id}-steht`, ...extra })
]
/** A box of an appliance drawn as a bottom and four walls */
const tray = (main = {}, legs = {}) => [
  box('wanne', 0, 600, 0, 30, 0, 400, { name: 'Musterwanne MW 6040 Boden', role: 'appliance', ...main }),
  ...[['hinten', 0, 600, 30, 200, 0, 20], ['vorn', 0, 600, 30, 200, 380, 400], ['links', 0, 20, 30, 200, 20, 380], ['rechts', 580, 600, 30, 200, 20, 380]]
    .map(([n, ...b]) => box(`wanne-${n}`, ...b, { name: `Musterwanne ${n}`, role: 'appliance', pieceOf: 'wanne', ...legs }))
]

test('an angle drawn as two strips is one length of angle: one bar line, one piece of the bar plan', () => {
  const p = project([...angle('links', 0, 460), ...angle('rechts', 100, 460)], ALU_BARS)
  const bars = list(p).lines.filter((l) => l.group === 'bar')
  assert.deepEqual(bars.map((l) => [l.key, l.qty, l.partIds]), [['bar:aluminium:24:14:L2', 1, ['links-steht', 'links-liegt', 'rechts-steht', 'rechts-liegt']]])
  const cells = (lang, t) => orderLineCells(list(p, lang).lines.find((l) => l.group === 'bar'), orderText(t, lang))
  assert.equal(cells('de', de).unit, 'Stange L 24 × 14 × 2 mm, 2000 mm lang')
  assert.equal(cells('en', en).unit, 'bar L 24 × 14 × 2 mm, 2000 mm long')
  assert.equal(orderRowView(bars[0], orderText(de, 'de'), de, 'de', 'Kein Preis').name.split(' · ')[1], '2000 mm, L 24 × 14 × 2 mm')
  // a quantity on hand is of a plain section: the profile's line takes none, so it is not set against a strip 24 × 14
  assert.equal(bars[0].stockId, undefined)
  const strip = project([...angle('links', 0, 460), box('flach', 200, 224, 0, 14, 0, 300)], { ...ALU_BARS, stockOnHand: [{ kind: 'bar', materialId: 'aluminium', widthMm: 24, thicknessMm: 14, qty: 1 }] })
  assert.deepEqual(list(strip).lines.filter((l) => l.group === 'bar').map((l) => [l.key, l.qty, l.onHand]), [['bar:aluminium:24:14', 0, 1], ['bar:aluminium:24:14:L2', 1, undefined]])
  const plan = barPlan(p, orderSettingsOf(p).bars, de)
  assert.equal(barGroupTitle(plan.groups[0], lengthFormat(p, 'de')), 'Aluminium L 24 × 14 × 2 mm')
  assert.deepEqual([plan.pieces, plan.groups[0].bars.map(barPartIds)], [2, [['links-steht', 'links-liegt', 'rechts-steht', 'rechts-liegt']]])
  assert.deepEqual(plan.groups[0].bars[0].pieces.map((x) => [barPieceName(x), x.length]), [['Regal 1 Musterwinkel links', 460], ['Regal 3 Musterwinkel rechts', 460]])
  assert.equal(crossCheckOutputs(p, de, 'de').differences, 0)
})

test('an angle made after a site survey is one profile by its length, also with its foot drawn as strips in line', () => {
  const survey = { origin: 'survey' }
  const p = project([
    box('schenkel', 0, 1700, 0, 80, 0, 3, { name: 'Musterprofil Wand, Schenkel', ...survey }),
    box('f1', 0, 1100, 0, 3, 3, 80, { name: 'Musterprofil Wand, Fuß links', pieceOf: 'schenkel', ...survey }),
    // set back, to leave room for something: still the same foot
    box('f2', 1100, 1500, 0, 3, 3, 45, { name: 'Musterprofil Wand, Fuß schmal', pieceOf: 'schenkel', ...survey }),
    box('f3', 1500, 1650, 0, 3, 3, 80, { name: 'Musterprofil Wand, Fuß rechts', pieceOf: 'schenkel', ...survey })
  ])
  assert.equal(sectionLabel(pieces(p.assemblies[0].boards).pieces[0]), 'L 80 × 80 × 3')
  const l = list(p)
  assert.deepEqual(l.lines.map((x) => [x.group, x.qty, x.plates, x.parts, x.partIds]), [['survey', 1, 4, ['Regal 1 Musterprofil Wand'], ['schenkel', 'f1', 'f2', 'f3']]])
  assert.equal(orderLineCells(l.lines[0], orderText(de, 'de')).unit, 'Profil L 80 × 80 × 3 mm, 1700 mm lang')
  assert.match(orderLineCells(l.lines[0], orderText(de, 'de')).name, /\(Regal 1 Musterprofil Wand; aus 4 Platten gezeichnet\)$/)
  const report = crossCheckOutputs(p, de, 'de')
  assert.equal(report.differences, 0)
  // an order list that orders it at another length, or loses a plate, is found
  const drift = (change) => crossCheckOutputs(p, de, 'de', undefined, { orderList: (...a) => { const x = orderList(...a); change(x.lines[0]); return x } }).checks.find((c) => c.id === 'cutOrders').differences
  assert.deepEqual(drift((x) => { x.unit.lengthMm = 1650 }).map((d) => [d.what, d.partId, d.expected, d.found]), [['size', 'schenkel', '1700 × 80 × 80', '1650 × 80 × 80']])
  assert.deepEqual(drift((x) => { x.partIds = x.partIds.slice(0, 3) }).map((d) => [d.what, d.partId]), [['missing', 'f3']])
})

test('an appliance drawn as several boxes is one item, with its outer size and without a section', () => {
  const p = project(tray())
  const [line] = list(p).lines
  assert.deepEqual([line.group, line.qty, line.unit, line.plates], ['item', 1, { kind: 'piece', sizeMm: [600, 200, 400] }, 5])
  // the names share "Musterwanne" alone: the model's number would be lost, so the main plate names it
  assert.equal(line.name, 'Musterwanne MW 6040 Boden')
  assert.equal(orderLineCells(line, orderText(en, 'en')).unit, 'piece 600 × 200 × 400 mm')
  const [piece] = pieces(p.assemblies[0].boards).pieces
  assert.deepEqual([piece.section, sectionLabel(piece), piece.shape], [undefined, '', 'other'], 'known defect W35: a body of plates has no section')
  const cut = cutList(p, DEFAULT_CUT_LIST_VIEW, de, 'de')
  assert.deepEqual(cut.itemRows.map((r) => [r.ids.length, r.width, r.height, r.depth]), [[5, 600, 200, 400]])
  assert.equal(crossCheckOutputs(p, de, 'de').differences, 0)
})

test('equal bought parts named by their places are one line with their count; another size, kind or word is not', () => {
  const foot = (id, name, w, h, d, extra = {}) => box(id, 0, w, 0, h, 0, d, { name, role: 'bought', materialId: 'stahl', ...extra })
  const p = project([
    foot('a', 'Musterfuß 12 mm vorn links', 60, 12, 40), foot('b', 'Musterfuß 12 mm vorn rechts', 60, 12, 40),
    // standing the other way round is the same thing to buy
    foot('c', 'Musterfuß 12 mm hinten', 40, 12, 60),
    foot('d', 'Musterfuß 12 mm Mitte', 70, 12, 40), foot('e', 'Klemmstück', 60, 12, 40), foot('f', 'Musterfuß 12 mm Holz', 60, 12, 40, { materialId: 'fichte' }),
    foot('g', 'Gerät links', 60, 12, 40, { role: 'appliance' }), foot('h', 'Gerät rechts', 60, 12, 40, { role: 'appliance' }),
    // what is ordered under another name is another thing, however equal the size: a model, a colour, a part of the unit
    foot('i', 'Halter HX-12', 60, 12, 40), foot('j', 'Halter HX-15', 60, 12, 40),
    foot('k', 'Griff schwarz links', 60, 12, 40), foot('l', 'Griff schwarz rechts', 60, 12, 40), foot('m', 'Griff weiß links', 60, 12, 40),
    foot('n', 'Regal Griff', 60, 12, 40), foot('o', 'Regal Bodenträger', 60, 12, 40)
  ])
  const items = list(p).lines.filter((l) => l.group === 'item')
  assert.deepEqual(items.map((l) => [l.name, l.qty, l.unit.sizeMm.join('x'), l.partIds.join('')]).sort((x, y) => x[3].localeCompare(y[3])), [
    ['Musterfuß 12 mm', 3, '60x40x12', 'abc'], ['Musterfuß 12 mm Mitte', 1, '70x40x12', 'd'], ['Klemmstück', 1, '60x40x12', 'e'], ['Musterfuß 12 mm Holz', 1, '60x40x12', 'f'],
    ['Gerät links', 1, '60x12x40', 'g'], ['Gerät rechts', 1, '60x12x40', 'h'],
    ['Halter HX-12', 1, '60x40x12', 'i'], ['Halter HX-15', 1, '60x40x12', 'j'],
    ['Griff schwarz', 2, '60x40x12', 'kl'], ['Griff weiß links', 1, '60x40x12', 'm'],
    ['Regal Griff', 1, '60x40x12', 'n'], ['Regal Bodenträger', 1, '60x40x12', 'o']
  ])
  assert.deepEqual(list(p, 'en').lines.map((l) => [l.key, l.qty]), list(p).lines.map((l) => [l.key, l.qty]), 'the same lines in both languages')
  // a line that counts parts under different names says by what, and how to keep them apart; one of equal names needs none
  const note = (q) => orderNotes(list(q), orderText(de, 'de')).filter((n) => n.startsWith('Gleiche gekaufte Teile'))
  assert.equal(note(p).length, 1)
  assert.match(note(p)[0], /Ist ein linkes Teil ein anderes als das rechte, das im Namen sagen/)
  assert.deepEqual(note(project([foot('a', 'Musterfuß', 60, 12, 40), foot('b', 'Musterfuß', 60, 12, 40), foot('i', 'Halter HX-12', 60, 12, 40)])), [])
})

test('what the project does not say is one piece stays apart, and the list says how to say it', () => {
  // the same two strips without the mark
  const loose = project(angle('links', 0, 460).map((b) => ({ ...b, pieceOf: undefined })), ALU_BARS)
  assert.deepEqual(list(loose).lines.filter((l) => l.group === 'bar').map((l) => l.key).sort(), ['bar:aluminium:12:2', 'bar:aluminium:24:2'])
  assert.ok(orderNotes(list(loose), orderText(de, 'de')).some((n) => n.includes('„Ein Stück mit“')), 'the note names the field on the part\'s card')
  assert.equal(de('modelling.piece.label'), 'Ein Stück mit')
  assert.equal(en('modelling.piece.label'), 'One piece with')
  // two battens glued along their length are sawn as two battens (decision 0455); a list of battens needs no note
  const batten = { materialId: 'fichte' }
  const glued = project([box('l1', 0, 35, 0, 55, 0, 800, batten), box('l2', 35, 70, 0, 55, 0, 800, batten)],
    { joints: [{ id: 'j', type: 'glued', boardA: 'l1', boardB: 'l2', position: { x: 35, y: 27, z: 400 }, fasteners: [] }] })
  assert.deepEqual(supplyUnits(glued.assemblies[0].boards).map((u) => [u.ids, u.width, u.thickness]), [[['l1'], 55, 35], [['l2'], 55, 35]])
  assert.ok(!list(glued).notes.includes('onePiece'))
  // said to be one piece, they are one flat bar of the section they make
  const one = project([box('l1', 0, 35, 0, 55, 0, 800, batten), box('l2', 35, 70, 0, 55, 0, 800, { ...batten, pieceOf: 'l1' })])
  assert.deepEqual(list(one).lines.filter((l) => l.group === 'bar').map((l) => l.key), ['bar:fichte:70:55'])
  // from sheet material the plates are what is cut: the sheet is bought, whatever it is made into
  const ply = project([box('a', 0, 18, 0, 200, 0, 800, { materialId: 'multiplex-birke' }), box('b', 18, 200, 0, 18, 0, 800, { materialId: 'multiplex-birke', pieceOf: 'a' })])
  assert.deepEqual(list(ply).lines.map((l) => [l.group, l.partIds.sort()]), [['sheet', ['a', 'b']]])
  // so it is two parts to cut: the steps join them (onePartOf), and no list says that they are not to be cut one by one
  assert.deepEqual([...onePartOf(ply)], [])
  assert.deepEqual(cutList(ply, DEFAULT_CUT_LIST_VIEW, de, 'de').rawRows.map((r) => r.machLabel), ['b', 'a'].map((n, i) => `gehört mit Regal ${2 - i} ${n} zu einem Stück; die Listen führen jede Platte einzeln`))
  // the same as a strip of aluminium, which comes as bars, is one
  assert.deepEqual([...onePartOf(project(angle('links', 0, 460), ALU_BARS))], [['links-steht', 'links-steht'], ['links-liegt', 'links-steht']])
})

test('a piece of which one plate is sawn and one bought ready is counted plate by plate, and that is said', () => {
  const p = project(angle('links', 0, 460).map((b, i) => (i ? { ...b, origin: 'ready' } : b)), ALU_BARS)
  assert.deepEqual(pieces(p.assemblies[0].boards).pieces[0].problems, ['supply'])
  assert.deepEqual(list(p).lines.map((l) => [l.group, l.partIds]).sort(), [['bar', ['links-steht']], ['item', ['links-liegt']]])
  assert.equal(crossCheckOutputs(p, de, 'de').differences, 0)
  assert.match(de('modelling.piece.problem.supply', { part: 'Regal 1' }), /^Regal 1: .*Herkunft/)
})

test('a piece of which one plate waits for the site survey waits as a whole, and one from two places is counted plate by plate', () => {
  const of = (main, foot) => project(angle('links', 0, 460).map((b, i) => ({ ...b, origin: i ? foot : main })), ALU_BARS)
  // whichever plate it is: the profile is bought at the length measured on site, so it is not ready to order yet
  for (const p of [of(undefined, 'survey'), of('survey', undefined), of('survey', 'stock')]) {
    assert.deepEqual(pieces(p.assemblies[0].boards).pieces[0].problems, [])
    const l = list(p)
    assert.deepEqual(l.lines.map((x) => [x.group, x.qty, x.plates, x.partIds]), [['survey', 1, 2, ['links-steht', 'links-liegt']]])
    assert.equal(orderLineCells(l.lines[0], orderText(de, 'de')).state, 'offen: nach dem Aufmaß')
    assert.equal(crossCheckOutputs(p, de, 'de').differences, 0)
  }
  // bought and from stock: it cannot be both, so it is counted plate by plate, and the list of findings says why
  const mix = of(undefined, 'stock')
  const found = pieces(mix.assemblies[0].boards)
  assert.deepEqual(found.pieces[0].problems, ['origin'])
  assert.deepEqual(list(mix).lines.map((l) => [l.group, l.partIds]), [['bar', ['links-steht']], ['stock', ['links-liegt']]])
  assert.equal(crossCheckOutputs(mix, de, 'de').differences, 0)
  assert.match(pieceProblemTexts(found, de, String).map((x) => x.text).join(), /verschiedene Herkunft .* allen Platten dieselbe Herkunft geben/)
  // no origin said is bought, so the two are the same
  assert.deepEqual(pieces(of(undefined, 'purchase').assemblies[0].boards).pieces[0].problems, [])
})

test('every part that counts is in exactly one line of the list, whatever it is made of and however it comes', () => {
  const wood = { materialId: 'fichte' }, ply = { materialId: 'multiplex-birke' }
  const p = project([
    box('s1', 0, 18, 0, 700, 0, 300, ply), box('s2', 0, 18, 0, 700, 0, 300, { ...ply, origin: 'stock' }), box('s3', 0, 18, 0, 9000, 0, 300, ply),
    box('l1', 0, 45, 0, 45, 0, 900, wood), box('l2', 0, 45, 0, 45, 0, 9000, wood), box('l3', 0, 45, 0, 45, 0, 900, { ...wood, origin: 'stock' }),
    box('stein', 0, 600, 0, 30, 0, 600, { materialId: 'granit' }), box('stein2', 0, 600, 0, 30, 0, 600, { materialId: 'granit', origin: 'stock' }), box('stein3', 0, 600, 0, 30, 0, 600, { materialId: 'granit', origin: 'supplier' }),
    box('kork', 0, 600, 0, 4, 0, 600, { materialId: 'muster-kork' }), box('stueck', 0, 200, 0, 20, 0, 200, { materialId: 'muster-stueck' }), box('nachmass', 0, 600, 0, 18, 0, 40, { ...ply, origin: 'survey' }),
    box('griff', 0, 100, 0, 10, 0, 10, { role: 'bought' }), box('griff2', 0, 100, 0, 10, 0, 10, { origin: 'ready' }), ...tray(), ...angle('links', 0, 460), ...angle('rechts', 50, 460, { origin: 'survey' }),
    box('streu', 0, 40, 0, 3, 0, 500, { pieceOf: 'gibt-es-nicht' })
  ], {
    customMaterials: ['muster-kork', 'muster-stueck'].map((id) => ({ id, name: id, nameEn: id, category: 'panel', density: 400, color: '#aa8866', eModul: 100, bendingStrength: 1 })),
    materialStock: { ...ALU_BARS.materialStock, 'muster-kork': [{ kind: 'area' }], 'muster-stueck': [{ kind: 'piece' }] }
  })
  const l = list(p)
  const lists = l.lines.filter((x) => !['hardware', 'fastener', 'consumable'].includes(x.group))
  assert.ok(new Set(lists.map((x) => x.group)).size >= 8, [...new Set(lists.map((x) => x.group))].join(' '))
  const all = lists.flatMap((x) => x.partIds)
  const want = p.assemblies[0].boards.map((b) => b.id)
  assert.deepEqual([...all].sort(), [...want].sort(), 'none missing, none twice')
  assert.equal(crossCheckOutputs(p, de, 'de').differences, 0)
  // the CSV holds the lines the list holds, and the sum is theirs
  const csv = orderListCsv(l, orderFieldsOf(l), { t: de, lang: 'de', release: releaseMarkOf(p, de, 'de'), csvDelimiter: '|' })
  assert.equal(csv.split('\n').filter((row) => row.split('|').length === 8).length, l.lines.length + 2, 'the heads, the lines and the sum')
  assert.equal(l.total, Math.round(l.lines.reduce((s, x) => s + (x.total ?? 0), 0) * 100) / 100)
})

test('a line of several parts says each open entry once, by what is open about it', () => {
  const note = (...notOk) => ({ checks: [], notOk: notOk.map(([kind, text, ids]) => ({ kind, text, ids })) })
  assert.deepEqual(notOkOf([
    note(['unchecked', 'ungeprüft: E3, E12', ['E3', 'E12']], ['outdated', 'veraltet: E3', ['E3']]),
    note(['unchecked', 'ungeprüft: E3, E4', ['E3', 'E4']])
  ]), ['ungeprüft: E3, E4, E12', 'veraltet: E3'])
  assert.deepEqual(notOkOf([note(['unchecked', 'ohne Kennung', undefined]), note(['unchecked', 'ohne Kennung', undefined])]), ['ohne Kennung'])
})
