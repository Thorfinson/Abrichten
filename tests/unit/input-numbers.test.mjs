// Prüffälle mit bekannter Antwort: Eine Zahl bleibt, wie der Mensch sie eingegeben hat.
// Vorher: Das Positionsfeld ignorierte das Komma und rundete auf ganze mm,
// „1.200“ wurde 1,2 mm, ein Klick auf den 3D-Griff rundete alle drei Richtungen, Maßlinien zeigten 6,5 mm als „7 mm“.
// Wahrheit: die Eingabe selbst. Eine Regel für alle Felder (utils/units.ts parseNumber), ein Wächter für neue Felder.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { srcPath, relative } from './src-paths.mjs'

registerHooks({
  resolve(spec, ctx, next) {
    try { return next(spec, ctx) } catch (e) {
      if (spec.startsWith('.') && !/\.\w+$/.test(spec)) return next(spec + '.ts', ctx)
      throw e
    }
  }
})
const units = await import('../../src/renderer/src/utils/units.ts')
const release = await import('../../src/renderer/src/utils/handleRelease.ts')
const validate = await import('../../src/renderer/src/utils/validateProject.ts')

test('parseNumber liest, was ein deutscher oder englischer Mensch meint', () => {
  const cases = {
    '472,3': 472.3, '1243.5': 1243.5, '212.5': 212.5, '6,5': 6.5, '1.5': 1.5, '1.50': 1.5, '10.25': 10.25,
    '1.234,5': 1234.5, '1,234.5': 1234.5, '1.234.567': 1234567, '0.125': 0.125, '0,125': 0.125,
    '-20': -20, '−20': -20, ' 18 ': 18, '1 200': 1200, '1 200': 1200, '12 mm': 12, '12mm': 12, '0': 0,
  }
  for (const [text, want] of Object.entries(cases)) assert.equal(units.parseNumber(text), want, `„${text}“`)
  for (const bad of ['', '  ', 'abc', '12abc', '1,2,3', '1.2.3', '=H+20', '1e3', '--1', ',', '.'])
    assert.equal(units.parseNumber(bad), null, `„${bad}“ ist keine Zahl`)
  // mehrdeutig, nie raten: ein Trennzeichen mit genau drei Ziffern danach
  for (const amb of ['1.200', '12.000', '1.125', '212.500', '1,000', '12,125'])
    assert.equal(units.parseNumber(amb), null, `„${amb}“ ist mehrdeutig und wird abgelehnt`)
})

test('parseInput nutzt dieselbe Regel und rechnet die Einheit um', () => {
  assert.equal(units.parseInput('1.200', 'mm'), null)
  assert.equal(units.parseInput('1200', 'mm'), 1200)
  assert.equal(units.parseInput('472,3', 'mm'), 472.3)
  assert.ok(Math.abs(units.parseInput('47,23', 'cm') - 472.3) < 1e-9)
  assert.equal(units.parseInput('12abc', 'mm'), null)
})

test('Maße in mm werden mit Zehnteln angezeigt, ganze Zahlen ohne Komma', () => {
  assert.equal(units.formatValue(6.5, 'mm', 'de'), '6,5 mm')
  assert.equal(units.formatValue(0.4, 'mm', 'de'), '0,4 mm')
  assert.equal(units.formatValue(437.4, 'mm', 'de'), '437,4 mm')
  assert.equal(units.formatValue(7, 'mm', 'de'), '7 mm')
  assert.equal(units.formatValue(6.5, 'mm', 'en'), '6.5 mm')
  assert.equal(units.formatValue(1200, 'mm', 'de'), '1.200 mm')
  assert.equal(units.formatValue(-0.04, 'mm', 'de'), '0 mm', 'kein „-0 mm“')
  assert.equal(units.numberFieldValue(''), null, 'leeres Browser-Zahlenfeld ist keine 0')
  assert.equal(units.numberFieldValue('12.125'), 12.125, 'Browser liefert Punkt-Dezimal')
})

