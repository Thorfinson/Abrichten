// The workshop outputs as one list (components/manufacturing/workshopOutputs.ts, decisions 0387 and 0388).
//  - Its names: the manufacturing workspace's column and its findings name an output by its document's one name, the
//    title key its panel shows (decision 0269). The column's entry for the drilling list read "Bohrliste und
//    Bohrbilder" and opened the "Bohrliste".
//  - Its readers: the column, the Panels menu and the command palette had three lists of the same outputs, in three
//    groupings and with three sets of descriptions. They read this list now — order, names, descriptions, icons — and
//    the menu and the palette show the outputs as one group under the column's heading.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { app } from '../../scripts/lib/app.mjs'
import { srcPath } from './src-paths.mjs'

const mem = new Map([['abrichten-welcomed', '1']])
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) }
})
const ROOT = srcPath('../../src/renderer/src/', import.meta.url)
const { WORKSHOP_OUTPUTS, PANEL_OUTPUTS, WORKSHOP_OUTPUTS_TITLE_KEY, outputNameKey } = await app('renderer/src/components/manufacturing/workshopOutputs.ts')
const { OUTPUT_KINDS } = await app('renderer/src/components/manufacturing/workshopKinds.ts')
const { HUB_GROUPS } = await app('renderer/src/components/layout/panelHubItems.ts')
const { CATEGORY_ORDER } = await app('renderer/src/utils/paletteOrder.ts')
const { OUTPUT_FLAGS, useUIStore } = await app('renderer/src/store/useUIStore.ts')
const read = (rel) => readFile(join(ROOT, rel), 'utf8')
const de = JSON.parse(await read('i18n/de.json'))
const en = JSON.parse(await read('i18n/en.json'))
const lookup = (obj, key) => key.split('.').reduce((o, k) => (o && typeof o === 'object' ? o[k] : undefined), obj)
/** Every text of a words file with its key */
function texts(node, path = []) {
  if (typeof node === 'string') return [[path.join('.'), node]]
  return Object.entries(node ?? {}).flatMap(([k, v]) => texts(v, [...path, k]))
}
const ids = (list) => list.map((o) => o.id)
const hubGroup = (id) => HUB_GROUPS.find((g) => g.id === id)

test('the list is the column\'s outputs in the column\'s order, each id once', () => {
  assert.deepEqual(ids(WORKSHOP_OUTPUTS), ['cutList', 'barPlan', 'nesting', 'drilling', 'drawings', 'dxf', 'order', 'binder', 'planSet', 'keyDims'])
  // the outputs that findings concern are outputs of the list, in its order
  assert.deepEqual(ids(OUTPUT_KINDS), ids(WORKSHOP_OUTPUTS).filter((id) => OUTPUT_KINDS.some((o) => o.id === id)))
})

test('an output has a name and a description in German and in English, and an icon', () => {
  for (const o of WORKSHOP_OUTPUTS) {
    for (const key of [o.nameKey, o.descKey]) {
      for (const [lang, dict] of [['de', de], ['en', en]]) assert.equal(typeof lookup(dict, key), 'string', `${lang}: ${key} (${o.id})`)
    }
    assert.equal(typeof o.icon, 'string', o.id)
  }
  for (const [lang, dict] of [['de', de], ['en', en]]) assert.equal(typeof lookup(dict, WORKSHOP_OUTPUTS_TITLE_KEY), 'string', `${lang}: the list's name`)
  assert.equal(lookup(de, WORKSHOP_OUTPUTS_TITLE_KEY), 'Werkstattunterlagen')
  assert.equal(lookup(en, WORKSHOP_OUTPUTS_TITLE_KEY), 'Workshop outputs')
})

