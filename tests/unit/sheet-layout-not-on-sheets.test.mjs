// The sheet layout shows sheets; what is not on sheets is one folded line per reason, with its count (decision 0394).
// Before: below the materials and their sheets stood up to six paragraphs of part names, one per reason a part is not
// laid out on a sheet — on a large project over a hundred names at the foot of a narrow column that scrolls. And the
// print named the parts cut from bar stock, a paragraph of names, and said nothing of the other five reasons.
// Known answers on an invented kitchen run "Musterzeile" with a part for each reason: an oven (not sawn), three battens
// (bar stock), a stone top (cut by the supplier), four shims (by the piece), a cork mat (by the m²) and a top that is
// made after a survey, beside two chipboard shelves that are laid out.
//  - the groups: per reason, in the order the reasons are said, every part with its label, none twice, none missing;
//  - the print — the binder's sheet layout section, which is also "print all sheets" and the export command's file —
//    says each reason once with its count and the output its parts stand in, and names none of those parts;
//  - a project with nothing left out prints no such line;
//  - the panel: the lines stand outside the scroll box of the sheets' list, fold by a button, name their parts in
//    rows that are linked to the model, and the warning for parts that fit no sheet is as it was.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { app, translator } from '../../scripts/lib/app.mjs'
import { srcPath } from './src-paths.mjs'

const { nestingLayout, leftOutGroups, leftOutLine, leftOutWhere, notOnSheetsLines, LEFT_OUT_STANDS_IN } = await app('renderer/src/utils/nestingDocument.ts')
const { LEFT_OUT_REASONS } = await app('renderer/src/utils/nesting.ts')
const { nestingPrintHtml, documentSet, defaultDocumentSettings } = await app('renderer/src/utils/documentSet.ts')
const { DEFAULT_ROWS } = await app('renderer/src/utils/drillings.ts')
const { partLabels } = await app('renderer/src/utils/partLabel.ts')
const { releaseMarkOf } = await app('renderer/src/utils/releaseText.ts')
const { validateProject } = await app('renderer/src/utils/validateProject.ts')
const de = await translator('de'), en = await translator('en')

const part = (id, name, materialId, width, height, depth, extra = {}) => ({ id, name, width, height, depth, position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, materialId, color: '#d2b48c', ...extra })
const cork = { id: 'kork', name: 'Kork', nameEn: 'Cork', category: 'panel', density: 200, eModul: 50, bendingStrength: 1, defaultThickness: [4], color: '#c96', grain: false }
const shim = { id: 'keil', name: 'Keil', nameEn: 'Shim', category: 'panel', density: 500, eModul: 1000, bendingStrength: 5, defaultThickness: [5], color: '#ca8', grain: false }
const SHELVES = [part('boden', 'Boden', 'spanplatte', 800, 18, 560), part('fach', 'Fachboden', 'spanplatte', 800, 18, 500)]
const LEFT_OUT = [
  part('ofen', 'Backofen', 'stahl', 595, 595, 560, { role: 'appliance' }),
  part('latte1', 'Latte vorn', 'fichte', 1200, 40, 60), part('latte2', 'Latte hinten', 'fichte', 1200, 40, 60), part('latte3', 'Latte quer', 'fichte', 500, 40, 60),
  part('stein', 'Arbeitsplatte', 'granit', 1200, 30, 600),
  ...[1, 2, 3, 4].map((n) => part(`keil${n}`, `Keil ${n}`, 'keil', 60, 5, 40)),
  part('matte', 'Korkmatte', 'kork', 600, 4, 300),
  part('aufmass', 'Abdeckplatte', 'eiche', 2400, 38, 620, { origin: 'survey' })
]
const run = (boards) => validateProject({
  id: 'zeile', name: 'Musterzeile', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  customMaterials: [cork, shim], materialStock: { keil: [{ kind: 'piece' }], kork: [{ kind: 'area' }] },
  assemblies: [{ id: 'z', name: 'Zeile', visible: true, joints: [], boards }]
})
const SHEET = { widthMm: 2800, heightMm: 2070, kerfMm: 3 }
const print = (p, t = de, lang = 'de') => nestingPrintHtml(p, { t, lang, release: releaseMarkOf(p, t, lang), date: new Date('2026-01-02T12:00:00'), rows: { ...DEFAULT_ROWS } })
/** The print's paragraph of what is not on sheets, as its lines */
const said = (html) => (html.match(/<p class="muted" data-not-on-sheets>(.*?)<\/p>/s)?.[1] ?? '').split('<br>').filter(Boolean)

test('the parts not on sheets, per reason in the order the reasons are said, each with its label', () => {
  const p = run([...SHELVES, ...LEFT_OUT])
  const result = nestingLayout(p, SHEET)
  const groups = leftOutGroups(result, partLabels(p.assemblies))
  assert.deepEqual(groups.map((g) => [g.reason, g.parts.length]), [['notSawn', 1], ['barStock', 3], ['supplierCut', 1], ['piece', 4], ['area', 1], ['survey', 1]])
  assert.deepEqual(groups.map((g) => g.reason), LEFT_OUT_REASONS.filter((r) => groups.some((g) => g.reason === r)))
  assert.deepEqual(groups[1].parts, [
    { boardId: 'latte1', label: 'Zeile 4', name: 'Latte vorn' }, { boardId: 'latte2', label: 'Zeile 5', name: 'Latte hinten' }, { boardId: 'latte3', label: 'Zeile 6', name: 'Latte quer' }
  ])
  // every part that is on no sheet is in exactly one group, and no part of a sheet is
  const listed = groups.flatMap((g) => g.parts.map((x) => x.boardId))
  assert.deepEqual([...listed].sort(), LEFT_OUT.map((b) => b.id).sort())
  assert.equal(new Set(listed).size, listed.length)
  // a reason without parts is no group; nothing left out: none
  assert.deepEqual(leftOutGroups(nestingLayout(run([...SHELVES, LEFT_OUT[0]]), SHEET), new Map()).map((g) => [g.reason, g.parts.map((x) => x.label)]), [['notSawn', ['']]])
  assert.deepEqual(leftOutGroups(nestingLayout(run(SHELVES), SHEET), new Map()), [])
})