test('Griff loslassen: gerundet wird die gezogene Strecke, nie die Lage', () => {
  const start = { x: 0, y: 124.5, z: 1243.5 }
  assert.deepEqual(release.releaseMove(start, { x: 0, y: 0, z: 0 }, null), start, 'bloßer Klick ändert nichts')
  assert.deepEqual(release.releaseMove(start, { x: 0, y: 32.3, z: 1e-12 }, null), { x: 0, y: 156.5, z: 1243.5 }, 'halber mm bleibt')
  assert.deepEqual(release.releaseMove(start, { x: 0.4, y: 0, z: 0 }, null), start, 'Zittern unter 0,5 mm ändert nichts')
  assert.deepEqual(release.releaseMove(start, { x: 0, y: 32, z: 0 }, 10), { x: 0, y: 160, z: 1243.5 }, 'mit Raster rastet die bewegte Achse ein')
  const dims = { width: 600, height: 710, depth: 6.5 }
  assert.deepEqual(release.releaseScale(dims, { x: 1, y: 1, z: 1 }), dims, 'Klick auf den Größen-Griff ändert nichts')
  assert.deepEqual(release.releaseScale(dims, { x: 1.1, y: 1, z: 1 }), { width: 660, height: 710, depth: 6.5 })
  assert.deepEqual(release.releaseScale(dims, { x: 1, y: 1, z: 1.00001 }), dims, 'Zittern am Größen-Griff ändert 6,5 nicht')
  assert.deepEqual(release.releaseRotate({ x: 0, y: 30.5, z: 0 }, { x: 0, y: 30.5, z: 0 }, 'y'), { x: 0, y: 30.5, z: 0 })
  assert.deepEqual(release.releaseRotate({ x: 0, y: 30.5, z: 0 }, { x: 0, y: 44.7, z: 1e-9 }, 'y'), { x: 0, y: 44.5, z: 0 }, 'gedrehte Achse: ganze Grad gedreht')
  // die 3D-Bibliothek schreibt dieselbe Lage mit anderen Winkeln: die nicht gedrehte Achse bleibt genau
  assert.deepEqual(release.releaseRotate({ x: 0, y: 200.5, z: 0 }, { x: -170, y: -20.5, z: -180 }, 'x'), { x: -170, y: -20.5, z: -180 })
})

