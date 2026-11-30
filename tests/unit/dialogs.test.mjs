// Guard: every modal is the one dialog (components/ui/Dialog.tsx, decision 0296). Nothing else lays an overlay over the
// whole window (`fixed inset-0`) or says it is modal (`aria-modal="true"`), apart from the command palette and the crash
// screen, which are listed below with the reason; the list can only shrink. A dialog's width is one of four sizes, never
// a width of its own: Dialog takes no className, only `size` (sm 480, md 640, lg 900, xl 1180) and `tall`. Its close is
// the one CloseButton, also in the panels that close without being modal. A menu opened at a point is the shared one
// (components/ui/ContextMenu.tsx).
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
const read = (rel) => readFile(join(ROOT, rel), 'utf8')

/** The attributes of each JSX opening tag that `start` finds: up to the first `>` outside braces, the braces' contents left out */
function openingTags(text, start) {
  const out = []
  for (const m of text.matchAll(start)) {
    let depth = 0, own = ''
    for (let i = m.index + m[0].length; i < text.length; i++) {
      const c = text[i]
      if (c === '{') depth++
      else if (c === '}') depth--
      else if (c === '>' && depth === 0) break
      else if (depth === 0) own += c
    }
    out.push(own)
  }
  return out
}

/** The overlays over the whole window that are no dialog, and why */
const ALLOWED = {
  'components/ui/Dialog.tsx': 'the one dialog',
  'components/layout/CommandPalette.tsx': 'the command palette: a search field at the top, above every dialog (z palette)',
  'components/ErrorBoundary.tsx': 'the crash screen: the window is gone, nothing lies behind it'
}
const MODAL_ATTR = /(?<![[\w])aria-modal="true"/

test('no overlay covers the window, and nothing says it is modal, but the dialog, the palette and the crash screen', async () => {
  const found = {}
  for (const file of await sources(ROOT)) {
    const rel = relative(ROOT, file)
    const text = await readFile(file, 'utf8')
    if (/\bfixed inset-0\b/.test(text) || MODAL_ATTR.test(text)) found[rel] = true
  }
  const fresh = Object.keys(found).filter((f) => !(f in ALLOWED))
  assert.deepEqual(fresh, [], 'these build a modal of their own: use components/ui/Dialog.tsx')
  const gone = Object.keys(ALLOWED).filter((f) => !(f in found))
  assert.deepEqual(gone, [], 'these no longer have an overlay: take them off the list')
})

test('a dialog has one of four widths and no class of its own', async () => {
  const dialog = await read('components/ui/Dialog.tsx')
  const props = dialog.match(/export interface DialogProps \{([\s\S]*?)\n\}/)
  assert.ok(props, 'DialogProps is found')
  assert.doesNotMatch(props[1], /\bclassName\b/, 'a dialog takes no className: its width is a size')
  assert.match(dialog, /sm: 'w-\[480px\]', md: 'w-\[640px\]', lg: 'w-\[900px\]', xl: 'w-\[1180px\]'/)
  // no caller passes a width of its own (the type forbids it; the scan says where); a workshop output's frame is the
  // dialog in the design and assembly workspaces (components/manufacturing/OutputFrame, decision 0328)
  let seen = 0
  for (const file of await sources(ROOT)) {
    const rel = relative(ROOT, file)
    for (const attrs of openingTags(await readFile(file, 'utf8'), /<(?:Dialog|ToolDialog|OutputFrame)\b/g)) {
      seen++
      assert.doesNotMatch(attrs, /\bclassName=/, `${rel}: a dialog with a class of its own`)
    }
  }
  assert.ok(seen > 30, `the scan sees the dialogs (${seen})`)
})

test('the panels that close without being modal use the one close button', async () => {
  for (const rel of ['components/findings/FindingsPanel.tsx', 'components/overlays/FloatingPropertiesCard.tsx',
    'components/panels/AssemblyModePanel.tsx', 'components/overlays/StaticLegend.tsx', 'components/ai/ChatPanel.tsx',
    'components/panels/StaticSummaryPanel.tsx']) {
    const text = await read(rel)
    assert.match(text, /<CloseButton\b/, rel)
    assert.doesNotMatch(text, />×<\/button>/, `${rel}: a × of its own`)
  }
})

test('the parts column\'s assembly menu is the shared menu', async () => {
  const drawer = await read('components/layout/AssemblyDrawer.tsx')
  assert.match(drawer, /<PopupMenu\b/)
  assert.doesNotMatch(drawer, /z-\[100\]/)
  const menu = await read('components/ui/ContextMenu.tsx')
  assert.match(menu, /export function PopupMenu/)
  assert.match(menu, /role="menu"/)
})
