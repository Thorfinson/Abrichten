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
  // a project without entries gets its first one in the entries panel (decision 0362): the command that opens the panel
  // is the one way to it while the module shows nothing of itself
  'components/layout/CommandPalette.tsx': 'the command that opens the entries panel, also before a project has entries: the first entry is written there',
  'components/panels/CuttingList.tsx': 'the check list per part and the "not OK yet" marks, handed to the list as utils/partNotes',
  'components/panels/ShopDrawingsPanel.tsx': 'the same notes, handed to the drawings\' builder (utils/binderDrawings DrawingContext.notes)',
  'components/panels/OrderListPanel.tsx': 'the same notes, handed to the order list: a line whose part has an entry not OK yet is not ready to order (decision 0204)',
  // the binder's cut list and order list sections are what those lists' own prints hold (decision 0391), so they read the
  // notes those lists' panels read
  'components/panels/BinderPanel.tsx': 'the same notes, handed to the builder of the binder for its cut list and order list sections (utils/binder BinderOptions.notes)',
  'components/panels/AssemblyModePanel.tsx': 'the entries that name the shown step, checked as built after it, in the panel and its print',
  // the documents of a bundle (decision 0357): the set the export command writes, with what the entries say, read as the
  // command reads them
  'components/bundle/bundleDocuments.ts': 'what the entries say in the documents generated for a bundle: the check lists, the step lines, the entries not OK yet and the decisions log, handed to the one builder of the set',
  // the one list of findings reads the entries not OK yet as its own type (utils/findings DesignFinding, decision 0180)
  // and the entries that accept a finding, the same way (utils/findings FindingAcceptance, decision 0233); the findings
  // as they are now go the other way, and accepting a finding writes an entry through the module's own action
  'components/findings/designFindings.ts': 'the entries not OK yet and the entries that accept a finding in the list of findings, handed over as the list\'s own types; the findings as they are now, handed to the module',
  'components/findings/designFindingList.ts': 'the rules of that hand-over without the window, so the export command reads them for the findings document',
  // the statics a criterion "stands" reads, from the window's background runs, so a report never runs them on the
  // window's thread (decision 0260)
  'components/findings/designStatics.ts': 'hands the module the statics of the finished piece and the build states the window works out in the background',
  // the assistant's tools (spec 11 parts 2 and 3): the one file of the assistant that reads the module — the view an AI
  // gets, the entries not OK yet for the reading interface — and that tries and writes a proposal of entries through the
  // module's own write path (design/designSync tryInWindow, writeInWindowTold)
  'assistant/entries.ts': 'the entries in what the assistant\'s tools read, and a proposal of entries tried and written through the module\'s own write path',
  // the Texts panel (decision 0442): every text of the project and of its entries in both languages, an entry's written
  // and confirmed through the module's own write path
  'components/panels/TextsPanel.tsx': 'the entries\' texts beside the project\'s, written and confirmed through the module\'s own write path (designSync writeInWindow)',
  'components/panels/textsPanelModel.ts': 'the rows of the entries\' texts in both languages (entryTexts entryTextRows) and the word that accepted a translation (designModel textWordOf)',
  // a release keeps the translations apart from its fingerprint, of the entries file too where the window holds one, and
  // says when they changed (decision 0428): a hash and a count, handed to the store's release as a plain list of owners
  'components/release/ReleasePanel.tsx': 'the entries file the window holds, handed to the release so it keeps a hash of the entries\' translations and says when they changed',
  // and every output's band says it too (E88): one reading of the entries file the window holds, for the dialog and the band
  'components/release/ReleaseMark.tsx': 'the entries file the window holds, handed to every output\'s release mark so it says when the entries\' translations changed since the release'
}

test('the builders of the lists and drawings read the notes as their own type, never the module', async () => {
  // the document builders the window and the export command share (decision 0110) read the same type
  for (const file of ['utils/binderDrawings.ts', 'utils/binder.ts', 'utils/partNotes.ts', 'utils/assemblyInstructions.ts', 'utils/cutListDocument.ts', 'utils/documentSet.ts', 'utils/instructionDocument.ts', 'utils/orderList.ts', 'utils/orderListDocument.ts',
    // the list of findings and its document take the entries not OK yet as their own type (utils/findings DesignFinding),
    // and where a person stands with a finding is laid over the list from the list's own type of an acceptance
    'utils/findings.ts', 'utils/findingsDocument.ts', 'utils/findingStates.ts', 'utils/findingNotes.ts']) {
    const text = await readFile(join(ROOT, file), 'utf8')
    assert.ok(!/from '[^']*design\//.test(text), `${file} imports the design module`)
  }
  // the document set is handed what the module built — the notes, the step lines, the decisions log as a page, the
  // entries not OK yet — and builds none of it
  const set = await readFile(join(ROOT, 'utils/documentSet.ts'), 'utf8')
  for (const field of ['notes?: PartNotesInput', 'designSteps?:', 'decisionsLog?: { file: string; content: string } | { none: string }', 'designFindings?: DesignFinding[] | null']) {
    assert.ok(set.includes(field), `DocumentSetContext takes ${field}`)
  }
})