// Wächter: Eingabefelder lesen Zahlen nur über parseNumber (Textfeld) oder numberFieldValue (Browser-Zahlenfeld).
// Jede bekannte Ausnahme steht hier mit Grund und gilt nur für Zeilen, auf die ihr Muster passt.
const AUSNAHMEN = {
  'components/panels/BoringPanel.tsx': [/Number\(e\.target\.value\)/, 'Browser-Zahlenfeld (type=number); leer ergibt 0, offen'],
  'components/panels/DrawerCalcPanel.tsx': [/setSlideLength\(Number\(e\.target\.value\)\)/, 'Auswahlliste (select) der Schienenlänge'],
  'components/panels/TolerancePanel.tsx': [/Number\(e\.target\.value\)/, 'Browser-Zahlenfeld (type=number); offen'],
  'components/panels/HingeCalcPanel.tsx': [/Number\(e\.target\.value\)/, 'Rechner-Eingaben type=number, nicht im Projekt; offen'],
  'components/panels/NestingPanel.tsx': [/Number\(e\.target\.value\)/, 'Browser-Zahlenfeld (type=number); leer ergibt 0, offen'],
  'components/panels/BarCutPlan.tsx': [/Number\(e\.target\.value\)/, 'Browser-Zahlenfeld (type=number); offen'],
  'components/layout/StatusBar.tsx': [/setSnapSize\(Number\(e\.target\.value\)\)/, 'Auswahl der Rasterweite (select)'],
}
// Die Textregel an einem Browser-Zahlenfeld liest „12.125“ als 12125: nur geprüfte Dateien haben beides
const BEIDES_GEPRUEFT = { 'components/panels/HardwarePanel.tsx': 'Spaltbereich ist ein Textfeld (parseNumber), Bohrung und Preis sind Zahlenfelder (numberFieldValue)' }
test('Wächter: kein Eingabefeld liest Zahlen an parseNumber vorbei', async () => {
  const root = srcPath('../../src/renderer/src/components/', import.meta.url)
  const files = []
  const walk = async (d) => { for (const e of await readdir(d, { withFileTypes: true })) e.isDirectory() ? await walk(join(d, e.name)) : /\.tsx?$/.test(e.name) && files.push(join(d, e.name)) }
  await walk(root)
  const funde = []
  for (const f of files) {
    const rel = 'components/' + relative(root, f)
    const text = await readFile(f, 'utf8')
    text.split('\n').forEach((l, i) => {
      if (!/\bparseFloat\s*\(|\bparseInt\s*\(|\bNumber\s*\((?!\.)|\+\s*e\.target\.value/.test(l)) return
      if (AUSNAHMEN[rel] && AUSNAHMEN[rel][0].test(l)) return
      funde.push(`${rel}:${i + 1}: ${l.trim().slice(0, 90)}`)
    })
    if (/\bparseNumber\(/.test(text) && /type="number"/.test(text) && !BEIDES_GEPRUEFT[rel]) funde.push(`${rel}: parseNumber in einer Datei mit Browser-Zahlenfeldern – numberFieldValue?`)
  }
  assert.deepEqual(funde, [], 'Zahlen aus Eingaben bitte mit parseNumber lesen:\n' + funde.join('\n'))
})

// Listen von Zahlen, etwa die Standard-Dicken eines Werkstoffs (E36, S25): „;“ trennt, ebenso ein Komma mit
// Leerzeichen danach; ein Komma zwischen Ziffern ist ein Dezimalkomma. Früher wurde an jedem Komma getrennt:
// „6,5“ wurde 6 und 5. Eine Regel an einem Ort (utils/units parseNumberList); was nicht passt, wird genannt.
test('eine Liste trennt an „;“ und an „, “, das Komma zwischen Ziffern ist dezimal', () => {
  const list = (s, accept) => units.parseNumberList(s, accept)
  assert.deepEqual(list('18; 22; 6,5'), { values: [18, 22, 6.5], bad: null })
  assert.deepEqual(list('18,5; 22'), { values: [18.5, 22], bad: null })
  assert.deepEqual(list('18, 22, 25'), { values: [18, 22, 25], bad: null })     // wie die App sie zeigt, wie ältere Fassungen sie schrieben
  assert.deepEqual(list('6,5'), { values: [6.5], bad: null })                   // nicht 6 und 5
  assert.deepEqual(list('6.5; 19,5;'), { values: [6.5, 19.5], bad: null })
  assert.deepEqual(list('18.5;22 ; 25'), { values: [18.5, 22, 25], bad: null })
  assert.equal(list('18,22,25').bad, '18,22,25')                                // mehrdeutig: abgelehnt
  assert.equal(list('1,000').bad, '1,000')                                      // nie geraten
  assert.equal(list('18; 1.200').bad, '1.200')                                  // wie parseNumber
  assert.deepEqual(list('18; abc; 25'), { values: [18], bad: 'abc' })           // genannt, nicht weggelassen
  assert.equal(list('18 22').bad, '18 22', 'zwei Dicken oder 1822? weder getrennt noch zusammengelesen')
  assert.equal(list('18; 1 200').bad, '1 200', 'Tausender oder zwei Einträge: abgelehnt')
  assert.deepEqual(list(''), { values: [], bad: null })
  // eine Dicke ist ein Maß, das die Datei nimmt (über 0, höchstens 100 m), wie beim Laden
  assert.equal(list('18;0', validate.isDimension).bad, '0')
  assert.equal(list('18; -3', validate.isDimension).bad, '-3')
  assert.equal(list('18; 100001', validate.isDimension).bad, '100001')
  assert.deepEqual(list('18; 0', () => true), { values: [18, 0], bad: null }, 'ohne Bedingung zählt jede Zahl')
})

test('der Werkstoff-Dialog liest die Dicken mit parseNumberList, nicht mit parseFloat', async () => {
  const text = await readFile(srcPath('../../src/renderer/src/components/panels/MaterialsPanel.tsx', import.meta.url), 'utf8')
  assert.match(text, /parseNumberList\(/)
  assert.doesNotMatch(text, /split\(','\)/)
  // eine Regel an einem Ort: kein zweiter Leser für Dicken neben ihr
  const materials = await readFile(srcPath('../../src/renderer/src/data/materials.ts', import.meta.url), 'utf8')
  assert.doesNotMatch(materials + text, /parseThicknessList|\.split\([^)]*;/)
})
