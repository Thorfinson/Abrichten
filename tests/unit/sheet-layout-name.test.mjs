// Guard: one name for the sheet layout (decision 0386). In German it is the "Plattenbelegung": its panel, the Panels
// menu and the manufacturing workspace's column said so, while the cross-checks, the impact report and the order
// list's notes said "Plattenzuschnitt" and the bundle's dialog "Plattenaufteilung". In English it is the "sheet
// layout". No text of the window or of a document, and no word in the code, names it another way.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { srcPath, relative } from './src-paths.mjs'

const ROOT = srcPath('../../src/renderer/src/', import.meta.url)
const de = JSON.parse(await readFile(join(ROOT, 'i18n/de.json'), 'utf8'))
const en = JSON.parse(await readFile(join(ROOT, 'i18n/en.json'), 'utf8'))

/** Every text of a words file with its key */
function texts(node, path = []) {
  if (typeof node === 'string') return [[path.join('.'), node]]
  return Object.entries(node ?? {}).flatMap(([k, v]) => texts(v, [...path, k]))
}
const lookup = (obj, key) => key.split('.').reduce((o, k) => (o && typeof o === 'object' ? o[k] : undefined), obj)

async function sources(dir) {
  const out = []
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) out.push(...await sources(path))
    else if (/\.(ts|tsx)$/.test(entry.name)) out.push(path)
  }
  return out
}

// the names the output has had: two beside "Plattenbelegung" until this decision, and "Zuschnittoptimierung" and
// "Nesting" before them
const OLD_WORDS = /Plattenzuschnitt|Plattenaufteilung|Zuschnittoptimierung/
const OLD_NAMES = new RegExp(`${OLD_WORDS.source}|Nesting`)

test('German: no text names the sheet layout "Plattenzuschnitt" or "Plattenaufteilung"', () => {
  assert.deepEqual(texts(de).filter(([, text]) => OLD_NAMES.test(text)).map(([key]) => key), [])
})

test('no German word in the code names it another way: the load report, a document\'s builder, a panel', async () => {
  // a name written in the code, as the load report writes its words (utils/loadChanges.ts). The search words of the
  // command palette are lower case and no names: someone who types an old name still finds the output
  const files = await sources(ROOT)
  assert.ok(files.length > 300, `sources found (${files.length})`)
  const named = []
  for (const file of files) if (OLD_WORDS.test(await readFile(file, 'utf8'))) named.push(relative(ROOT, file))
  assert.deepEqual(named, [])
})

test('wherever a text names the output it is this name, in both languages', () => {
  assert.equal(lookup(de, 'nesting.title'), 'Plattenbelegung')
  assert.equal(lookup(en, 'nesting.title'), 'Sheet layout')
  // the cross-checks and the impact report name it in their tables and lines
  for (const key of ['crossCheck.output.nesting', 'impact.output.nesting']) {
    assert.equal(lookup(de, key), 'Plattenbelegung', key)
    assert.equal(lookup(en, key), 'sheet layout', key)
  }
  // a sentence that names it keeps its grammar: the name is feminine
  assert.match(lookup(de, 'stock.hint'), /aus der Plattenbelegung oder dem Stangenplan/)
  assert.match(lookup(de, 'order.note.supplierCut'), /liegt in der Plattenbelegung\.$/)
  assert.match(lookup(de, 'order.note.roughSheet'), /in der Plattenbelegung, die die Rohteile auslegt\.$/)
  assert.match(lookup(de, 'dlg.grainRequiredTitle'), /Die Plattenbelegung dreht es nie\.$/)
  // the line of the panel and of the binder's section for a project without sheet parts: it said "für Optimierung",
  // what was left of the name the panel had before, and "for nesting"
  assert.equal(lookup(de, 'nesting.noBoards'), 'Keine Bretter für die Plattenbelegung vorhanden.')
  assert.equal(lookup(en, 'nesting.noBoards'), 'No boards to lay out on sheets.')
})

test('English has no second name: no text says "nesting"', () => {
  assert.deepEqual(texts(en).filter(([, text]) => /\bnesting\b/i.test(text)).map(([key]) => key), [])
  assert.match(lookup(en, 'partLabel.nrTitle'), /cutting list, sheet layout, shop drawings/)
})
