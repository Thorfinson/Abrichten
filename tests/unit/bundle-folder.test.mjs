// The bundle and the attachments on a disk (spec 11 part 9; decisions 0354, 0355, 0357): what the desktop app's main
// process does, and scripts/bundle.mjs with the same functions. Known answers, on an invented "Musterregal":
//  - a file added to a project is attachments/<sha256>.<ext> beside the project file; the same bytes twice are one file;
//  - a folder packed and unpacked again gives the project file byte for byte as it was on disk, the entries, every
//    attachment with its hash, and the documents only when asked for; a file no entry names is kept and named, a
//    missing one is reported;
//  - never in a bundle: anything else of the folder — the settings, a key, a claim, a note;
//  - unpacking writes over nothing, and goes into the chosen folder only when that is empty;
//  - the desktop app's channels answer only for the project file the window holds; opening a bundle asks for a folder,
//    unpacks, and hands back its project file as any file is observed; "Save as bundle" writes through a save dialog,
//    never over a file of the project;
//  - the command packs, unpacks, lists and attaches, and refuses in words;
//  - the published example carries no attachments: scripts/publish-example.mjs writes the files it writes without them.
// The rules without a disk: bundle.test.mjs.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { unzipSync } from 'fflate'

const { packProject, unpackBundleFile, listBundle, attachFile } = await import('../../scripts/bundle.mjs')
const { editDesign } = await import('../../scripts/edit-design.mjs')
const { publishExample } = await import('../../scripts/publish-example.mjs')
const { projectFileContent } = await import('../../src/shared/projectFile.ts')
const { validateProject } = await import('../../src/renderer/src/utils/validateProject.ts')
const { BundleRefusal, attachmentFileName, bundleRefusalOf, isZip } = await import('../../src/shared/bundle.ts')
const { addAttachment, attachmentsDirFor, listAttachments, packProjectFolder, readAttachment, readBundleFile, readProjectFolder, unpackFolderFor, unpackInto } = await import('../../src/main/bundleFolder.ts')
const { registerBundleIpc } = await import('../../src/main/bundleIpc.ts')
const { LastFile } = await import('../../src/main/lastFile.ts')

const run = promisify(execFile)
const sha = (b) => createHash('sha256').update(b).digest('hex')
const SHEET = Buffer.from([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37, 0, 1, 2, 3, 255, 254])
const PHOTO = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 9, 8, 7, 6, 5])
const board = (id, name, [x, y, z], [w, h, d], partNo) => ({
  id, name, width: w, height: h, depth: d, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex', color: '#d2b48c', role: 'carcass', partNo
})
const musterregal = () => ({
  id: 'musterregal', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  assemblies: [{ id: 'regal', name: 'Regal', visible: true, joints: [], boards: [
    board('sl', 'Seite links', [0, 0, 0], [18, 700, 300], 1),
    board('sr', 'Seite rechts', [582, 0, 0], [18, 700, 300], 2)
  ] }]
})