/** What the export command reads of the module, and where the window reads the same: one builder each, for both */
const COMMAND_READS = {
  'renderer/src/design/designModel.ts': ['readDesignText', 'design/designSync.ts', 'the entries file, read as the window reads it'],
  'renderer/src/design/designChecks.ts': ['designReport', 'components/findings/designFindings.ts', 'what the entries say against the model'],
  'renderer/src/design/designRefs.ts': ['modelIndex', 'design/designUi.tsx', 'the parts the words name'],
  'renderer/src/design/designOutputs.ts': ['partNotesInput', 'design/DesignMarks.tsx', 'the check list per part and the lines at a step'],
  // the design module's decisions log (decision 0191): the page the entries panel exports
  'renderer/src/design/decisionsLog.ts': ['decisionsLogMarkdown', 'design/DesignPanel.tsx', 'the project\'s decisions log as a page'],
  // the manufacturing output's findings document (decision 0180): the entries not OK yet as the window's list reads them
  'renderer/src/components/findings/designFindingList.ts': ['designFindingsOf', 'components/findings/designFindings.ts', 'the entries not OK yet, as findings']
}

test('the export command reads the module through the builders the window calls, each named', async () => {
  const reads = async (script) => [...(await readFile(join(SRC, '../scripts', script), 'utf8'))
    .matchAll(/const \{ ([^}]+) \} = await app\('(renderer\/src\/(?:design|components)\/[^']+)'\)/g)].map((m) => [m[2], m[1].split(',').map((n) => n.trim())])
  const read = await reads('export-documents.mjs')
  assert.deepEqual(read.map(([file]) => file).sort(), Object.keys(COMMAND_READS).sort(), 'the command reads another file of the module: say here which builder, and where the window calls it')
  // the interface for outside evaluations reads the entries for its findings through the same builders, and nothing else
  const evaluation = await reads('evaluate-project.mjs')
  assert.deepEqual(evaluation.map(([file]) => file).sort(), ['renderer/src/components/findings/designFindingList.ts', 'renderer/src/design/designChecks.ts',
    'renderer/src/design/designModel.ts', 'renderer/src/design/designRefs.ts'])
  for (const [file, names] of [...read, ...evaluation]) {
    const [builder, windowFile] = COMMAND_READS[file]
    assert.ok(names.includes(builder), `the command takes ${builder} from ${file}`)
    const window = await readFile(join(ROOT, windowFile), 'utf8')
    assert.match(window, new RegExp(`\\b${builder}\\(`), `${windowFile} calls ${builder} too`)
  }
})

test('one reader hands the entries not OK yet to the list of findings, one the entries that accept a finding, and one builder writes the decisions log', async () => {
  const defined = { designFindingsOf: [], findingAcceptancesOf: [], decisionsLogMarkdown: [] }
  for (const file of await sources(ROOT)) {
    const text = await readFile(file, 'utf8')
    for (const name of Object.keys(defined)) if (new RegExp(`\\b(?:function|const) ${name}\\b`).test(text)) defined[name].push(relative(ROOT, file))
  }
  assert.deepEqual(defined, { designFindingsOf: ['components/findings/designFindingList.ts'], findingAcceptancesOf: ['components/findings/designFindingList.ts'], decisionsLogMarkdown: ['design/decisionsLog.ts'] })
  // the window's hook asks those readers, against the findings as they are now, and builds no finding and no
  // acceptance of its own
  const hook = await readFile(join(ROOT, 'components/findings/designFindings.ts'), 'utf8')
  assert.match(hook, /import \{ designFindingsOf, findingAcceptancesOf \} from '\.\/designFindingList'/)
  assert.match(hook, /designFindingsOf\(designReport\(design, project, now\), words\)/)
  // the reason in the window's language (decision 0423): the words it reads in, nothing else
  assert.match(hook, /findingAcceptancesOf\(designReport\(design, project, now\), words\)/)
  assert.doesNotMatch(hook, /\.notOk\b|kinds:|\.links\b|\.reason\?*\.trim/)
  // the reader gives every reason's words through the module's own text rule, so a reason added to the module (the
  // door an entry came through, decision 0194) reads the same in the list, the document and the entries panel
  const reader = await readFile(join(ROOT, 'components/findings/designFindingList.ts'), 'utf8')
  assert.match(reader, /reasonText\(e\.reasons\[0\], words\)/)
  assert.match(reader, /kinds: \[\.\.\.e\.notOk\]/)
  // which entries accept a finding is the module's rule, asked there; the reader hands on what it gives
  assert.match(reader, /acceptedFindings\(r\.entry\)/)
  assert.doesNotMatch(reader, /status ===|'decision'/)
  // the list itself takes the acceptances as its own type and never asks the module: nor do the window's mark "seen"
  // and the panel, which reach the module through the mount only
  for (const file of ['components/findings/useFindings.ts', 'components/findings/FindingsPanel.tsx', 'components/findings/seenFindings.ts']) {
    assert.ok(!/from '[^']*\/design\/[^']*'/.test(await readFile(join(ROOT, file), 'utf8')), `${file} imports the design module`)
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
  // but what a release keeps of the entries file's translations (decision 0428): a hash and a count, no entry and no text
  // of the module, so the release can say when they changed since
  const text = (await readFile(join(ROOT, 'types/furniture.ts'), 'utf8')).replace(/^\s*entries\?: ReleaseTextsHash\r?$/m, '')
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
