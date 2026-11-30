// Guard: one type scale (decision 0297). index.css names four steps — label 10 px (uppercase labels, kbd and badges
// only), meta 11 px (hints, field labels, inputs and every small content), body 12 px, title 14 px — and one uppercase
// label, the `section-label` utility (SECTION_LABEL_CLASS). The hint grey reads at 4.5:1 on the chrome where it carries
// words, and the glass card's faint white (30–45 %) is gone. The arbitrary small sizes that remain are counted, and the
// counts can only fall: a new `text-[9px]` or `text-[10px]` fails, and so does a count that fell without its maximum.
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
    else if (/\.(ts|tsx)$/.test(entry.name)) out.push(path)
  }
  return out
}
const css = await readFile(join(ROOT, 'index.css'), 'utf8')
const code = Object.fromEntries(await Promise.all((await sources(ROOT)).map(async (f) => [relative(ROOT, f), await readFile(f, 'utf8')])))

const luminance = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const contrast = (a, b) => { const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05) }
const token = (name) => css.match(new RegExp(`--${name}:\\s*([^;]+);`))?.[1].trim()

test('four type steps and one uppercase label', () => {
  assert.equal(token('text-label'), '10px')
  assert.equal(token('text-meta'), '11px')
  assert.equal(token('text-body'), '12px')
  assert.equal(token('text-title'), '14px')
  const label = css.match(/@utility section-label \{([^}]*)\}/)
  assert.ok(label, 'index.css has the section-label utility')
  assert.match(label[1], /font-size:\s*var\(--text-label\)/)
  assert.match(label[1], /text-transform:\s*uppercase/)
  assert.match(code['components/ui/Dialog.tsx'], /export const SECTION_LABEL_CLASS = 'section-label text-chrome-hint'/)
})

test('the hint grey reads at 4.5:1 on the chrome', () => {
  const hint = token('color-chrome-hint').slice(0, 7)
  for (const bg of ['color-chrome-bg', 'color-chrome-deep']) {
    const ratio = contrast(hint, token(bg).slice(0, 7))
    assert.ok(ratio >= 4.5, `chrome-hint on ${bg}: ${ratio.toFixed(2)}:1`)
  }
})

test('the glass card\'s faint white is gone', () => {
  const faint = Object.entries(code).flatMap(([rel, text]) =>
    [...text.matchAll(/(?<=[\s"'`{])text-white\/(?:30|35|40|45)(?=[\s"'`}])/g)].map(() => rel))
  assert.deepEqual(faint, [], 'text at 30–45 % white is below 4.5:1 on the glass: take text-chrome-hint')
})

/** The uppercase labels still in a recipe of their own, and why; the list can only shrink */
const LABELS_LEFT = {
  'components/overlays/hudLight.ts': 'the HUD lights: a light is a button whose label is its state, kept as the HUD branch set it (decision 0284)',
  'components/panels/AssemblyModePanel.tsx': 'the step panel\'s phase heading (before, do, check, after): a heading above the labels, 11 px',
  'components/layout/DimensionInputs.tsx': 'the light theme\'s axis letter of the position fields: restyled with the fields'
}

test('an uppercase label is the one label; those left in a recipe of their own only shrink', () => {
  const found = {}
  for (const [rel, text] of Object.entries(code)) {
    if (rel === 'utils/assemblyInstructions.ts') continue   // the printed instructions' own style sheet
    for (const line of text.split('\n')) {
      if (!/(?<=[\s"'`])uppercase(?=[\s"'`])/.test(line) || /section-label/.test(line)) continue
      if (/(?<=[\s"'`])(?:text-\[\d+px\]|text-xs|text-sm)(?=[\s"'`])/.test(line)) found[rel] = true
    }
  }
  assert.deepEqual(Object.keys(found).filter((f) => !(f in LABELS_LEFT)), [], 'an uppercase label of its own: use section-label (SECTION_LABEL_CLASS)')
  assert.deepEqual(Object.keys(LABELS_LEFT).filter((f) => !(f in found)), [], 'these use the one label now: take them off LABELS_LEFT')
})

/** The most uses of each small arbitrary size: lower a number when a use goes, never raise it */
const MAX = { 'text-[8px]': 3, 'text-[9px]': 2, 'text-[10px]': 2 }

test('the small arbitrary sizes only fall', () => {
  for (const [cls, max] of Object.entries(MAX)) {
    const re = new RegExp(cls.replace(/[[\]]/g, '\\$&'), 'g')
    const where = Object.entries(code).flatMap(([rel, text]) => [...text.matchAll(re)].map(() => rel))
    assert.ok(where.length <= max, `${cls}: ${where.length} uses, at most ${max} (content is at least text-meta, 11 px): ${[...new Set(where)].join(', ')}`)
    assert.equal(where.length, max, `${cls}: ${where.length} uses now — lower MAX to ${where.length}`)
  }
})
