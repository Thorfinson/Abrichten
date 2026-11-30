// The bundle on the web page (spec 11 part 9, criteria 12, 13 and 15; decisions 0354, 0355, 0356): the page's files
// (services/webFiles.ts) with a file dialog, a hash and words stood in, in Node. Known answers, on an invented
// "Musterregal":
//  - "Open" takes a project file, as before, or a bundle: its project file is observed as any file is, and its entries
//    and attachments come with it into the tab; what a zip holds besides a project is named; a zip that is no bundle
//    is said as such and nothing is held;
//  - a project file without entries or attachments is saved as the project file it is, byte for byte the text given:
//    nothing of this changes what an old file does (criterion 15);
//  - with entries or attachments in the tab, "Save" is the bundle; opened again it gives the same project file byte
//    for byte, the same entries and every attachment with its hash (criterion 12); an attachment no entry names is in
//    it too;
//  - files are attached in the tab, listed with their hashes, read back and removed; the published example takes none;
//  - what the tab holds is said: whether "Save" is the file or the bundle, whether something is unsaved, and from
//    100 MB on that it is large;
//  - a saved project is held: a new project gets its entries after its first save.
// The page in a browser: tests/e2e/293-web-bundle.spec.ts. The rule for the entries: web-page-entries.test.mjs.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { zipSync, unzipSync } from 'fflate'
import { srcPath } from './src-paths.mjs'
// the app's sources in Node, with the import forms they use (scripts/lib/app.mjs registers the loader)
import '../../scripts/lib/app.mjs'

const { createWebFiles, examplePath } = await import('../../src/renderer/src/services/webFiles.ts')
const { BUNDLE_WARN_BYTES, attachmentFileName, attachmentReport, bundleRefusalOf, namedAttachments, packBundle, unpackBundle } = await import('../../src/shared/bundle.ts')

const sha = (b) => createHash('sha256').update(b).digest('hex')
const utf8 = (text) => new TextEncoder().encode(text)
const text = (bytes) => new TextDecoder().decode(bytes)
const PROJECT = '{\n  "formatVersion": 2,\n  "id": "musterregal",\n  "name": "Musterregal",\n  "assemblies": []\n}'
const SHEET = Uint8Array.from([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37, 0, 1, 2, 3, 255, 254])
const PHOTO = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 9, 8, 7, 6, 5])
const sheetFile = attachmentFileName(sha(SHEET), 'application/pdf')
const photoFile = attachmentFileName(sha(PHOTO), 'image/jpeg')
const ENTRIES = JSON.stringify({ format: 'abrichten-entwurf', version: 1, lastEntryNo: 1, entries: [
  { id: 'E1', kind: 'source', statement: 'Datenblatt des Backofens', status: 'proposed', attachments: [{ hash: sha(SHEET), type: 'application/pdf', name: 'Datenblatt Backofen.pdf' }] }
] }, null, 2)
const words = (key, values = {}) => `${key}${Object.keys(values).length ? ` ${JSON.stringify(values)}` : ''}`

/** A page; `picks`: what the file dialog gives, in turn */
function page({ picks = [], files = {}, warnBytes } = {}) {
  const api = createWebFiles({
    examples: ['example-kitchen'], startExample: null, t: words, warnBytes,
    hash: async (t) => sha(t), hashBytes: async (b) => sha(b),
    pick: async () => picks.shift() ?? null,
    read: async (path) => files[path] ?? null
  })
  const told = []
  api.subscribe(() => told.push(api.state()))
  return { api, told }
}
const bundleOf = (over = {}) => packBundle({
  project: { name: 'Musterregal.abrichten.json', bytes: utf8(PROJECT) },
  entries: { name: 'Musterregal.abrichten.entwurf.json', bytes: utf8(ENTRIES) },
  attachments: [{ name: sheetFile, bytes: SHEET }, { name: photoFile, bytes: PHOTO }],
  documents: [], ...over
})
/** Open what the dialog gives and take it, as the window does */
async function open(api) {
  const seen = await api.fileOpen()
  assert.equal(seen.kind, 'file', JSON.stringify(seen))
  await api.acceptFile(seen.token)
  return seen
}

