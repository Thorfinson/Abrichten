// A conversation with the assistant, saved into the project (spec 11 part 8, decision 0362): what the bundle's layer
// does with it. Known answers, on invented data:
//  - the layout knows a saved conversation by its name (src/shared/bundle.ts) and keeps it where it does not keep what
//    is generated;
//  - the desktop app writes a new text file into documents/ beside the project file, never over one, under no other
//    name and for no other project file, and "Save as bundle" takes it from the folder;
//  - the web page holds it in the tab, hands it over with "Save" in the bundle, and keeps it when the bundle is opened
//    again — the same bytes when saved once more; the generated documents of a bundle are still not kept, and the
//    published example takes none.
// What the conversation makes of it: assistant-conversation-saved.test.mjs.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { unzipSync } from 'fflate'
import { app } from '../../scripts/lib/app.mjs'

const { conversationFileName, isConversationFile, keptDocuments, bundleRefusalOf, packBundle, unpackBundle, DOCUMENTS_DIR } = await app('shared/bundle.ts')
const { saveConversationFile, readProjectFolder, packProjectFolder } = await app('main/bundleFolder.ts')
const { registerBundleIpc } = await app('main/bundleIpc.ts')
const { createWebFiles } = await app('renderer/src/services/webFiles.ts')
const { projectFileContent } = await app('shared/projectFile.ts')
const { validateProject } = await app('renderer/src/utils/validateProject.ts')

const sha = (b) => createHash('sha256').update(b).digest('hex')
const utf8 = (text) => new TextEncoder().encode(text)
const AT = new Date(2026, 10, 30, 14, 5, 9)
const NAME = 'assistant-conversation-2026-11-30-140509.txt'

test('the layout knows a saved conversation by its name, and keeps it where it does not keep what is generated', async () => {
  assert.equal(conversationFileName(AT), NAME)
  assert.equal(conversationFileName(AT, 2), 'assistant-conversation-2026-11-30-140509-2.txt')
  for (const ok of [NAME, 'assistant-conversation-2026-11-30-140509-2.txt', 'assistant-conversation-2026-01-01-000000-99.txt']) assert.equal(isConversationFile(ok), true, ok)
  for (const no of ['conversation.txt', 'assistant-conversation-2026-11-30.txt', 'assistant-conversation-2026-11-30-140509.md', `x/${NAME}`, `../${NAME}`, 'Musterregal_cut_list.csv', 'assistant-conversation-2026-11-30-140509-0.txt', '']) assert.equal(isConversationFile(no), false, no)
  assert.deepEqual(keptDocuments([{ name: 'Musterregal_binder.html' }, { name: NAME }, { name: `alt/${NAME}` }]).map((d) => d.name), [NAME])
  // a bundle holds it under documents/, as text, and reads it back as a document
  const zip = await packBundle({ project: { name: 'Musterregal.abrichten.json', bytes: utf8('{}') }, entries: null, attachments: [], documents: [{ name: NAME, bytes: utf8('Mitschrift') }] })
  assert.deepEqual(Object.keys(unzipSync(zip)).sort(), ['Musterregal.abrichten.json', `${DOCUMENTS_DIR}/${NAME}`])
  assert.deepEqual((await unpackBundle(zip)).documents.map((d) => [d.name, new TextDecoder().decode(d.bytes)]), [[NAME, 'Mitschrift']])
})

