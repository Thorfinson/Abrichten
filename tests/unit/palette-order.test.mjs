// The command palette (utils/paletteOrder.ts): with an empty query the panels and tools come first and the board
// presets after all of them; a preset's size names the thickness ("600 × 400 mm, 18 mm stark"); the category
// labels are drawn in the one section-label style, not in the action blue.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { srcPath } from './src-paths.mjs'

const ROOT = srcPath('../../src/renderer/src/', import.meta.url)
const { CATEGORY_ORDER, orderByCategory, presetSides } = await import('../../src/renderer/src/utils/paletteOrder.ts')
const readI18n = (lang) => JSON.parse(readFileSync(join(ROOT, `i18n/${lang}.json`), 'utf8'))
const { boardPresets } = await import('../../src/renderer/src/data/board-presets.ts')

test('the board presets come after every panel and tool, the selection first; within a category the list keeps its order', () => {
  assert.equal(CATEGORY_ORDER[0], 'board')
  assert.equal(CATEGORY_ORDER.at(-1), 'preset')
  const listed = [
    { id: 'p1', category: 'preset' }, { id: 'p2', category: 'preset' }, { id: 'korpus', category: 'create' },
    { id: 'room', category: 'analyse' }, { id: 'save', category: 'file' }, { id: 'sel-dup', category: 'board' },
    { id: 'drawer', category: 'calc' }, { id: 'findings', category: 'analyse' }
  ]
  assert.deepEqual(orderByCategory(listed).map((c) => c.id), ['sel-dup', 'room', 'findings', 'drawer', 'korpus', 'save', 'p1', 'p2'])
})

test('a preset reads as its two larger sides and its thickness, whatever axis the thickness is on', () => {
  assert.deepEqual(presetSides({ width: 600, height: 18, depth: 400 }), { a: 600, b: 400, t: 18 })
  assert.deepEqual(presetSides({ width: 19, height: 800, depth: 400 }), { a: 800, b: 400, t: 19 })
  assert.deepEqual(presetSides({ width: 800, height: 800, depth: 3 }), { a: 800, b: 800, t: 3 })
  for (const p of boardPresets) {
    const s = presetSides(p)
    assert.equal(s.t, Math.min(p.width, p.height, p.depth), p.id)
    assert.ok(s.a >= s.b && s.b >= s.t, p.id)
  }
  // the words name the thickness in both languages
  const de = readI18n('de')
  const en = readI18n('en')
  assert.equal(de.palette.presetSize, '{{a}} × {{b}} mm, {{t}} mm stark')
  assert.equal(en.palette.presetSize, '{{a}} × {{b}} mm, {{t}} mm thick')
})

test('the palette\'s category labels take the section-label style, not the blues of the actions', async () => {
  const source = await readFile(join(ROOT, 'components/layout/CommandPalette.tsx'), 'utf8')
  assert.doesNotMatch(source, /text-blue-\d/)
  assert.match(source, /SECTION_LABEL_CLASS/)
  assert.match(source, /orderByCategory\(/)
})