test('"Open" takes a bundle: its project file is observed as a file is, its entries and attachments come into the tab', async () => {
  const zip = await bundleOf()
  const { api } = page({ picks: [{ name: 'Musterregal.abrichten (2).zip', bytes: zip, modifiedAt: 7 }] })
  const seen = await api.fileOpen()
  // held under the project file's own name, whatever the download was renamed to
  assert.deepEqual(seen, {
    kind: 'file', token: seen.token, content: PROJECT, modifiedAt: 7, bundle: { leftOut: [] },
    revision: { path: 'Musterregal.abrichten.json', target: 'web:file:Musterregal.abrichten.json', hash: sha(PROJECT) }
  })
  // nothing is held until the window accepts
  assert.deepEqual(await api.attachmentList(seen.revision.target), [])
  assert.deepEqual(api.state(), { own: false, entries: false, attachments: 0, documents: 0, saves: 'file', unsaved: false, bytes: 0, large: false })
  await api.acceptFile(seen.token)
  assert.deepEqual(await api.designRead(seen.revision.target), { kind: 'file', name: 'Musterregal.abrichten.entwurf.json', hash: sha(ENTRIES), content: ENTRIES })
  // every attachment with its hash
  assert.deepEqual(await api.attachmentList(seen.revision.target), [
    { name: sheetFile, size: SHEET.length, hash: sha(SHEET) }, { name: photoFile, size: PHOTO.length, hash: sha(PHOTO) }
  ].sort((a, b) => (a.name < b.name ? -1 : 1)))
  assert.deepEqual(await api.attachmentRead(seen.revision.target, sheetFile), SHEET)
  assert.equal(await api.attachmentRead(seen.revision.target, `${'a'.repeat(64)}.pdf`), null)
  // what the entries name against what is there: one named and present, one no entry names — kept, and named
  const report = attachmentReport(namedAttachments(JSON.parse(ENTRIES)), await api.attachmentList(seen.revision.target))
  assert.deepEqual([report.named.map((a) => [a.file, a.state]), report.unnamed.map((f) => f.name)], [[[sheetFile, 'present']], [photoFile]])
  assert.deepEqual({ ...api.state(), bytes: 0 }, { own: true, entries: true, attachments: 2, documents: 0, saves: 'bundle', unsaved: false, bytes: 0, large: false })
})

test('a bundle with a missing attachment, with more than a project in it, or with documents says so on opening', async () => {
  // the entries name the data sheet, and the zip does not hold it
  const missing = await bundleOf({ attachments: [] })
  let { api } = page({ picks: [{ name: 'a.abrichten.zip', bytes: missing, modifiedAt: 0 }] })
  let seen = await open(api)
  const report = attachmentReport(namedAttachments(JSON.parse(ENTRIES)), await api.attachmentList(seen.revision.target))
  assert.deepEqual(report.named.map((a) => [a.name, a.entries, a.state]), [['Datenblatt Backofen.pdf', ['E1'], 'missing']])
  // a zip with other files in it: named, not read; generated documents: not kept by the page, and counted
  const more = zipSync({ ...unzipSync(await bundleOf({ documents: [{ name: 'Musterregal_cut_list.csv', bytes: utf8('Nr\n') }] })), 'settings.json': utf8('{"apiKey":"sk-nicht-echt"}'), 'notiz.txt': utf8('x') })
  ;({ api } = page({ picks: [{ name: 'b.zip', bytes: more, modifiedAt: 0 }] }))
  seen = await open(api)
  assert.deepEqual(seen.bundle, { leftOut: ['notiz.txt', 'settings.json'], documentsNotKept: 1 })
  // and what "Save" then hands over holds none of it: the layout's files only
  const saved = await api.save('Musterregal.abrichten.json', PROJECT)
  assert.deepEqual(Object.keys(unzipSync(saved.bytes)).sort(), ['Musterregal.abrichten.entwurf.json', 'Musterregal.abrichten.json', `attachments/${sheetFile}`, `attachments/${photoFile}`].sort())
  assert.equal(Buffer.from(saved.bytes).includes('sk-nicht-echt'), false)
})

