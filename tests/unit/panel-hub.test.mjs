// The panel hub (components/layout/panelHubItems.ts, decision 0281): each item that opens a panel is named by that
// panel's own title key, the one its dialog shows, so hub and dialog never call one document by two names; one icon
// per item; the release gate first among the workshop outputs, the group right after the design tools; the key
// dimensions with the outputs, as the manufacturing workspace's column has them (decision 0388; the group itself:
// workshop-outputs.test.mjs); every action reaches a switch of the store.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { srcPath } from './src-paths.mjs'

// the app imports siblings without extension (Vite style); let Node try "<spec>.ts"
registerHooks({
  resolve(spec, ctx, next) {
    try { return next(spec, ctx) } catch (e) {
      if (spec.startsWith('.') && !/\.\w+$/.test(spec)) return next(spec + '.ts', ctx)
      throw e
    }
  }
})
const mem = new Map([['abrichten-welcomed', '1']])
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) }
})
const ROOT = srcPath('../../src/renderer/src/', import.meta.url)
const { HUB_GROUPS, HUB_AI } = await import('../../src/renderer/src/components/layout/panelHubItems.ts')
const { useUIStore } = await import('../../src/renderer/src/store/useUIStore.ts')
const de = JSON.parse(await readFile(join(ROOT, 'i18n/de.json'), 'utf8'))
const en = JSON.parse(await readFile(join(ROOT, 'i18n/en.json'), 'utf8'))
const lookup = (obj, key) => key.split('.').reduce((o, k) => (o && typeof o === 'object' ? o[k] : undefined), obj)
const items = [...HUB_GROUPS.flatMap((g) => g.items), HUB_AI]

/** Panels whose dialog does not show a title key of its own yet, and why */
const NO_TITLE_KEY = {
  materials: 'MaterialsPanel.tsx writes its title in place (another branch\'s file); materials.title holds the same words',
  findings: 'the list of findings is docked, not a dialog; its head reads findings.title'
}

test('every name and description of the hub is a text key in German and in English', () => {
  for (const item of items) {
    for (const key of [item.labelKey, item.descKey]) {
      for (const [lang, dict] of [['de', de], ['en', en]]) assert.equal(typeof lookup(dict, key), 'string', `${lang}: ${key} (${item.id})`)
    }
  }
  for (const g of HUB_GROUPS) for (const [lang, dict] of [['de', de], ['en', en]]) assert.equal(typeof lookup(dict, g.labelKey), 'string', `${lang}: ${g.labelKey} (group ${g.id})`)
})

test('an item that opens a panel has the name its dialog shows: the dialog\'s own title key', async () => {
  for (const item of items.filter((i) => i.action.kind !== 'switch' && i.id !== 'assembly' && i.id !== 'ai')) {
    if (!item.titleIn) { assert.ok(item.id in NO_TITLE_KEY, `${item.id} names no dialog whose title it takes`); continue }
    const source = await readFile(join(ROOT, item.titleIn), 'utf8')
    const key = item.labelKey.replace(/\./g, '\\.')
    const asTitle = new RegExp(`title=\\{t\\('${key}'\\)\\}|<h2[^>]*>\\{t\\('${key}'\\)\\}</h2>`)
    assert.match(source, asTitle, `${item.titleIn} does not show ${item.labelKey} as its title (hub item ${item.id})`)
  }
})

test('one icon per item, so no two things look alike', () => {
  const seen = new Map()
  for (const item of items) {
    assert.ok(!seen.has(item.icon), `${item.id} and ${seen.get(item.icon)} share the icon ${item.icon}`)
    seen.set(item.icon, item.id)
  }
})

test('the release gate is first among the workshop outputs, the key dimensions stand with them', () => {
  const group = (id) => HUB_GROUPS.find((g) => g.id === id)
  // right after the design tools, so the release gate is on screen without scrolling at 1280 × 720
  assert.deepEqual(HUB_GROUPS.map((g) => g.id), ['design', 'outputs', 'analysis'])
  assert.equal(group('outputs').items[0].id, 'release')
  assert.equal(group('outputs').items[0].releaseState, true)
  // the key dimensions are one of the column's outputs: with them, no longer with the checks (decision 0388)
  assert.ok(group('outputs').items.some((i) => i.id === 'keyDims'))
  assert.ok(!group('analysis').items.some((i) => i.id === 'keyDims'))
})

test('every action of the hub reaches a switch of the store', () => {
  const state = useUIStore.getState()
  for (const item of items) {
    const a = item.action
    if (a.kind === 'panel') assert.equal(typeof state[a.setter], 'function', `${item.id}: ${a.setter}`)
    if (a.kind === 'switch') {
      assert.equal(typeof state[a.toggle], 'function', `${item.id}: ${a.toggle}`)
      assert.equal(typeof state[a.flag], 'boolean', `${item.id}: ${a.flag}`)
    }
  }
})
