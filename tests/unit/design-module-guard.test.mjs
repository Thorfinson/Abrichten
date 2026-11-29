// Guard: the design module is optional and apart (specs 06 and 09, decision 0070). The app's core does not
// depend on it: only the mount points import from design/ (the app, the properties card, the HUD, the AI chat, and
// the panels of the cut list, the shop drawings and the assembly step, decision 0142), nothing of the model, the
// lists' builders, the store or the services does — the builders read a type of their own (utils/partNotes); the
// project file format knows nothing of it. The main process and the preload offer the two calls of the entries
// file, on the same channels.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { srcPath, relative } from './src-paths.mjs'

const ROOT = srcPath('../../src/renderer/src/', import.meta.url)
const SRC = srcPath('../../src/', import.meta.url)

async function sources(dir) {
  const out = []
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) out.push(...await sources(path))
    else if (/\.(ts|tsx)$/.test(entry.name)) out.push(path)
  }
  return out
}

/** Where the module is mounted, and why */
const MOUNTS = {
  'App.tsx': 'hosts the module (reading the entries file, the entries panel)',
  'components/overlays/FloatingPropertiesCard.tsx': 'the entries of the selected part',
  'components/overlays/ContextHUD.tsx': 'the module\'s light',
  'components/ai/ChatPanel.tsx': 'the entries in the AI context, only when the module is there',
  'components/panels/CuttingList.tsx': 'the check list per part and the "not OK yet" marks, handed to the list as utils/partNotes',
  'components/panels/ShopDrawingsPanel.tsx': 'the same notes, handed to the drawings\' builder (utils/binderDrawings DrawingContext.notes)',
  'components/panels/OrderListPanel.tsx': 'the same notes, handed to the order list: a line whose part has an entry not OK yet is not ready to order (decision 0204)',
  'components/panels/AssemblyModePanel.tsx': 'the entries that name the shown step, checked as built after it, in the panel and its print',
  // the one list of findings reads the entries not OK yet as its own type (utils/findings DesignFinding, decision 0180)
  'components/findings/designFindings.ts': 'the entries not OK yet in the list of findings, handed over as the list\'s own type',
  'components/findings/designFindingList.ts': 'the rule of that hand-over without the window, so the export command reads it for the findings document'
}

test('the builders of the lists and drawings read the notes as their own type, never the module', async () => {
  // the document builders the window and the export command share (decision 0110) read the same type
  for (const file of ['utils/binderDrawings.ts', 'utils/partNotes.ts', 'utils/assemblyInstructions.ts', 'utils/cutListDocument.ts', 'utils/documentSet.ts', 'utils/instructionDocument.ts', 'utils/orderList.ts', 'utils/orderListDocument.ts']) {
    const text = await readFile(join(ROOT, file), 'utf8')
    assert.ok(!/from '[^']*design\//.test(text), `${file} imports the design module`)
  }
})

test('only the mount points import the design module; it imports nothing that imports it back', async () => {
  const importers = []
  for (const file of await sources(ROOT)) {
    const rel = relative(ROOT, file)
    if (rel.startsWith('design/')) {
      const text = await readFile(file, 'utf8')
      // the app's shared controls (components/ui) are fine; a mount point would make a circle
      assert.ok(!/from '\.\.\/(?:App|components\/overlays\/(?:FloatingPropertiesCard|ContextHUD)|components\/ai\/ChatPanel)'/.test(text), `${rel} imports a mount point`)
      continue
    }
    if (/from '[^']*\/design\/[^']*'/.test(await readFile(file, 'utf8'))) importers.push(rel)
  }
  assert.deepEqual(importers.sort(), Object.keys(MOUNTS).sort(), 'a new place that imports the design module: say why here, or leave it out')
})

test('the project file format has no field of the module', async () => {
  const text = await readFile(join(ROOT, 'types/furniture.ts'), 'utf8')
  assert.ok(!/entwurf|designEntr|entries\??:/i.test(text))
  assert.ok(!/design\//.test(await readFile(join(ROOT, 'utils/validateProject.ts'), 'utf8')))
})

test('the main process and the preload offer the entries file on the same channels', async () => {
  const main = await readFile(join(SRC, 'main/index.ts'), 'utf8')
  const preload = await readFile(join(SRC, 'preload/index.ts'), 'utf8')
  for (const channel of ['design:read', 'design:write']) {
    assert.ok(main.includes(`ipcMain.handle('${channel}'`), `main handles ${channel}`)
    assert.ok(preload.includes(`ipcRenderer.invoke('${channel}'`), `the preload invokes ${channel}`)
  }
  // only for the project file the window holds: never a path from the page
  assert.match(main, /filesFor\(event\)\.binding[\s\S]{0,120}held\.target !== projectTarget/)
})
