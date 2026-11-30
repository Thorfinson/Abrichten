// The sheet layout (decision 0333). A piece's big label is its part's number — the label the cutting list gives it,
// the assembly's short word and the part's number ("Schrank 2") — and the part's name is the small line; the same on
// the screen, in the SVG a sheet is exported as, and on the printed sheets. And the layout says one measure of how well
// the sheets are used, the waste: per sheet, per material and in total. Invented data: a cabinet "Musterschrank".
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

import { app, translator } from '../../scripts/lib/app.mjs'
import { srcPath } from './src-paths.mjs'

const { nestingLayout, nestingSheetSvg, nestingFiles, sheetWaste, groupWaste, totalWaste, percentText } = await app('renderer/src/utils/nestingDocument.ts')
const { nestingPrintHtml } = await app('renderer/src/utils/documentSet.ts')
const { cutList, DEFAULT_CUT_LIST_VIEW } = await app('renderer/src/utils/cutListDocument.ts')
const { DEFAULT_BAR_SETTINGS } = await app('renderer/src/utils/barCutting.ts')
const { DEFAULT_ROWS } = await app('renderer/src/utils/drillings.ts')
const { partLabels } = await app('renderer/src/utils/partLabel.ts')
const { releaseMarkOf } = await app('renderer/src/utils/releaseText.ts')
const de = await translator('de')

const board = (id, partNo, name, w, d) => ({ id, partNo, name, width: w, height: 19, depth: d, position: { x: 0, y: partNo * 40, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', color: '#d2b48c' })
const project = {
  id: 'ms', name: 'Musterschrank', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  workshopSettings: { sheetWidthMm: 2000, sheetHeightMm: 1000 },
  assemblies: [
    // the assembly's name is "Schrank oben links": its short word, and so its parts' numbers, start with "Schrank"
    { id: 's', name: 'Schrank oben links', visible: true, joints: [], boards: [
      board('a', 1, 'Musterseite links', 1000, 1000), board('b', 2, 'Musterboden unten', 1000, 500), board('c', 3, 'Musterdeckel', 1500, 800)
    ] }
  ]
}
const SHEET = { widthMm: 2000, heightMm: 1000, kerfMm: 0 }
const release = releaseMarkOf(project, de, 'de')
const labels = partLabels(project.assemblies)
/** The texts of a sheet's SVG, in order, each with its font size */
const texts = (svg) => [...svg.matchAll(/<text [^>]*font-size="([\d.]+)"[^>]*>([^<]*)<\/text>/g)].map((m) => ({ size: Number(m[1]), text: m[2] }))

test('a piece\'s big label is the part\'s number as the cutting list has it, its name the small line', () => {
  const cut = cutList(project, DEFAULT_CUT_LIST_VIEW, DEFAULT_BAR_SETTINGS, de, 'de')
  const cutLabels = new Map(cut.sorted.map((r) => [r.name, r.labels[0]]))
  assert.deepEqual([...cutLabels], [['Musterseite links', 'Schrank 1'], ['Musterboden unten', 'Schrank 2'], ['Musterdeckel', 'Schrank 3']])
  const result = nestingLayout(project, SHEET)
  const seen = new Map()
  for (const g of result.groups) {
    g.sheets.forEach((sheet, i) => {
      const found = texts(nestingSheetSvg(g, i, labels, de, release, false))
      for (const p of sheet.placed) {
        const label = found.find((x) => x.text.replace(' ↺', '') === cutLabels.get(p.name))
        const name = found.find((x) => x.text === p.name)
        assert.ok(label, `${p.name}: its label ${cutLabels.get(p.name)} stands on the sheet`)
        assert.ok(name, `${p.name}: its name stands on the sheet`)
        assert.ok(label.size > name.size * 1.5, `${p.name}: the label (${label.size}) is the big line, the name (${name.size}) the small one`)
        seen.set(p.name, label.text.replace(' ↺', ''))
      }
      // the assembly's name is nowhere on the sheet: the big label is no assembly name
      assert.ok(!found.some((x) => x.text.includes('Schrank oben links')))
    })
  }
  assert.deepEqual([...seen].sort(), [...cutLabels].sort(), 'every part of the cutting list lies on a sheet under its own label')
})

test('the exported SVG and the printed sheets carry the same labels', () => {
  const files = nestingFiles(project, SHEET, { t: de, release })
  const print = nestingPrintHtml(project, { t: de, lang: 'de', release, date: new Date('2026-01-02T12:00:00'), rows: { ...DEFAULT_ROWS }, sheet: SHEET })
  for (const label of ['Schrank 1', 'Schrank 2', 'Schrank 3']) {
    assert.equal(files.filter((f) => texts(f.svg).some((x) => x.text.replace(' ↺', '') === label)).length, 1, `${label} in one exported sheet`)
    assert.equal((print.match(new RegExp(`font-weight="bold"[^>]*>${label}( ↺)?</text>`, 'g')) ?? []).length, 1, `${label} once on the printed sheets, as the bold line`)
  }
  assert.equal((print.match(/data-nesting-sheet/g) ?? []).length, files.length)
})

test('the waste: per sheet, per material and in total, one measure', () => {
  const result = nestingLayout(project, SHEET)
  const [g] = result.groups
  // 1.0 + 0.5 + 1.2 m² of parts on two sheets of 2 m²
  assert.equal(g.sheets.length, 2)
  const perSheet = g.sheets.map(sheetWaste)
  const used = g.sheets.map((s) => s.placed.reduce((sum, p) => sum + p.w * p.h, 0) / 2_000_000)
  perSheet.forEach((w, i) => assert.ok(Math.abs(w - (1 - used[i])) < 1e-9))
  assert.ok(Math.abs(groupWaste(g) - (1 - 2.7 / 4)) < 1e-9, `the group's waste ${groupWaste(g)}`)
  assert.ok(Math.abs(totalWaste(result) - 0.325) < 1e-9, `the total waste ${totalWaste(result)}`)
  // the sheets' own wastes average to the group's (sheets of one size)
  assert.ok(Math.abs((perSheet[0] + perSheet[1]) / 2 - groupWaste(g)) < 1e-9)
  assert.equal(percentText(totalWaste(result), 'de', 1), '32,5 %')
  // a sheet without a size, an empty sheet: no negative and no impossible share
  assert.equal(sheetWaste({ width: 0, height: 0, placed: [] }), 0)
  assert.equal(sheetWaste({ width: 1000, height: 1000, placed: [] }), 1)
  assert.equal(sheetWaste({ width: 100, height: 100, placed: [{ w: 100, h: 100 }, { w: 50, h: 50 }] }), 0)
})

test('the panel says the waste and no second measure: "efficiency" is gone from the screen', async () => {
  const panel = await readFile(srcPath('../../src/renderer/src/components/panels/NestingPanel.tsx', import.meta.url), 'utf8')
  assert.doesNotMatch(panel, /nesting\.efficiency|overallEfficiency|\.efficiency\b/, 'the panel reads the waste (utils/nestingDocument), not the yield')
  assert.match(panel, /totalWaste\(result\)/)
  assert.match(panel, /sheetWaste\(currentSheet\)/)
  assert.match(panel, /groupWaste\(g\)/)
  // neutral: the waste is a figure, not a state (decision 0268)
  assert.doesNotMatch(panel.split('\n').filter((l) => /Waste\(/.test(l)).join('\n'), /STATE_CLASSES|text-state|text-danger/)
})
