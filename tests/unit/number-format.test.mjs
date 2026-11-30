// Guard: one way a number is shown (utils/units, decision 0299). formatPlain, formatQuantity, formatMoney and
// formatValue give the UI language's numbers — a decimal comma in German, a point in English —, a space before a unit,
// money in the locale's currency format, never "-0". No component or design view formats a number by hand: `toFixed(`
// and its own `toLocaleString(` are counted in components/ and design/, and the counts can only fall.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { srcPath, relative } from './src-paths.mjs'

const { formatPlain, formatQuantity, formatMoney, formatAreaMm2, formatValue, localeOf } = await import('../../src/renderer/src/utils/units.ts')
const ROOT = srcPath('../../src/renderer/src/', import.meta.url)
const NBSP = ' '

test('the UI language\'s numbers, a space before the unit', () => {
  assert.equal(localeOf('de'), 'de-DE')
  assert.equal(localeOf('en'), 'en-US')
  assert.equal(formatPlain(1234.56, 'de'), '1.234,6')
  assert.equal(formatPlain(1234.56, 'en'), '1,234.6')
  assert.equal(formatPlain(1234.5, 'de', { grouping: false }), '1234,5')
  assert.equal(formatPlain(2, 'de', { digits: 2, minDigits: 2 }), '2,00')
  assert.equal(formatPlain(-0.04, 'de'), '0', 'never "-0"')
  assert.equal(formatQuantity(2.5, 'kg', 'de'), '2,5 kg')
  assert.equal(formatQuantity(45.25, '°', 'en'), '45.3°', 'a degree sign stands right after the number')
  assert.equal(formatAreaMm2(50, 'de'), '50 mm²')
  assert.equal(formatAreaMm2(2500, 'de'), '25 cm²')
  assert.equal(formatAreaMm2(2_500_000, 'de'), '2,500 m²')
  assert.equal(formatValue(6.5, 'mm', 'de'), '6,5 mm')
})

test('money in the locale\'s currency format', () => {
  assert.equal(formatMoney(1234.5, 'de'), `1.234,50${NBSP}€`)
  assert.equal(formatMoney(12.5, 'en'), '€12.50')
  assert.equal(formatMoney(-0.001, 'de'), `0,00${NBSP}€`)
})

async function sources(dir) {
  const out = []
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) out.push(...await sources(path))
    else if (/\.(ts|tsx)$/.test(entry.name)) out.push(path)
  }
  return out
}

/** The most uses left of each hand-made number format in components/ and design/: lower a number, never raise it */
const MAX = { 'toFixed(': 0, '.toLocaleString(': 0 }

test('no component formats a number by hand; the counts only fall', async () => {
  const files = [...await sources(join(ROOT, 'components')), ...await sources(join(ROOT, 'design'))]
  const texts = await Promise.all(files.map(async (f) => [relative(ROOT, f), await readFile(f, 'utf8')]))
  for (const [needle, max] of Object.entries(MAX)) {
    const where = texts.flatMap(([rel, text]) => text.split('\n').filter((l) => l.includes(needle) && !/^\s*(\/\/|\*)/.test(l)).map(() => rel))
    assert.ok(where.length <= max, `${needle} ${where.length} uses, at most ${max}: use utils/units formatPlain / formatQuantity / formatMoney (${[...new Set(where)].join(', ')})`)
    assert.equal(where.length, max, `${needle} ${where.length} uses now — lower MAX`)
  }
})