test('the print says each reason with its count and where its parts stand, and names none of them', () => {
  const p = run([...SHELVES, ...LEFT_OUT])
  const html = print(p)
  assert.deepEqual(said(html), [
    'Nicht auf Platten:',
    '1 Teil nicht gesägt (Einbaugerät, Kaufteil), in der Zuschnittliste unter „Nicht gesägt“',
    '3 Teile aus Stangenware, im Stangenplan',
    '1 Teil vom Lieferanten zugeschnitten, in der Bestellliste',
    '4 Teile als Stückware, in der Bestellliste',
    '1 Teil als Ware nach m², in der Bestellliste',
    '1 Teil nach Aufmaß, später zugeschnitten, in der Bestellliste'
  ])
  assert.deepEqual(said(print(p, en, 'en')), [
    'Not on sheets:',
    '1 part not sawn (appliance, bought part), in the cut list under “Not sawn”',
    '3 parts from bar stock, in the bar plan',
    '1 part cut by the supplier, in the order list',
    '4 parts bought by the piece, in the order list',
    '1 part bought by the m², in the order list',
    '1 part after a site survey, cut later, in the order list'
  ])
  // the lines are the builder's, the same for the window's print and the export command's file
  assert.deepEqual(said(html), notOnSheetsLines(nestingLayout(p, SHEET), de))
  const set = documentSet(p, defaultDocumentSettings(p), { t: de, lang: 'de' }, ['nesting'])
  assert.deepEqual(said(set.files.find((f) => f.format === 'html').content), said(html))
  // paper cannot unfold, and a hundred names say nothing the bar plan does not: no left-out part is named on it,
  // while the parts on the sheets still are
  for (const b of LEFT_OUT) assert.ok(!html.includes(b.name), `${b.name} is named in the print of the sheets`)
  assert.match(html, /Fachboden/)
  // each line says one output a person can open, and every reason there is has one
  for (const line of said(html).slice(1)) assert.match(line, /Zuschnittliste|Stangenplan|Bestellliste/)
  assert.deepEqual(Object.keys(LEFT_OUT_STANDS_IN).sort(), [...LEFT_OUT_REASONS].sort())
  assert.deepEqual(LEFT_OUT_REASONS.map((r) => leftOutWhere(r, de)), ['in der Zuschnittliste unter „Nicht gesägt“', 'im Stangenplan', 'in der Bestellliste', 'in der Bestellliste', 'in der Bestellliste', 'in der Bestellliste'])
  assert.equal(leftOutLine({ reason: 'barStock', parts: [{}, {}] }, en), '2 parts from bar stock, in the bar plan')
})

test('a project with every part on a sheet prints no such line', () => {
  const p = run(SHELVES)
  assert.deepEqual(notOnSheetsLines(nestingLayout(p, SHEET), de), [])
  assert.doesNotMatch(print(p), /data-not-on-sheets|Nicht auf Platten/)
})

const ROOT = srcPath('../../src/renderer/src/', import.meta.url)
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8')

test('the panel: the lines outside the list\'s scroll box, folded by a button, their rows linked; the warning as it was', () => {
  const panel = read('components/panels/NestingPanel.tsx')
  // the list of materials and sheets scrolls in its own box; the section of what is not on sheets comes after it closes
  const nav = panel.indexOf('<nav '), navEnd = panel.indexOf('</nav>'), section = panel.indexOf('data-testid="nesting-left-out"')
  assert.ok(nav > 0 && navEnd > nav && section > navEnd, 'the section stands after the list\'s scroll box, not in it')
  assert.match(panel.slice(nav, navEnd), /overflow-y-auto/)
  assert.doesNotMatch(panel.slice(nav, navEnd), /leftOut/)
  // one fold per reason from the one builder, with its count; rows that name their part for the docked link
  const fold = panel.slice(section)
  assert.match(panel, /leftOutGroups\(result, labels\)/)
  assert.match(fold, /<FoldButton /)
  assert.match(fold, /data-count=\{g\.parts\.length\}/)
  assert.match(fold, /data-part-id=\{p\.boardId\}/)
  // no paragraph of names any more
  assert.doesNotMatch(panel, /partTitle\(labels\.get\(p\.boardId\), p\.name\)\)\.join\(', '\)/)
  // the parts that fit no sheet are no such list: a warning on their material, in the list, as before
  assert.match(panel.slice(nav, navEnd), /data-testid="nesting-unplaced">⚠ \{ot\('dlg\.unplaced', \{ count: g\.unplacedCount \}\)\}: \{unplacedNames\(g\)\}/)
})

test('every German text about what is not on sheets calls the sheet layout "Plattenbelegung", and no bar a "Stab"', () => {
  const nesting = JSON.parse(read('i18n/de.json')).nesting
  const texts = [nesting.notOnSheets, nesting.leftOutHint, ...Object.values(nesting.leftOut), ...Object.values(nesting.leftOutShort), ...Object.values(nesting.standsIn)].join(' | ')
  assert.doesNotMatch(texts, /Plattenzuschnitt|Stab/)
})
