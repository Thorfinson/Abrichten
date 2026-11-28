// The measurements CSV follows the CSV separator setting and the app's language, like the cut list, cost
// and boring exports (E35). Before, it always used ";" and English headers, and a German decimal comma in
// an unquoted cell split it in two when "," was the separator.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { readFile } from 'node:fs/promises'
import { srcPath } from './src-paths.mjs'

registerHooks({
  resolve(spec, ctx, next) {
    try { return next(spec, ctx) } catch (e) {
      if (spec.startsWith('.') && !/\.\w+$/.test(spec)) return next(spec + '.ts', ctx)
      throw e
    }
  }
})
const { measurementCsv } = await import('../../src/renderer/src/utils/measurementCsv.ts')

const list = [
  { type: 'distance', pointA: { x: 0, y: 0 }, pointB: { x: 0, y: 0 }, distance: 1243.5 },
  { type: 'angle', pointA: { x: 0, y: 0 }, pointB: { x: 0, y: 0 }, pointC: { x: 0, y: 0 }, angle: 90 },
  { type: 'area', points: [], area: 2_500_000 }
]
const de = { index: 'Nr.', type: 'Art', value: 'Wert', kinds: { distance: 'Abstand', angle: 'Winkel', area: 'Fläche' } }

test('the separator from the settings, German words, every text cell quoted', () => {
  assert.equal(measurementCsv(list, ',', de, 'mm', 'de'), [
    '"Nr.","Art","Wert"',
    '1,"Abstand","1.243,5 mm"',
    '2,"Winkel","90,0°"',
    '3,"Fläche","2,500 m²"'
  ].join('\n'))
  assert.equal(measurementCsv(list.slice(0, 1), '\t', de, 'cm', 'en').split('\n')[1], '1\t"Abstand"\t"124.4 cm"')
})

test('the panel exports through it with the separator setting, and has no CSV of its own', async () => {
  const src = await readFile(srcPath('../../src/renderer/src/components/panels/MeasurementPanel.tsx', import.meta.url), 'utf8')
  assert.match(src, /measurementCsv\(measurements, getCsvDelimiter\(\)/)
  assert.doesNotMatch(src, /'#;Type;Value'/)
})