test('an output with a panel is named by the title its dialog shows; its panel is one of the store\'s outputs', async () => {
  const state = useUIStore.getState()
  for (const o of PANEL_OUTPUTS) {
    const source = await read(o.panel.titleIn)
    const key = o.nameKey.replace(/\./g, '\\.')
    assert.match(source, new RegExp(`title=\\{t\\('${key}'\\)\\}|<h2[^>]*>\\{t\\('${key}'\\)\\}</h2>`), `${o.panel.titleIn} does not show ${o.nameKey} as its title (${o.id})`)
    assert.equal(typeof state[o.panel.setter], 'function', `${o.id}: ${o.panel.setter}`)
    assert.equal(typeof state[o.panel.flag], 'boolean', `${o.id}: ${o.panel.flag}`)
    // the switch is the flag's: "setShowBoringPanel" shows "showBoringPanel"
    assert.equal(o.panel.setter, `set${o.panel.flag[0].toUpperCase()}${o.panel.flag.slice(1)}`, o.id)
  }
  // every output the store can dock is in the list, and the list names no other panel
  assert.deepEqual(PANEL_OUTPUTS.map((o) => o.panel.flag).sort(), [...OUTPUT_FLAGS].sort())
  // the one output without a panel is the DXF: the column exports it at once
  assert.deepEqual(ids(WORKSHOP_OUTPUTS.filter((o) => !o.panel)), ['dxf'])
  assert.deepEqual(ids(PANEL_OUTPUTS), ids(WORKSHOP_OUTPUTS).filter((id) => id !== 'dxf'))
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

test('the column builds its entries from the list, and its findings read the name from it', async () => {
  const column = await read('components/manufacturing/ManufacturingWorkspace.tsx')
  assert.match(column, /const outputs = WORKSHOP_OUTPUTS\.map\(/)
  assert.doesNotMatch(column, /\{ id: '\w+', icon:/, 'no entry written in the column')
  assert.match(column, /\{t\(o\.nameKey\)\}/)
  assert.match(column, /\{t\(o\.descKey\)\}/)
  assert.match(column, /<Icon name=\{o\.icon\}/)
  assert.match(column, /\{t\(WORKSHOP_OUTPUTS_TITLE_KEY\)\}/, 'the index is headed by the list\'s name')
  assert.doesNotMatch(column, /manufacturing\.out\./, 'no name or description of the column\'s own')
  const findings = await read('components/manufacturing/WorkshopFindings.tsx')
  assert.match(findings, /label: g\.output \? t\(outputNameKey\(g\.output\)\)/, 'a group of findings is headed by its output\'s name')
  assert.doesNotMatch(findings, /manufacturing\.out\./)
})

test('the Panels menu has the outputs as one group: the release gate, the list\'s panels in its order, the assembly workspace', () => {
  assert.deepEqual(HUB_GROUPS.map((g) => g.id), ['design', 'outputs', 'analysis'])
  const group = hubGroup('outputs')
  assert.equal(group.labelKey, WORKSHOP_OUTPUTS_TITLE_KEY, 'under the column\'s heading')
  assert.deepEqual(ids(group.items), ['release', ...ids(PANEL_OUTPUTS), 'assembly'])
  // each output's item is the list's: its name, description, icon and panel
  for (const o of PANEL_OUTPUTS) {
    const item = group.items.find((i) => i.id === o.id)
    assert.deepEqual(item, { id: o.id, icon: o.icon, labelKey: o.nameKey, descKey: o.descKey, action: { kind: 'panel', setter: o.panel.setter }, titleIn: o.panel.titleIn }, o.id)
  }
  // no other group opens an output's panel
  const setters = new Set(PANEL_OUTPUTS.map((o) => o.panel.setter))
  for (const g of HUB_GROUPS.filter((x) => x.id !== 'outputs')) {
    assert.deepEqual(ids(g.items.filter((i) => i.action.kind === 'panel' && setters.has(i.action.setter))), [], g.id)
  }
  // what is no workshop output and stood among them: read, not handed to the workshop
  for (const id of ['hardware', 'cost']) assert.ok(hubGroup('analysis').items.some((i) => i.id === id), `${id} under Analysis`)
})

test('a description the menu had of its own is gone: the drilling list lists every hole', () => {
  const desc = (dict) => lookup(dict, WORKSHOP_OUTPUTS.find((o) => o.id === 'drilling').descKey)
  assert.equal(desc(de), 'Jede Bohrung je Teil, nummeriert; CSV, SVG')
  assert.equal(desc(en), 'Every drilling per part, numbered; CSV, SVG')
  for (const dict of [de, en]) {
    // the menu's and the palette's own descriptions of the outputs are removed, so they cannot be read again
    for (const key of ['hub.desc.cutting', 'hub.desc.barPlan', 'hub.desc.nesting', 'hub.desc.boring', 'hub.desc.order', 'hub.desc.shopDrawings',
      'palette.desc.cutting', 'palette.desc.boring', 'palette.desc.drawings', 'planSet.desc', 'keyDims.desc',
      'hub.group.production', 'hub.group.export', 'palette.category.export']) {
      assert.equal(lookup(dict, key), undefined, key)
    }
  }
  assert.deepEqual(texts(de).filter(([, text]) => /32-mm-Lochreihen je Teil/.test(text)).map(([key]) => key), [])
})

test('the command palette lists the same group from the same list', async () => {
  assert.ok(CATEGORY_ORDER.includes('outputs'))
  assert.ok(!CATEGORY_ORDER.includes('export'))
  const palette = await read('components/layout/CommandPalette.tsx')
  // the outputs come from the list, in one category, between the release gate and the assembly workspace
  const mapped = palette.indexOf('...PANEL_OUTPUTS.map((o): Command => ({ id: o.id, category: \'outputs\',')
  assert.ok(mapped > 0, 'the palette maps the list')
  assert.match(palette.slice(mapped, mapped + 400), /label: t\(o\.nameKey\),\s+description: t\(o\.descKey\),\s+keywords: \[\.\.\.o\.keywords\],\s+action: \(\) => \{ setShow\(false\); ui\(\)\[o\.panel\.setter\]\(true\) \}/)
  const at = (id) => palette.indexOf(`{ id: '${id}', category: 'outputs',`)
  assert.ok(at('release') > 0 && at('release') < mapped, 'the release gate first')
  assert.ok(at('assembly') > mapped, 'the assembly workspace after the outputs')
  // no command of the palette's own opens an output's panel, and none is left in another category
  for (const o of PANEL_OUTPUTS) assert.equal(palette.includes(`ui().${o.panel.setter}(true)`), false, `${o.id}: a command of the palette's own`)
  assert.doesNotMatch(palette, /category: 'export'/)
  // the category is named as the column's index and the menu's group are
  assert.match(palette, /category === 'outputs' \? WORKSHOP_OUTPUTS_TITLE_KEY : `palette\.category\.\$\{category\}`/)
  // every other category keeps its own name
  for (const c of CATEGORY_ORDER.filter((x) => x !== 'outputs')) {
    for (const [lang, dict] of [['de', de], ['en', en]]) assert.equal(typeof lookup(dict, `palette.category.${c}`), 'string', `${lang}: ${c}`)
  }
})

test('typing an old name of an output still finds it', () => {
  const words = (id) => WORKSHOP_OUTPUTS.find((o) => o.id === id).keywords
  for (const old of ['plattenzuschnitt', 'plattenaufteilung', 'zuschnittoptimierung']) assert.ok(words('nesting').includes(old), old)
  assert.ok(words('drilling').includes('bohrbild'))
})