test('a zip that is no bundle, and a bundle whose project file is no text, are said as such; nothing is held', async () => {
  const { api } = page({ picks: [
    { name: 'urlaub.zip', bytes: zipSync({ 'foto.jpg': PHOTO }), modifiedAt: 0 },
    { name: 'zwei.zip', bytes: zipSync({ 'a.abrichten.json': utf8(PROJECT), 'b.abrichten.json': utf8(PROJECT) }), modifiedAt: 0 },
    { name: 'kaputt.zip', bytes: zipSync({ 'a.abrichten.json': Uint8Array.from([0xff, 0xfe, 0x00]) }), modifiedAt: 0 }
  ] })
  const none = await api.fileOpen()
  assert.deepEqual([none.kind, none.path, bundleRefusalOf(none.reason)?.code], ['unavailable', 'urlaub.zip', 'noProject'])
  const two = await api.fileOpen()
  assert.deepEqual([two.kind, bundleRefusalOf(two.reason)], ['unavailable', { code: 'severalProjects', detail: 'a.abrichten.json, b.abrichten.json' }])
  assert.deepEqual(await api.fileOpen(), { kind: 'unavailable', path: 'a.abrichten.json', reason: 'not UTF-8' })
  assert.deepEqual(api.state(), { own: false, entries: false, attachments: 0, documents: 0, saves: 'file', unsaved: false, bytes: 0, large: false })
})

test('a project file without any of this opens and saves as before: the project file, byte for byte the text given', async () => {
  const { api, told } = page({ picks: [{ name: 'Musterregal.abrichten.json', text: PROJECT, modifiedAt: 3 }] })
  const seen = await api.fileOpen()
  assert.deepEqual(seen, { kind: 'file', token: seen.token, content: PROJECT, modifiedAt: 3, revision: { path: 'Musterregal.abrichten.json', target: 'web:file:Musterregal.abrichten.json', hash: sha(PROJECT) } })
  assert.equal('bundle' in seen, false)
  await api.acceptFile(seen.token)
  assert.deepEqual(await api.designRead(seen.revision.target), { kind: 'none', name: 'Musterregal.abrichten.entwurf.json' })
  assert.deepEqual(api.state(), { own: true, entries: false, attachments: 0, documents: 0, saves: 'file', unsaved: false, bytes: PROJECT.length, large: false })
  // "Save": no bundle. The page downloads the text it gave, under the name it gave
  const changed = PROJECT.replace('Musterregal"', 'Mein Regal"')
  const saved = await api.save('Mein Regal.abrichten.json', changed)
  assert.deepEqual(saved, { revision: { path: 'Mein Regal.abrichten.json', target: 'web:file:Mein Regal.abrichten.json', hash: sha(changed) }, name: 'Mein Regal.abrichten.json', bytes: null })
  assert.equal(api.state().saves, 'file')
  // told once per change of what it holds, never for nothing
  assert.ok(told.length >= 1 && told.every((s, i) => i === 0 || JSON.stringify(s) !== JSON.stringify(told[i - 1])))
})

test('a bundle downloaded and opened again gives the same project file byte for byte, the same entries, every attachment with its hash', async () => {
  const first = page({ picks: [{ name: 'Musterregal.abrichten.zip', bytes: await bundleOf(), modifiedAt: 0 }] })
  const seen = await open(first.api)
  // the window writes an entry and attaches a file, in the tab
  const next = ENTRIES.replace('"proposed"', '"decided"')
  await first.api.designWrite(seen.revision.target, next, sha(ENTRIES))
  const note = utf8('Rückwand 8 mm')
  const added = await first.api.attachmentAdd(seen.revision.target, 'Notiz Rückwand.txt', note)
  assert.deepEqual(added, { hash: sha(note), type: 'text/plain', file: `${sha(note)}.txt`, size: note.length })
  assert.equal(first.api.state().unsaved, true)
  // "Save": the project as the window serialises it, with what the tab holds
  const saved = await first.api.save('Musterregal.abrichten.json', PROJECT)
  assert.equal(saved.name, 'Musterregal.abrichten.zip')
  assert.equal(first.api.state().unsaved, false)
  // opened again, in another tab
  const second = page({ picks: [{ name: saved.name, bytes: saved.bytes, modifiedAt: 0 }] })
  const again = await open(second.api)
  assert.equal(again.content, PROJECT)
  assert.equal(again.revision.hash, sha(PROJECT), 'the project file, byte for byte')
  assert.deepEqual(await second.api.designRead(again.revision.target), { kind: 'file', name: 'Musterregal.abrichten.entwurf.json', hash: sha(next), content: next })
  const list = await second.api.attachmentList(again.revision.target)
  assert.deepEqual(list.map((f) => f.name).sort(), [sheetFile, photoFile, added.file].sort())
  for (const f of list) {
    assert.equal(f.hash, f.name.split('.')[0], 'the hash of the bytes is the one in the name')
    assert.equal(sha(await second.api.attachmentRead(again.revision.target, f.name)), f.hash)
  }
  // saved once more without a change: the same bundle, byte for byte
  const twice = await second.api.save('Musterregal.abrichten.json', PROJECT)
  assert.equal(sha(twice.bytes), sha(saved.bytes))
  const read = await unpackBundle(twice.bytes)
  assert.deepEqual([text(read.project.bytes), text(read.entries.bytes), read.leftOut], [PROJECT, next, []])
})

