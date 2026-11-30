// Guard: a word and a shortcut each have one place (decision 0299). Every word of the window goes through t() and the
// JSON files: no German/English ternary (`lang === 'de' ? … : …`) and no `*De:` field in a TSX file, except those listed
// with the reason — the list can only shrink. A catalogue item's name in the UI language goes through utils/localName.
// The keyboard shortcuts are one table (utils/shortcuts): the overview, the HUD, the command palette and the
// properties card read their keys and names there, and every letter key of the table is handled in hooks/useKeyboard.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { registerHooks } from 'node:module'
import { srcPath, relative } from './src-paths.mjs'

registerHooks({
  resolve(spec, ctx, next) {
    try { return next(spec, ctx) } catch (e) {
      if (spec.startsWith('.') && !/\.\w+$/.test(spec)) return next(spec + '.ts', ctx)
      throw e
    }
  }
})
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { platform: 'Win32', userAgent: 'node' } })
const { SHORTCUTS, SHORTCUT_GROUPS, HUD_SHORTCUTS, shortcutKeys, shortcutLabel, shortcutShort, withShortcut } = await import('../../src/renderer/src/utils/shortcuts.ts')
const { localName, uiLang } = await import('../../src/renderer/src/utils/localName.ts')

const ROOT = srcPath('../../src/renderer/src/', import.meta.url)
async function sources(dir) {
  const out = []
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) out.push(...await sources(path))
    else if (/\.tsx$/.test(entry.name)) out.push(path)
  }
  return out
}
const code = Object.fromEntries(await Promise.all((await sources(ROOT)).map(async (f) => [relative(ROOT, f), await readFile(f, 'utf8')])))
const read = (rel) => readFile(join(ROOT, rel), 'utf8')

/** The TSX files that still choose a word by the language themselves, and why; the list only shrinks */
const KNOWN_LEFT = {
  'components/layout/SettingsDialog.tsx': 'the language choice names each language in its own words (Deutsch, English), whatever the window\'s language'
}
const TERNARY = /(?:===\s*'de'|'de'\s*===)[^\n]*\?/
const DE_FIELD = /\b[a-z]\w*De\s*:/

test('no word of the window is chosen by the language in a component; those left only shrink', () => {
  const found = {}
  for (const [rel, text] of Object.entries(code)) {
    const lines = text.split('\n').filter((l) => !/^\s*(\/\/|\*)/.test(l))
    const n = lines.filter((l) => TERNARY.test(l) || DE_FIELD.test(l)).length
    if (n) found[rel] = n
  }
  assert.deepEqual(Object.keys(found).filter((f) => !(f in KNOWN_LEFT)), [], 'words chosen by the language: put them into i18n/de.json and en.json and take t()')
  assert.deepEqual(Object.keys(KNOWN_LEFT).filter((f) => !(f in found)), [], 'these choose no word themselves now: take them off KNOWN_LEFT')
})

test('a catalogue item\'s name in the UI language has one helper', () => {
  const item = { name: 'Musterplatte', nameEn: 'Sample board' }
  assert.equal(localName(item, 'de'), 'Musterplatte')
  assert.equal(localName(item, 'en'), 'Sample board')
  assert.equal(uiLang('de'), 'de')
  assert.equal(uiLang('en'), 'en')
})

const t = (key, values) => (values ? `${key}(${Object.values(values).join(',')})` : key)

test('one table of shortcuts: each has its key and its name, and the HUD\'s and the overview\'s come from it', () => {
  for (const id of Object.keys(SHORTCUTS)) {
    assert.ok(shortcutKeys(id, t).length > 0, id)
    assert.ok(shortcutLabel(id, t).length > 0, id)
    assert.ok(shortcutShort(id, t).length > 0, id)
  }
  const listed = [...SHORTCUT_GROUPS.flatMap((g) => g.items), ...Object.values(HUD_SHORTCUTS).flat()]
  for (const id of listed) assert.ok(id in SHORTCUTS, id)
  // a key names one thing: the same key in two entries is the same action (one part or all selected)
  const byKey = new Map()
  for (const id of SHORTCUT_GROUPS.flatMap((g) => g.items)) {
    const k = shortcutKeys(id, t)
    assert.ok(!byKey.has(k), `${k} is listed twice in the overview: ${byKey.get(k)} and ${id}`)
    byKey.set(k, id)
  }
  // Ctrl+A selects the whole assembly, the delete key is the language's word, Ctrl+K the palette
  assert.equal(shortcutKeys('selectAssembly', t), 'Ctrl+A')
  assert.equal(shortcutKeys('delete', t), 'dlg.delKey')
  assert.equal(shortcutKeys('palette', t), 'Ctrl+K')
  assert.equal(withShortcut('Duplizieren', 'duplicate', t), 'Duplizieren (D)')
})

test('every letter key of the table is handled in hooks/useKeyboard (Ctrl+K in the palette)', async () => {
  const keyboard = await read('hooks/useKeyboard.ts') + await read('components/layout/CommandPalette.tsx')
  for (const [id, s] of Object.entries(SHORTCUTS)) {
    const k = s.keys(t)
    const letter = k.match(/^(?:Ctrl\+|Alt\+)?([A-Z])$/)?.[1]
    if (letter) assert.match(keyboard, new RegExp(`'${letter.toLowerCase()}'`), `${id} (${k}) is not handled in useKeyboard`)
  }
})

test('the overview, the HUD, the palette and the card read the one table, and keep no keys of their own', async () => {
  const overlay = code['components/overlays/ShortcutsOverlay.tsx']
  assert.match(overlay, /SHORTCUT_GROUPS/)
  assert.doesNotMatch(overlay, /keyCombo\(/, 'the overview builds no key itself')
  assert.doesNotMatch(overlay, /<ShortcutRow keys="/, 'the overview writes no key itself')
  const hud = code['components/overlays/ContextHUD.tsx']
  assert.match(hud, /HUD_SHORTCUTS\[context\]/)
  assert.doesNotMatch(hud, /layout\.hud\.keys\./, 'the HUD takes its words from the table')
  const palette = code['components/layout/CommandPalette.tsx']
  assert.doesNotMatch(palette, /shortcut: '/, 'the palette writes no key itself')
  assert.match(palette, /shortcutKeys\(/)
  assert.match(code['components/overlays/FloatingPropertiesCard.tsx'], /withShortcut\(/)
})
