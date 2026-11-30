// Guard: a field and a button have one look each, and every one shows its focus (decision 0297). Fields take
// FIELD_CLASS (12 px) or FIELD_SM_CLASS (dense, 11 px), both with the action border and a ring on focus, through the
// constants or TextField/Select; the glass card's own field recipe (white/8 on white/15, no focus style) and the
// calculators' copies are gone, and so are the light theme's fields of the position and size inputs and the overrides
// that repainted them from outside. A field that switches its outline off says how it shows focus. Buttons take Button
// (xs, sm, md) or buttonClass; a button that shows only a sign is an IconButton, whose name is required.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { srcPath, relative } from './src-paths.mjs'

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
const dialog = code['components/ui/Dialog.tsx']

/** The attributes of each JSX opening tag `start` finds, up to the first `>` outside braces */
function openingTags(text, start) {
  const out = []
  for (const m of text.matchAll(start)) {
    let depth = 0, own = ''
    for (let i = m.index + m[0].length; i < text.length; i++) {
      const c = text[i]
      if (c === '{') depth++
      else if (c === '}') depth--
      else if (c === '>' && depth === 0) break
      own += c
    }
    out.push({ at: text.slice(0, m.index).split('\n').length, own })
  }
  return out
}

test('the two field recipes show their focus; TextField and Select stand on them', () => {
  for (const name of ['FIELD_CLASS', 'FIELD_SM_CLASS']) {
    const m = dialog.match(new RegExp(`export const ${name} =\\s*'([^']+)'`))
    assert.ok(m, name)
    assert.match(m[1], /focus:border-action/, name)
    assert.match(m[1], /focus-visible:ring-1 focus-visible:ring-action/, name)
  }
  assert.match(dialog, /text-meta/, 'the dense field is 11 px')
  assert.match(dialog, /export function TextField\b[\s\S]*?FIELD_SM_CLASS : FIELD_CLASS/)
  assert.match(dialog, /export function Select\b[\s\S]*?FIELD_SM_CLASS : FIELD_CLASS/)
})

test('no field keeps a recipe of its own: the glass fields, the calculators\' copies and the light theme are gone', () => {
  const glass = Object.entries(code).filter(([, t]) => /bg-white\/8 border border-white\/15/.test(t)).map(([f]) => f)
  assert.deepEqual(glass, [], 'the glass field recipe: use FIELD_SM_CLASS')
  const copies = Object.entries(code).filter(([f, t]) => f !== 'components/ui/Dialog.tsx'
    && /['"`][^'"`\n]*bg-chrome-deep border border-chrome-border text-chrome-text[^'"`\n]*outline-none[^'"`\n]*['"`]/.test(t)).map(([f]) => f)
  assert.deepEqual(copies, [], 'a copy of FIELD_CLASS: use FIELD_CLASS or FIELD_SM_CLASS')
  const dims = code['components/layout/DimensionInputs.tsx']
  assert.doesNotMatch(dims, /bg-white\b|border-gray-|text-gray-|text-blue-/, 'the size and position fields are the chrome\'s')
  assert.match(dims, /FIELD_SM_CLASS/)
  const repaint = Object.entries(code).filter(([, t]) => /\[&_(?:input|span|label)\]/.test(t)).map(([f]) => f)
  assert.deepEqual(repaint, [], 'no field is repainted from outside')
})

/** Fields that switch the outline off without a focus style of their own, and why they show focus anyway */
const NO_RING = {
  'components/layout/AssemblyDrawer.tsx': 'the inline rename fields: open only while renaming, framed in the action blue',
  'components/layout/Toolbar.tsx': 'the project name while it is renamed: framed in the action blue',
  'components/layout/CommandPalette.tsx': 'the palette\'s search: the one field, focused while the palette is open'
}

test('a field that switches its outline off shows its focus another way; the exceptions only shrink', () => {
  const found = {}
  for (const [rel, text] of Object.entries(code)) {
    for (const { own } of openingTags(text, /<(?:input|select|textarea)\b/g)) {
      const cls = own.match(/className=("[^"]*"|\{`[^`]*`\})/)?.[1] ?? ''
      if (/outline-none/.test(cls) && !/focus/.test(cls) && !/FIELD/.test(cls)) found[rel] = true
    }
  }
  assert.deepEqual(Object.keys(found).filter((f) => !(f in NO_RING)), [], 'a field without a visible focus: use FIELD_CLASS / FIELD_SM_CLASS')
  assert.deepEqual(Object.keys(NO_RING).filter((f) => !(f in found)), [], 'these show their focus now: take them off NO_RING')
})

test('one button: three sizes and a class for raw buttons; a sign alone is an IconButton with its name', () => {
  assert.match(dialog, /xs: 'h-6 px-2 text-meta', sm: 'px-2 py-1 text-xs', md: 'px-3\.5 py-1\.5 text-sm'/)
  assert.match(dialog, /export function buttonClass\(/)
  assert.match(dialog, /export function IconButton\(\{ label,[^)]*\}: Omit<ButtonProps, 'aria-label' \| 'title'> & \{ label: string \}\)/)
  // the step panel's button and label are the shared ones
  const levels = code['components/panels/AssemblyLevels.tsx']
  assert.match(levels, /export const BTN = buttonClass\('secondary', 'xs'\)/)
  assert.match(levels, /export const LABEL = SECTION_LABEL_CLASS/)
  // a Button whose only content is a sign has a name
  for (const [rel, text] of Object.entries(code)) {
    for (const m of text.matchAll(/<Button\b((?:(?!<\/Button>)[\s\S])*?)>\s*[×‹›+−]\s*<\/Button>/g)) {
      assert.match(m[1], /aria-label=/, `${rel}: a Button named by nothing but its sign`)
    }
  }
})

test('every control shows where the keyboard is: one ring in the action blue where it sets none of its own', async () => {
  const css = await readFile(join(ROOT, 'index.css'), 'utf8')
  assert.match(css, /:where\(button, a, summary, \[role="button"\][^)]*\):focus-visible \{\s*outline: 2px solid var\(--color-action\)/)
})