test('files are attached in the tab: stored once, removed on purpose, and never for the published example', async () => {
  const { api } = page({ picks: [{ name: 'Musterregal.abrichten.json', text: PROJECT, modifiedAt: 0 }], files: { [examplePath('example-kitchen')]: PROJECT } })
  const seen = await open(api)
  const target = seen.revision.target
  const added = await api.attachmentAdd(target, 'Datenblatt Backofen.pdf', SHEET)
  assert.deepEqual(added, { hash: sha(SHEET), type: 'application/pdf', file: sheetFile, size: SHEET.length })
  // the same bytes under another name: the same file
  assert.deepEqual(await api.attachmentAdd(target, 'Kopie.PDF', SHEET), added)
  assert.deepEqual(await api.attachmentList(target), [{ name: sheetFile, size: SHEET.length, hash: sha(SHEET) }])
  // attachments alone make "Save" the bundle, with no entries file in it
  assert.deepEqual({ ...api.state(), bytes: 0 }, { own: true, entries: false, attachments: 1, documents: 0, saves: 'bundle', unsaved: true, bytes: 0, large: false })
  const saved = await api.save('Musterregal.abrichten.json', PROJECT)
  assert.deepEqual(Object.keys(unzipSync(saved.bytes)).sort(), ['Musterregal.abrichten.json', `attachments/${sheetFile}`])
  // a kind of file an entry does not take
  await assert.rejects(api.attachmentAdd(target, 'setup.exe', SHEET), /abrichten:attachment-type setup\.exe/)
  // removed: out of the tab
  await api.attachmentRemove(target, sheetFile)
  assert.deepEqual(await api.attachmentList(target), [])
  assert.deepEqual([api.state().saves, api.state().unsaved], ['file', true], 'gone since the save: unsaved, and "Save" is the file again')
  // another file than the held one
  await assert.rejects(api.attachmentAdd('web:file:Anderes.abrichten.json', 'a.pdf', SHEET), /abrichten:design-no-project/)
  assert.deepEqual(await api.attachmentList('web:file:Anderes.abrichten.json'), [])
  // the published example: shown, never changed
  const example = await api.exampleFile('example-kitchen')
  await api.acceptFile(example.token)
  await assert.rejects(api.attachmentAdd(example.revision.target, 'a.pdf', SHEET), /^Error: webPage\.entriesNotWritten$/)
  await assert.rejects(api.attachmentRemove(example.revision.target, sheetFile), /^Error: webPage\.entriesNotWritten$/)
  await assert.rejects(api.designWrite(example.revision.target, ENTRIES, null), /^Error: webPage\.entriesNotWritten$/)
  assert.deepEqual({ ...api.state(), bytes: 0 }, { own: false, entries: false, attachments: 0, documents: 0, saves: 'file', unsaved: false, bytes: 0, large: false })
})