/** A project folder: the project file, and what `fill` adds */
async function setup(t) {
  const root = await mkdtemp(join(tmpdir(), 'abrichten-bundle-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const dir = join(root, 'Musterregal')
  await mkdir(dir)
  const file = join(dir, 'Musterregal.abrichten.json')
  await writeFile(file, projectFileContent(validateProject(musterregal())))
  return { root, dir, file, entries: join(dir, 'Musterregal.abrichten.entwurf.json') }
}
/** The folder with an entry that names a data sheet, a photo no entry names, and what is never the bundle's */
async function filled(t) {
  const p = await setup(t)
  const sheetSrc = join(p.root, 'Datenblatt Backofen.pdf')
  await writeFile(sheetSrc, SHEET)
  const added = await attachFile(p.file, sheetSrc)
  assert.equal(added.ok, true, JSON.stringify(added.error))
  const r = await editDesign(p.file, { expectedSha256: null, agent: 'person', at: '2026-03-02', actions: [
    { action: 'addEntry', args: [{ kind: 'source', statement: 'Datenblatt des Backofens', links: [{ kind: 'part', id: 'sl' }] }] },
    { action: 'attach', args: ['E1', added.names] }
  ] })
  assert.equal(r.ok, true, JSON.stringify(r.error))
  await addAttachment(p.file, 'Foto Nische.jpg', PHOTO)
  // beside the project: what a folder also holds, and what is never part of a bundle
  await writeFile(join(p.dir, 'settings.json'), '{"apiKey":"sk-nicht-echt"}')
  await writeFile(join(p.dir, '.abrichten-musterregal.lock'), 'x')
  await writeFile(join(p.dir, 'decisions-log.md'), '# Log')
  await writeFile(join(attachmentsDirFor(p.file), 'Datenblatt alt.pdf'), SHEET)
  await mkdir(join(p.dir, 'documents', 'plan'), { recursive: true })
  await writeFile(join(p.dir, 'documents', 'Musterregal_cut_list.csv'), 'Nr;Name\n')
  await writeFile(join(p.dir, 'documents', 'plan', 'Blatt 1.html'), '<p>1</p>')
  return { ...p, sheet: added.attachment.file, photo: attachmentFileName(sha(PHOTO), 'image/jpeg') }
}

test('a file added to a project lies in attachments/ under the hash of its bytes; the same bytes twice are one file', async (t) => {
  const { file, dir } = await setup(t)
  assert.deepEqual(await listAttachments(file), [], 'no folder yet: none')
  const added = await addAttachment(file, 'Datenblatt Backofen.PDF', SHEET)
  assert.deepEqual(added, { hash: sha(SHEET), type: 'application/pdf', file: `${sha(SHEET)}.pdf`, size: SHEET.length })
  assert.deepEqual(await readFile(join(dir, 'attachments', added.file)), SHEET)
  const before = (await stat(join(dir, 'attachments', added.file))).mtimeMs
  // once more, under another name: the same file, not written again
  assert.deepEqual(await addAttachment(file, 'Kopie.pdf', SHEET), added)
  assert.equal((await stat(join(dir, 'attachments', added.file))).mtimeMs, before)
  assert.deepEqual(await readdir(join(dir, 'attachments')), [added.file])
  assert.deepEqual(await listAttachments(file), [{ name: added.file, size: SHEET.length, hash: sha(SHEET) }])
  assert.deepEqual(Buffer.from(await readAttachment(file, added.file)), SHEET)
  assert.equal(await readAttachment(file, `${'a'.repeat(64)}.pdf`), null)
  // a kind of file an entry does not take, and a name that is a path: refused, nothing written
  await assert.rejects(addAttachment(file, 'setup.exe', SHEET), /abrichten:attachment-type setup\.exe/)
  await assert.rejects(readAttachment(file, '../Musterregal.abrichten.json'), (err) => err instanceof BundleRefusal && err.code === 'unsafeName')
  assert.deepEqual(await readdir(join(dir, 'attachments')), [added.file])
  // a file whose bytes changed under its name is listed with the hash it has now
  await new Promise((done) => setTimeout(done, 20))
  await writeFile(join(dir, 'attachments', added.file), PHOTO)
  assert.deepEqual(await listAttachments(file), [{ name: added.file, size: PHOTO.length, hash: sha(PHOTO) }])
})

test('a folder packed is the project file as it is on disk, the entries and every attachment; nothing else of the folder', async (t) => {
  const p = await filled(t)
  // the file as a person has it on disk, not as the app would write it: kept byte for byte
  const onDisk = Buffer.concat([await readFile(p.file), Buffer.from('\n\n')])
  await writeFile(p.file, onDisk)
  const packed = await packProjectFolder(p.file)
  assert.equal(isZip(packed.bytes), true)
  const members = unzipSync(packed.bytes)
  assert.deepEqual(Object.keys(members).sort(), ['Musterregal.abrichten.entwurf.json', 'Musterregal.abrichten.json', `attachments/${p.sheet}`, `attachments/${p.photo}`].sort())
  assert.equal(sha(members['Musterregal.abrichten.json']), sha(onDisk), 'the project file, byte for byte')
  assert.equal(sha(members['Musterregal.abrichten.entwurf.json']), sha(await readFile(p.entries)))
  assert.equal(sha(members[`attachments/${p.sheet}`]), sha(SHEET))
  // what the entries name, and what no entry names: kept, and named
  assert.deepEqual(packed.report.named.map((a) => [a.file, a.entries, a.state, a.name]), [[p.sheet, ['E1'], 'present', 'Datenblatt Backofen.pdf']])
  assert.deepEqual(packed.report.unnamed.map((f) => f.name), [p.photo])
  assert.deepEqual(packed.leftOut, ['attachments/Datenblatt alt.pdf'], 'a file in attachments/ that is not named as one is left where it is, and said')
  // never in a bundle, wherever it lies: the settings with a key, a claim, a note — no member holds them
  const all = Buffer.concat(Object.values(members).map((b) => Buffer.from(b))).toString('latin1')
  assert.equal(all.includes('sk-nicht-echt'), false)
  // the documents only when asked for, and then the folder's as it is
  const withDocs = unzipSync((await packProjectFolder(p.file, 'folder')).bytes)
  assert.deepEqual(Object.keys(withDocs).filter((n) => n.startsWith('documents/')).sort(), ['documents/Musterregal_cut_list.csv', 'documents/plan/Blatt 1.html'])
  // or the ones handed in (the window generates them), never both
  const given = unzipSync((await packProjectFolder(p.file, [{ name: 'Musterregal_binder.html', bytes: Buffer.from('<p>B</p>') }])).bytes)
  assert.deepEqual(Object.keys(given).filter((n) => n.startsWith('documents/')), ['documents/Musterregal_binder.html'])
})

test('a bundle unpacked gives the folder back: every file byte for byte, and over nothing that is there', async (t) => {
  const p = await filled(t)
  const packed = await packProjectFolder(p.file, 'folder')
  const zip = join(p.root, 'Musterregal.abrichten.zip')
  await writeFile(zip, packed.bytes)
  const reading = await readBundleFile(zip)
  assert.equal(await readBundleFile(p.file), null, 'a project file is no bundle: opened as it is')
  // into the chosen folder when it is empty or not there yet
  const empty = join(p.root, 'neu')
  assert.equal(await unpackFolderFor(empty, reading.project.name), empty)
  await mkdir(empty)
  await writeFile(join(empty, '.DS_Store'), 'x')
  assert.equal(await unpackFolderFor(empty, reading.project.name), empty, 'what the system leaves in a folder does not fill it')
  const out = await unpackInto(reading, empty)
  assert.equal(out.projectPath, join(empty, 'Musterregal.abrichten.json'))
  assert.deepEqual(out.written.sort(), ['Musterregal.abrichten.entwurf.json', 'Musterregal.abrichten.json', `attachments/${p.sheet}`, `attachments/${p.photo}`, 'documents/Musterregal_cut_list.csv', 'documents/plan/Blatt 1.html'].sort())
  for (const rel of out.written) assert.deepEqual(await readFile(join(empty, ...rel.split('/'))), await readFile(join(p.dir, ...rel.split('/'))), rel)
  // what was unpacked is the project again: the same parts, the same report
  const again = await readProjectFolder(out.projectPath, 'folder')
  assert.equal(sha((await packProjectFolder(out.projectPath, 'folder')).bytes), sha(packed.bytes), 'packed again: the same bundle, byte for byte')
  assert.deepEqual(again.report.unnamed.map((f) => f.name), [p.photo])
  // a second time into the same folder: it holds something now, so a folder of the project's name inside it …
  const inside = join(empty, 'Musterregal')
  assert.equal(await unpackFolderFor(empty, reading.project.name), inside)
  await unpackInto(reading, inside)
  // … and once that is there too, nothing is written at all
  await assert.rejects(unpackFolderFor(empty, reading.project.name), (err) => err instanceof BundleRefusal && err.code === 'folderNotEmpty')
  const before = await readFile(join(inside, 'Musterregal.abrichten.json'))
  await writeFile(join(inside, 'Musterregal.abrichten.json'), 'meins')
  await assert.rejects(unpackInto(reading, inside), (err) => err instanceof BundleRefusal && err.code === 'folderNotEmpty')
  assert.equal(await readFile(join(inside, 'Musterregal.abrichten.json'), 'utf8'), 'meins', 'a file that is there is never written over')
  assert.ok(before.length > 5)
  // a file is no folder
  await assert.rejects(unpackFolderFor(zip, reading.project.name), (err) => err instanceof BundleRefusal && err.code === 'noFolder')
})

test('a missing attachment is reported, and an entry can name only a file that is there', async (t) => {
  const p = await filled(t)
  await rm(join(p.dir, 'attachments', p.sheet))
  const reading = await readProjectFolder(p.file)
  assert.deepEqual(reading.report.named.map((a) => [a.file, a.state]), [[p.sheet, 'missing']])
  assert.deepEqual(reading.parts.attachments.map((a) => a.name), [p.photo], 'what is there is still packed')
  // through the script: an entry is not written to rest on a file that is not there
  const entriesHash = sha(await readFile(p.entries))
  const refused = await editDesign(p.file, { expectedSha256: entriesHash, agent: 'person', at: '2026-03-03', actions: [{ action: 'attach', args: ['E1', { hash: 'a'.repeat(64), type: 'application/pdf' }] }] })
  assert.equal(refused.ok, false)
  assert.equal(refused.error.code, 'rule')
  assert.match(refused.error.message, /aaaaaaaa[\s\S]*\.pdf/)
  assert.equal(sha(await readFile(p.entries)), entriesHash, 'nothing written')
  // the entry lets go of the missing file on purpose
  const done = await editDesign(p.file, { expectedSha256: entriesHash, agent: 'person', at: '2026-03-03', actions: [{ action: 'detach', args: ['E1', sha(SHEET)] }] })
  assert.equal(done.ok, true, JSON.stringify(done.error))
  assert.deepEqual((await readProjectFolder(p.file)).report.named, [])
})

// ── The desktop app's channels, with what Electron brings stood in ────────────

/** The main process as far as the bundle goes: the channels, the held file, the dialogs answered in turn */
function mainProcess({ held = null, save = [], open = [] } = {}) {
  const channels = new Map()
  const asked = { save: [], open: [], opened: [], trashed: [] }
  const state = { held }
  const bundles = registerBundleIpc({
    handle: (channel, listener) => channels.set(channel, listener),
    held: (event) => { if (event !== 'window') throw new Error('Invalid project file IPC sender'); return state.held },
    saveDialog: async (options) => { asked.save.push(options); const filePath = save.shift(); return { canceled: !filePath, filePath } },
    openDialog: async (options) => { asked.open.push(options); const path = open.shift(); return { canceled: !path, filePaths: path ? [path] : [] } },
    openPath: async (path) => { asked.opened.push(path); return '' },
    trash: async (path) => { asked.trashed.push(path); await rm(path) },
    german: () => false
  })
  return { bundles, asked, state, call: (channel, ...args) => channels.get(channel)('window', ...args), channels }
}

test('the channels answer for the project file the window holds, and for no other', async (t) => {
  const p = await filled(t)
  const main = mainProcess({ held: { path: p.file, target: p.file } })
  assert.deepEqual([...main.channels.keys()].sort(), ['attachment:add', 'attachment:list', 'attachment:open', 'attachment:read', 'attachment:remove', 'bundle:save', 'document:save'])
  assert.deepEqual((await main.call('attachment:list', p.file)).map((f) => f.name).sort(), ['Datenblatt alt.pdf', p.sheet, p.photo].sort())
  // another file than the held one: nothing to list, and nothing is read, written, opened or removed
  const other = join(p.root, 'Anderes.abrichten.json')
  assert.deepEqual(await main.call('attachment:list', other), [])
  for (const [channel, ...args] of [['attachment:add', other, 'x.pdf', SHEET], ['attachment:read', other, p.sheet], ['attachment:open', other, p.sheet], ['attachment:remove', other, p.sheet], ['bundle:save', other, null], ['document:save', other, 'assistant-conversation-2026-01-01-120000.txt', 'x']]) {
    await assert.rejects(async () => main.call(channel, ...args), /abrichten:design-no-project/, channel)
  }
  // a sender that is not the project window's page is refused by the main process's own rule
  await assert.rejects(async () => main.channels.get('attachment:list')('frame', p.file), /Invalid project file IPC sender/)
  // add, read, open, remove
  const added = await main.call('attachment:add', p.file, 'Skizze.png', Uint8Array.from([1, 2, 3]))
  assert.equal(added.type, 'image/png')
  assert.deepEqual(Buffer.from(await main.call('attachment:read', p.file, added.file)), Buffer.from([1, 2, 3]))
  await main.call('attachment:open', p.file, p.sheet)
  assert.deepEqual(main.asked.opened, [join(p.dir, 'attachments', p.sheet)])
  // only what is named as an attachment is ever handed to the system to open
  await assert.rejects(async () => main.call('attachment:open', p.file, 'Datenblatt alt.pdf'), (err) => bundleRefusalOf(err)?.code === 'unsafeName')
  await assert.rejects(async () => main.call('attachment:open', p.file, '../Musterregal.abrichten.json'), (err) => bundleRefusalOf(err)?.code === 'unsafeName')
  assert.equal(main.asked.opened.length, 1)
  // removed: into the system's bin, not deleted by the app
  await main.call('attachment:remove', p.file, added.file)
  assert.deepEqual(main.asked.trashed, [join(p.dir, 'attachments', added.file)])
  await assert.rejects(async () => main.call('attachment:remove', p.file, '..\\..\\x'), (err) => bundleRefusalOf(err)?.code === 'unsafeName')
})

test('"Save as bundle" packs the folder as it is on disk through a save dialog, with the documents handed in, never over the project', async (t) => {
  const p = await filled(t)
  const out = join(p.root, 'Abgabe.abrichten.zip')
  const main = mainProcess({ held: { path: p.file, target: p.file }, save: [out, null, p.file, p.entries] })
  const saved = await main.call('bundle:save', p.file, [{ name: 'Musterregal_binder.html', content: '<p>Mappe</p>' }])
  assert.deepEqual({ ...saved, bytes: 0 }, { path: out, bytes: 0, entries: true, attachments: 2, documents: 1, missing: [], leftOut: ['attachments/Datenblatt alt.pdf'] })
  // the dialog suggests the bundle's name beside the project file
  assert.equal(main.asked.save[0].defaultPath, join(p.dir, 'Musterregal.abrichten.zip'))
  assert.deepEqual(main.asked.save[0].filters, [{ name: 'Abrichten bundle', extensions: ['abrichten.zip', 'zip'] }])
  const members = unzipSync(await readFile(out))
  assert.equal(saved.bytes, (await readFile(out)).length)
  assert.equal(sha(members['Musterregal.abrichten.json']), sha(await readFile(p.file)), 'the project file as it is on disk, byte for byte')
  assert.equal(Buffer.from(members['documents/Musterregal_binder.html']).toString('utf8'), '<p>Mappe</p>')
  assert.equal(Object.keys(members).some((n) => /settings|lock|decisions-log|cut_list/.test(n)), false, 'nothing else of the folder, and not the folder\'s own documents')
  // cancelled: nothing
  assert.equal(await main.call('bundle:save', p.file, null), null)
  // never over the project file or its entries
  const before = [await readFile(p.file), await readFile(p.entries)]
  for (let i = 0; i < 2; i++) await assert.rejects(async () => main.call('bundle:save', p.file, null), (err) => bundleRefusalOf(err)?.code === 'overProject')
  assert.deepEqual([await readFile(p.file), await readFile(p.entries)], before)
})

test('a bundle chosen in the open dialog is unpacked into a folder the person chooses, and its project file is the one opened', async (t) => {
  const p = await filled(t)
  const zip = join(p.root, 'Musterregal.abrichten.zip')
  await writeFile(zip, (await packProjectFolder(p.file)).bytes)
  const files = new LastFile(join(p.root, 'profil'))
  const observe = (path) => files.observe(path)
  const target = join(p.root, 'Werkstatt')
  const main = mainProcess({ open: [target, null, p.dir] })
  // a project file goes through as it is: no dialog
  const plain = await main.bundles.open(p.file, observe)
  assert.equal(plain.kind, 'file')
  assert.equal(plain.bundle, undefined)
  assert.equal(main.asked.open.length, 0)
  // the bundle: a folder is asked for, the bundle is unpacked into it, and the project file in it is observed
  const seen = await main.bundles.open(zip, observe)
  assert.equal(main.asked.open[0].properties.includes('openDirectory'), true)
  assert.equal(seen.kind, 'file')
  assert.equal(seen.revision.path, join(target, 'Musterregal.abrichten.json'))
  assert.equal(seen.revision.hash, sha(await readFile(p.file)), 'the same project file, byte for byte')
  assert.deepEqual(seen.bundle, { folder: target, leftOut: [] })
  assert.deepEqual((await readdir(join(target, 'attachments'))).sort(), [p.sheet, p.photo].sort())
  assert.equal(sha(await readFile(join(target, 'Musterregal.abrichten.entwurf.json'))), sha(await readFile(p.entries)))
  // the window then holds that file, and works on the folder as on any project: the attachments beside it
  files.accept && await files.accept(seen.token)
  assert.equal(files.binding.path, seen.revision.path)
  // no folder chosen: nothing is opened and nothing unpacked
  assert.equal(await main.bundles.open(zip, observe), null)
  // into the project's own folder, where its files are: a folder of its name inside, and that once only
  const second = await main.bundles.open(zip, observe)
  assert.equal(second.revision.path, join(p.dir, 'Musterregal', 'Musterregal.abrichten.json'))
  const again = mainProcess({ open: [p.dir] })
  const refused = await again.bundles.open(zip, observe)
  assert.equal(refused.kind, 'unavailable')
  assert.equal(bundleRefusalOf(refused.reason)?.code, 'folderNotEmpty')
  // a zip that is no bundle is said as such, before any folder is asked for
  const other = join(p.root, 'anderes.zip')
  const { zipSync } = await import('fflate')
  await writeFile(other, zipSync({ 'notiz.txt': Buffer.from('x') }))
  const none = mainProcess()
  const no = await none.bundles.open(other, observe)
  assert.deepEqual([no.kind, bundleRefusalOf(no.reason)?.code, none.asked.open.length], ['unavailable', 'noProject', 0])
  files.stop?.()
})

// ── The command ───────────────────────────────────────────────────────────────

test('the command packs a folder, lists what a bundle holds, and unpacks it, with the same rules', async (t) => {
  const p = await filled(t)
  const packed = await packProject(p.file)
  assert.equal(packed.ok, true, JSON.stringify(packed.error))
  assert.equal(packed.bundle, join(p.dir, 'Musterregal.abrichten.zip'), 'beside the project file, named after it')
  assert.equal(packed.project.sha256, sha(await readFile(p.file)))
  assert.equal(packed.entries.sha256, sha(await readFile(p.entries)))
  assert.deepEqual(packed.attachments, [{ file: p.sheet, name: 'Datenblatt Backofen.pdf', type: 'application/pdf', entries: ['E1'], state: 'present', bytes: SHEET.length }])
  assert.deepEqual(packed.unnamed, [{ file: p.photo, bytes: PHOTO.length }])
  assert.deepEqual(packed.leftOut, ['attachments/Datenblatt alt.pdf'])
  assert.equal(packed.documents, 0)
  assert.equal(packed.bundleSha256, sha(await readFile(packed.bundle)))
  // a dry run writes nothing; a second run replaces the bundle it wrote, and gives the same bytes
  const elsewhere = join(p.root, 'aus', 'x.abrichten.zip')
  assert.deepEqual([(await packProject(p.file, elsewhere, { dryRun: true })).written, await stat(elsewhere).catch(() => null)], [false, null])
  assert.equal((await packProject(p.file)).bundleSha256, packed.bundleSha256)
  // never over a file that is no bundle, never over the project
  for (const [target, code] of [[join(p.dir, 'decisions-log.md'), 'not-a-bundle'], [p.file, 'overProject'], [p.entries, 'overProject']]) {
    const before = await readFile(target)
    const r = await packProject(p.file, target)
    assert.deepEqual([r.ok, r.error.code], [false, code])
    assert.deepEqual(await readFile(target), before)
  }
  // list: a bundle and a folder say the same of the project
  const listed = await listBundle(packed.bundle)
  const folder = await listBundle(p.file)
  assert.equal(listed.ok && folder.ok, true)
  assert.deepEqual([listed.project, listed.entries, listed.attachments, listed.unnamed], [folder.project, folder.entries, folder.attachments, folder.unnamed])
  assert.equal(folder.documents, 2, 'the folder\'s documents are listed; in the bundle only when asked for')
  assert.equal((await packProject(p.file, join(p.root, 'mit.abrichten.zip'), { documents: true })).documents, 2)
  // unpack: into an empty folder, every attachment with its hash
  const into = join(p.root, 'entpackt')
  const unpacked = await unpackBundleFile(packed.bundle, into)
  assert.equal(unpacked.ok, true, JSON.stringify(unpacked.error))
  assert.equal(unpacked.file, join(into, 'Musterregal.abrichten.json'))
  assert.deepEqual(await readFile(unpacked.file), await readFile(p.file))
  assert.deepEqual(unpacked.attachments.map((a) => a.state), ['present'])
  for (const name of await readdir(join(into, 'attachments'))) assert.equal(`${sha(await readFile(join(into, 'attachments', name)))}.${name.split('.')[1]}`, name)
  // refused in words: not a bundle, a file that is not there
  const no = await unpackBundleFile(p.file, join(p.root, 'x'))
  assert.deepEqual([no.ok, no.error.code], [false, 'notZip'])
  assert.match(no.error.message, /no zip file/)
  assert.equal((await listBundle(join(p.root, 'fehlt.zip'))).error.code, 'not-found')
})

test('the published example carries no attachments: the script writes the files it writes without them', async (t) => {
  const p = await filled(t)
  // the private project has an entry that rests on a maker's data sheet, which is not the project's to publish
  assert.match(await readFile(p.entries, 'utf8'), /"attachments"/)
  const projects = join(p.root, 'projects')
  const r = await publishExample(p.file, { projectsDir: projects })
  assert.equal(r.ok, true, JSON.stringify(r.error))
  const target = join(projects, 'example-kitchen')
  // the decisions log in both languages, as every example is published (decision 0426), and no attachments/
  assert.deepEqual((await readdir(target)).sort(), ['README.md', 'decisions-log.en.md', 'decisions-log.md', 'example-kitchen.abrichten.entwurf.json', 'example-kitchen.abrichten.json'])
  const published = await readFile(join(target, 'example-kitchen.abrichten.entwurf.json'), 'utf8')
  assert.doesNotMatch(published, /attachments|Datenblatt Backofen\.pdf|"hash"/)
  assert.equal(JSON.parse(published).entries.length, 1, 'the source entry itself stays: it says what the piece rests on')
  for (const log of ['decisions-log.md', 'decisions-log.en.md']) assert.doesNotMatch(await readFile(join(target, log), 'utf8'), /attachments\/|Datenblatt Backofen\.pdf/, log)
  // read as a project folder, what is published names no file, so none is missing there
  const listed = await listBundle(join(target, 'example-kitchen.abrichten.json'))
  assert.deepEqual([listed.attachments, listed.unnamed, listed.leftOut], [[], [], []])
  // the source is only read
  assert.match(await readFile(p.entries, 'utf8'), /"attachments"/)
})

test('the command line: one JSON object, exit code 0 done, 1 refused, 2 wrong use', async (t) => {
  const p = await filled(t)
  const cli = (...args) => run(process.execPath, ['scripts/bundle.mjs', ...args], { windowsHide: true }).then((r) => ({ code: 0, ...r }), (err) => ({ code: err.code, stdout: err.stdout, stderr: err.stderr }))
  const packed = await cli('pack', p.file)
  assert.equal(packed.code, 0, packed.stderr)
  assert.equal(JSON.parse(packed.stdout).written, true)
  const listed = await cli('list', join(p.dir, 'Musterregal.abrichten.zip'))
  assert.deepEqual(JSON.parse(listed.stdout).attachments.map((a) => a.state), ['present'])
  const refused = await cli('unpack', p.file, join(p.root, 'x'))
  assert.equal(refused.code, 1)
  assert.equal(JSON.parse(refused.stdout).error.code, 'notZip')
  // an attachment by the command: stored, and what an entry then names
  const note = join(p.root, 'Notiz.txt')
  await writeFile(note, 'Rückwand 8 mm')
  const attached = JSON.parse((await cli('attach', p.file, note)).stdout)
  assert.deepEqual(attached.names, { hash: sha(Buffer.from('Rückwand 8 mm')), type: 'text/plain', name: 'Notiz.txt' })
  const exe = join(p.root, 'setup.exe')
  await writeFile(exe, 'x')
  const type = await cli('attach', p.file, exe)
  assert.deepEqual([type.code, JSON.parse(type.stdout).error.code], [1, 'type'])
  for (const args of [[], ['pack'], ['unpack', p.file], ['list'], ['pack', p.file, '--nein'], ['zip', p.file]]) assert.equal((await cli(...args)).code, 2, args.join(' '))
})
