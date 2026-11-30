// Guard: text can be copied (UI review 2026-11-29, 7.6; decision 0296). The app root does not switch selection off, so
// the tables, a finding's reason, the dialogs and the crash message can be selected and copied; only the strips that
// take clicks and drags switch it off: the toolbar, the view tabs, the workspace bands, the status bar, the tool strip,
// the bottom bar with the HUD, the canvas, and the columns of rows that take a click (the parts tree, the step list).
// A dialog is selectable whatever it is rendered in. The root's text colour is the chrome's, never a light theme's
// dark grey (text without its own colour was invisible on the dark chrome).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { srcPath } from './src-paths.mjs'

const read = (rel) => readFile(srcPath(`../../src/renderer/src/${rel}`, import.meta.url), 'utf8')

test('the app root lets text be selected and gives it the chrome\'s colour', async () => {
  const app = await read('App.tsx')
  const root = app.match(/<div className="(flex flex-col h-screen w-screen[^"]*)">/)
  assert.ok(root, 'the root div is found')
  assert.doesNotMatch(root[1], /\bselect-none\b/)
  assert.match(root[1], /\btext-chrome-text\b/)
  assert.doesNotMatch(app, /text-gray-900/)
})

test('the strips that take clicks and drags switch selection off, each on its own', async () => {
  for (const rel of ['components/layout/Toolbar.tsx', 'components/layout/ViewTabs.tsx', 'components/layout/StatusBar.tsx',
    'components/tools/ToolStrip.tsx', 'components/overlays/ContextHUD.tsx', 'components/layout/CanvasBottomBar.tsx',
    'components/UnifiedCanvas.tsx', 'components/panels/AssemblyWorkspace.tsx', 'components/manufacturing/ManufacturingWorkspace.tsx',
    'components/layout/AssemblyDrawer.tsx']) {
    assert.match(await read(rel), /\bselect-none\b/, rel)
  }
})

test('a dialog is selectable wherever it is rendered', async () => {
  const dialog = await read('components/ui/Dialog.tsx')
  assert.match(dialog, /role=\{role\}[\s\S]*?className=\{`[^`]*\bselect-text\b/)
})