/** A project folder on a disk, with a generated document in documents/ */
async function folder(t) {
  const root = await mkdtemp(join(tmpdir(), 'abrichten-gespraech-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const dir = join(root, 'Musterregal')
  await mkdir(join(dir, 'documents'), { recursive: true })
  const file = join(dir, 'Musterregal.abrichten.json')
  await writeFile(file, projectFileContent(validateProject({ id: 'musterregal', name: 'Musterregal', assemblies: [] })))
  await writeFile(join(dir, 'documents', 'Musterregal_cut_list.csv'), 'Nr\n')
  return { root, dir, file }
}

test('the desktop app writes it beside the project file, never over one, and "Save as bundle" takes it from the folder', async (t) => {
  const p = await folder(t)
  const first = await saveConversationFile(p.file, NAME, 'erste Mitschrift')
  assert.deepEqual(first, { file: NAME })
  assert.equal(await readFile(join(p.dir, 'documents', NAME), 'utf8'), 'erste Mitschrift')
  // the same second again: a new file with a count, the first as it was
  assert.deepEqual(await saveConversationFile(p.file, NAME, 'zweite Mitschrift'), { file: 'assistant-conversation-2026-11-30-140509-2.txt' })
  assert.deepEqual(await saveConversationFile(p.file, 'assistant-conversation-2026-11-30-140509-2.txt', 'dritte'), { file: 'assistant-conversation-2026-11-30-140509-3.txt' })
  assert.equal(await readFile(join(p.dir, 'documents', NAME), 'utf8'), 'erste Mitschrift')
  // nothing else can be written this way: no other name, no path
  for (const name of ['notiz.txt', `../${NAME}`, 'Musterregal.abrichten.json', `sub/${NAME}`, 'Musterregal_cut_list.csv', 42]) {
    await assert.rejects(saveConversationFile(p.file, name, 'x'), (err) => bundleRefusalOf(err)?.code === 'unsafeName', String(name))
  }
  assert.deepEqual((await readdir(p.dir)).sort(), ['Musterregal.abrichten.json', 'documents'])
  // packing as the window does: no generated documents asked for — the conversations are in it, the old cut list is not
  const plain = await readProjectFolder(p.file, null)
  assert.deepEqual(plain.parts.documents.map((d) => d.name).sort(), [NAME, 'assistant-conversation-2026-11-30-140509-2.txt', 'assistant-conversation-2026-11-30-140509-3.txt'].sort())
  // with documents generated then: those, and the conversations
  const generated = await packProjectFolder(p.file, [{ name: 'Musterregal_binder.html', bytes: Buffer.from('<p>Mappe</p>') }])
  const members = unzipSync(generated.bytes)
  assert.deepEqual(Object.keys(members).filter((n) => n.startsWith('documents/')).sort(), ['documents/Musterregal_binder.html', `documents/${NAME}`, 'documents/assistant-conversation-2026-11-30-140509-2.txt', 'documents/assistant-conversation-2026-11-30-140509-3.txt'].sort())
  assert.equal(Buffer.from(members[`documents/${NAME}`]).toString('utf8'), 'erste Mitschrift')
  // the folder as it is (scripts/bundle.mjs): everything under documents/, as before
  assert.equal((await readProjectFolder(p.file, 'folder')).parts.documents.length, 4)

  // the channel: for the project file the window holds, and for no other
  const channels = new Map()
  registerBundleIpc({
    handle: (channel, listener) => channels.set(channel, listener), held: () => ({ path: p.file, target: p.file }),
    saveDialog: async () => ({ canceled: true }), openDialog: async () => ({ canceled: true, filePaths: [] }), openPath: async () => '', trash: async () => {}, german: () => true
  })
  const call = (...args) => channels.get('document:save')('window', ...args)
  assert.deepEqual(await call(p.file, 'assistant-conversation-2026-12-01-080000.txt', 'über den Kanal'), { file: 'assistant-conversation-2026-12-01-080000.txt' })
  await assert.rejects(async () => call(join(p.root, 'Anderes.abrichten.json'), NAME, 'x'), /abrichten:design-no-project/)
  await assert.rejects(async () => call(p.file, 'notiz.txt', 'x'), (err) => bundleRefusalOf(err)?.code === 'unsafeName')
})

test('the web page holds it in the tab, hands it over with "Save", and keeps it when the bundle is opened again', async () => {
  const PROJECT = '{\n  "formatVersion": 2,\n  "id": "musterregal",\n  "name": "Musterregal",\n  "assemblies": []\n}'
  const page = (picks = []) => createWebFiles({
    examples: ['example-kitchen'], startExample: null, t: (key) => key, hash: async (t) => sha(t), hashBytes: async (b) => sha(b),
    pick: async () => picks.shift() ?? null, read: async (path) => (path.endsWith('example-kitchen.abrichten.json') ? PROJECT : null)
  })
  const api = page([{ name: 'Musterregal.abrichten.json', text: PROJECT, modifiedAt: 1 }])
  const seen = await api.fileOpen()
  await api.acceptFile(seen.token)
  const target = seen.revision.target
  assert.deepEqual(api.state(), { own: true, entries: false, attachments: 0, documents: 0, saves: 'file', unsaved: false, bytes: PROJECT.length, large: false })
  assert.deepEqual(await api.documentSave(target, NAME, 'Mitschrift äöü'), { file: NAME })
  // unsaved work in the tab, and "Save" is the bundle now
  assert.deepEqual({ ...api.state(), bytes: 0 }, { own: true, entries: false, attachments: 0, documents: 1, saves: 'bundle', unsaved: true, bytes: 0, large: false })
  assert.deepEqual(await api.documentSave(target, NAME, 'noch eine'), { file: 'assistant-conversation-2026-11-30-140509-2.txt' }, 'never over one that is there')
  await assert.rejects(api.documentSave(target, 'notiz.txt', 'x'), (err) => bundleRefusalOf(err)?.code === 'unsafeName')
  await assert.rejects(api.documentSave('web:file:Anderes.abrichten.json', NAME, 'x'), /abrichten:design-no-project/)
  const saved = await api.save('Musterregal.abrichten.json', PROJECT)
  assert.equal(saved.name, 'Musterregal.abrichten.zip')
  const members = unzipSync(saved.bytes)
  assert.deepEqual(Object.keys(members).sort(), ['Musterregal.abrichten.json', `documents/${NAME}`, 'documents/assistant-conversation-2026-11-30-140509-2.txt'].sort())
  assert.equal(new TextDecoder().decode(members[`documents/${NAME}`]), 'Mitschrift äöü')
  assert.equal(new TextDecoder().decode(members['Musterregal.abrichten.json']), PROJECT, 'the project file byte for byte')
  assert.equal(api.state().unsaved, false)
  // opened again: the conversations are kept, a generated document is not — and that is said; saved once more, the same bytes
  const withGenerated = await packBundle({ ...(await unpackBundle(saved.bytes)), documents: [...(await unpackBundle(saved.bytes)).documents, { name: 'Musterregal_cut_list.csv', bytes: utf8('Nr\n') }] })
  const again = page([{ name: 'x.zip', bytes: withGenerated, modifiedAt: 2 }])
  const reopened = await again.fileOpen()
  assert.deepEqual(reopened.bundle, { leftOut: [], documentsNotKept: 1 })
  await again.acceptFile(reopened.token)
  assert.equal(again.state().documents, 2)
  assert.equal(again.state().unsaved, false)
  assert.deepEqual((await again.save('Musterregal.abrichten.json', PROJECT)).bytes, saved.bytes)
  // the published example is shown and never changed: no conversation is saved into it either
  const example = page()
  const shown = await example.exampleFile('example-kitchen')
  await example.acceptFile(shown.token)
  await assert.rejects(example.documentSave(shown.revision.target, NAME, 'x'), /webPage\.entriesNotWritten/)
  assert.equal(example.state().documents, 0)
})
