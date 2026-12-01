// The workshop outputs as one list (components/manufacturing/workshopOutputs.ts, decision 0387): the manufacturing
// workspace's column and its findings name an output by its document's one name, the title key its panel shows
// (decision 0269). The column's entry for the drilling list read "Bohrliste und Bohrbilder" and opened the "Bohrliste".
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { app } from '../../scripts/lib/app.mjs'
import { srcPath } from './src-paths.mjs'

const ROOT = srcPath('../../src/renderer/src/', import.meta.url)
const { WORKSHOP_OUTPUTS, outputNameKey } = await app('renderer/src/components/manufacturing/workshopOutputs.ts')
const { OUTPUT_KINDS } = await app('renderer/src/components/manufacturing/workshopKinds.ts')
const read = (rel) => readFile(join(ROOT, rel), 'utf8')
const de = JSON.parse(await read('i18n/de.json'))
const en = JSON.parse(await read('i18n/en.json'))
const lookup = (obj, key) => key.split('.').reduce((o, k) => (o && typeof o === 'object' ? o[k] : undefined), obj)
/** Every text of a words file with its key */
function texts(node, path = []) {
  if (typeof node === 'string') return [[path.join('.'), node]]
  return Object.entries(node ?? {}).flatMap(([k, v]) => texts(v, [...path, k]))
}

test('the list is the column\'s outputs in the column\'s order, each id once', () => {
  assert.deepEqual(WORKSHOP_OUTPUTS.map((o) => o.id), ['cutList', 'barPlan', 'nesting', 'drilling', 'drawings', 'dxf', 'order', 'binder', 'planSet', 'keyDims'])
  // the outputs that findings concern are outputs of the list, in its order
  const ids = WORKSHOP_OUTPUTS.map((o) => o.id)
  assert.deepEqual(OUTPUT_KINDS.map((o) => o.id), ids.filter((id) => OUTPUT_KINDS.some((o) => o.id === id)))
})

test('an output\'s name is a text in German and in English, and for an output with a panel the title its dialog shows', async () => {
  const panels = []
  for (const dir of ['components/panels', 'components/manufacturing']) {
    for (const name of await readdir(join(ROOT, dir))) if (name.endsWith('.tsx')) panels.push(await read(`${dir}/${name}`))
  }
  for (const o of WORKSHOP_OUTPUTS) {
    for (const [lang, dict] of [['de', de], ['en', en]]) assert.equal(typeof lookup(dict, o.nameKey), 'string', `${lang}: ${o.nameKey} (${o.id})`)
    if (o.id === 'dxf') continue   // no panel: exported at once, under a name of its own
    const key = o.nameKey.replace(/\./g, '\\.')
    const asTitle = new RegExp(`title=\\{t\\('${key}'\\)\\}|<h2[^>]*>\\{t\\('${key}'\\)\\}</h2>`)
    assert.ok(panels.some((source) => asTitle.test(source)), `no panel shows ${o.nameKey} as its title (${o.id})`)
  }
})

test('the drilling list\'s entry is the "Bohrliste", and no text keeps a second name', () => {
  assert.equal(outputNameKey('drilling'), 'boring.title')
  assert.equal(lookup(de, outputNameKey('drilling')), 'Bohrliste')
  assert.equal(lookup(en, outputNameKey('drilling')), 'Drilling list')
  assert.deepEqual(texts(de).filter(([, text]) => /Bohrliste und Bohrbilder/.test(text)).map(([key]) => key), [])
  assert.deepEqual(texts(en).filter(([, text]) => /Drilling list and diagrams/i.test(text)).map(([key]) => key), [])
  // the column keeps no names of its own beside the list: what is left under manufacturing.out is the DXF's name
  // and the descriptions
  for (const dict of [de, en]) {
    assert.deepEqual(Object.keys(lookup(dict, 'manufacturing.out')).filter((k) => !k.endsWith('Desc')), ['dxf'])
  }
})

test('the column and its findings read the name from the list', async () => {
  const column = await read('components/manufacturing/ManufacturingWorkspace.tsx')
  assert.match(column, /\{t\(outputNameKey\(o\.id\)\)\}/)
  assert.doesNotMatch(column, /t\(`manufacturing\.out\.\$\{o\.id\}`\)/, 'no name of the column\'s own')
  const findings = await read('components/manufacturing/WorkshopFindings.tsx')
  assert.match(findings, /label: g\.output \? t\(outputNameKey\(g\.output\)\)/, 'a group of findings is headed by its output\'s name')
  assert.doesNotMatch(findings, /manufacturing\.out\./)
})