test('a saved project is held: a new project gets its entries after its first save, and they go with it under its name', async () => {
  const { api } = page()
  // nothing held (a new project, the sample): saved as its project file, and held from then on
  const saved = await api.save('Neues Regal.abrichten.json', PROJECT)
  assert.deepEqual([saved.name, saved.bytes, saved.revision.target], ['Neues Regal.abrichten.json', null, 'web:file:Neues Regal.abrichten.json'])
  assert.deepEqual(await api.designRead(saved.revision.target), { kind: 'none', name: 'Neues Regal.abrichten.entwurf.json' })
  assert.equal(api.state().own, true)
  // the first entry makes the entries, none expected
  await assert.rejects(api.designWrite(saved.revision.target, ENTRIES, 'x'), /abrichten:project-file-changed/)
  assert.deepEqual(await api.designWrite(saved.revision.target, ENTRIES, null), { name: 'Neues Regal.abrichten.entwurf.json', hash: sha(ENTRIES) })
  // saved under another name (the project was renamed): the entries go with it, named after it
  const renamed = await api.save('Küchenregal.abrichten.json', PROJECT)
  assert.equal(renamed.name, 'Küchenregal.abrichten.zip')
  assert.deepEqual(Object.keys(unzipSync(renamed.bytes)).sort(), ['Küchenregal.abrichten.entwurf.json', 'Küchenregal.abrichten.json'])
  assert.deepEqual(await api.designRead(renamed.revision.target), { kind: 'file', name: 'Küchenregal.abrichten.entwurf.json', hash: sha(ENTRIES), content: ENTRIES })
  assert.deepEqual(await api.designRead(saved.revision.target), { kind: 'noProject' }, 'the name before is no longer held')
  // the project let go (New, the sample): nothing is held, and nothing is unsaved in the tab
  await api.detachFile()
  assert.deepEqual(api.state(), { own: false, entries: false, attachments: 0, documents: 0, saves: 'file', unsaved: false, bytes: 0, large: false })
  // a name that is no file name is refused before anything is packed or held
  await assert.rejects(api.save('a/b.abrichten.json', PROJECT), (err) => bundleRefusalOf(err)?.code === 'unsafeName')
})

test('the page warns when what the tab holds passes 100 MB', async () => {
  assert.equal(BUNDLE_WARN_BYTES, 100_000_000)
  // with the real limit: a photo of 100 MB and one byte more (zero bytes: quick to hash)
  const real = page({ picks: [{ name: 'Musterregal.abrichten.json', text: PROJECT, modifiedAt: 0 }] })
  const seen = await open(real.api)
  assert.equal(real.api.state().large, false)
  await real.api.attachmentAdd(seen.revision.target, 'Foto.png', new Uint8Array(BUNDLE_WARN_BYTES - PROJECT.length))
  assert.equal(real.api.state().large, false, 'exactly 100 MB: not yet')
  await real.api.attachmentAdd(seen.revision.target, 'Notiz.txt', utf8('x'))
  assert.deepEqual([real.api.state().large, real.api.state().bytes], [true, BUNDLE_WARN_BYTES + 1])
  // and with a small limit, on opening a bundle: said by the state, which the band and the status line read
  const small = page({ warnBytes: 20, picks: [{ name: 'a.zip', bytes: await bundleOf(), modifiedAt: 0 }] })
  await open(small.api)
  assert.equal(small.api.state().large, true)
  assert.equal(small.told.at(-1).large, true)
})

test('guard: the page\'s files download nothing themselves, and the bundle\'s library is loaded only when a bundle is packed or read', async () => {
  const root = srcPath('../../src/', import.meta.url)
  const read = (file) => readFile(new URL(file, `file:///${root.replaceAll('\\', '/')}/`), 'utf8')
  // the zip library: one place imports it, and only when it is needed
  const shared = await read('shared/bundle.ts')
  assert.equal(shared.split("await import('fflate')").length, 3, 'loaded where a bundle is packed and where one is read')
  assert.doesNotMatch(shared, /^import [^\n]*'fflate'/m, 'never with the page')
  for (const file of ['renderer/src/services/webFiles.ts', 'renderer/src/services/projectFile.ts', 'main/bundleFolder.ts', 'main/bundleIpc.ts', 'preload/bundle.ts']) {
    assert.doesNotMatch(await read(file), /fflate/, `${file} reaches the library through src/shared/bundle.ts only`)
  }
  // the bridge hands the bytes to the page that asked; it starts no download (tests/unit/save-file.test.mjs holds who may)
  assert.doesNotMatch(await read('renderer/src/services/webFiles.ts'), /createObjectURL|\.download\s*=|localStorage|sessionStorage|indexedDB/)
  // "Save" on the page: the bundle when the tab holds more than the project, by the bridge's own answer
  const project = await read('renderer/src/services/projectFile.ts')
  assert.match(project, /const saved = await files\.save\(fileName, data\)\s*downloadFile\(saved\.bytes \?\? data, saved\.name\)/)
})
