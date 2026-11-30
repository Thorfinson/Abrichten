// The project as one bundle (spec 11 part 9; decisions 0354, 0355): one layout, two carriers. A project is a folder
// with the project file, its entries file, attachments/ and documents/; the same folder as one zip file is the bundle.
// Known answers, on an invented shelf unit "Musterregal":
//  - a bundle's name follows from the project file's, and a zip is told by its bytes, not its name;
//  - an attachment's file is named by the hash of its bytes and its type, of a fixed list of documents and pictures;
//  - packed and read again, a bundle gives every file back byte for byte, and the same parts give the same bytes;
//  - a bundle holds the layout's files and nothing else: what a zip holds besides them is named and not taken, and a
//    name that would lead out of a folder is never one of them;
//  - a zip without a project file, with several, or that is none is refused in words;
//  - the entries' attachments are held against the folder's: present, missing, damaged, and a file no entry names is
//    kept and named.
// The folder on a disk, the desktop app's channels and the command: bundle-folder.test.mjs. The web page: web-bundle.test.mjs.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { zipSync, unzipSync } from 'fflate'
// the app's sources in Node, with the import forms they use (scripts/lib/app.mjs registers the loader)
import '../../scripts/lib/app.mjs'

const {
  ATTACHMENT_ENDINGS, ATTACHMENT_TYPES, BUNDLE_EXT, BUNDLE_MAX_BYTES, BUNDLE_WARN_BYTES, BundleRefusal, attachmentFileName, attachmentOfFileName,
  attachmentReport, attachmentTypeOf, bundleBytes, bundleFileName, bundleRefusalOf, isSafeName, isZip, namedAttachments, packBundle, reportSaysSomething,
  soundAttachmentNames, unpackBundle
} = await import('../../src/shared/bundle.ts')
const { designFileName } = await import('../../src/shared/designFile.ts')

const sha = (b) => createHash('sha256').update(b).digest('hex')
const utf8 = (text) => new TextEncoder().encode(text)
// a project file as a person has it on disk: its bytes are kept as they are, whatever they are (a blank line at its
// end, an umlaut), never serialised again
const PROJECT = utf8('{\n  "formatVersion": 2,\n  "id": "musterregal",\n  "name": "Musterküche"\n}\n\n')
const SHEET = Uint8Array.from([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37, 0, 1, 2, 3, 255, 254])   // "%PDF-1.7" and some bytes
const PHOTO = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 9, 8, 7, 6, 5])
const sheet = { name: attachmentFileName(sha(SHEET), 'application/pdf'), bytes: SHEET }
const photo = { name: attachmentFileName(sha(PHOTO), 'image/jpeg'), bytes: PHOTO }
const entriesOf = (entries) => utf8(JSON.stringify({ format: 'abrichten-entwurf', version: 1, entries }, null, 2))
const ENTRIES = entriesOf([
  { id: 'E1', kind: 'source', statement: 'Datenblatt des Backofens', status: 'proposed', attachments: [{ hash: sha(SHEET), type: 'application/pdf', name: 'Datenblatt Backofen.pdf' }] },
  { id: 'E2', kind: 'measurement', statement: 'Nische gemessen', status: 'proposed' }
])
const parts = (over = {}) => ({
  project: { name: 'Musterküche.abrichten.json', bytes: PROJECT },
  entries: { name: 'Musterküche.abrichten.entwurf.json', bytes: ENTRIES },
  attachments: [sheet, photo],
  documents: [{ name: 'Musterküche_cut_list.csv', bytes: utf8('Nr;Name\n1;Seite\n') }],
  ...over
})

test('a bundle is named after its project file, and a zip is told by its bytes', () => {
  assert.equal(BUNDLE_EXT, '.abrichten.zip')
  assert.equal(bundleFileName('Musterküche.abrichten.json'), 'Musterküche.abrichten.zip')
  assert.equal(bundleFileName('Musterregal.ABRICHTEN.JSON'), 'Musterregal.abrichten.zip')
  // a project file that is not named as the app names one still gives a bundle the app knows by its name
  assert.equal(bundleFileName('regal.json'), 'regal.abrichten.zip')
  assert.equal(isZip(zipSync({ 'a.txt': utf8('a') })), true)
  assert.equal(isZip(zipSync({})), true, 'an empty zip is one')
  assert.equal(isZip(PROJECT), false)
  assert.equal(isZip(new Uint8Array(0)), false)
  // the sizes the page warns at and refuses above, as the owner settled the first: 100 MB
  assert.equal(BUNDLE_WARN_BYTES, 100_000_000)
  assert.ok(BUNDLE_MAX_BYTES > BUNDLE_WARN_BYTES)
})

test('an attachment is a document or a picture of a fixed list, and its file is named by its hash and type', () => {
  assert.deepEqual(Object.keys(ATTACHMENT_TYPES), ['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic', 'text/plain'])
  assert.equal(attachmentTypeOf('Datenblatt Backofen.PDF'), 'application/pdf')
  assert.equal(attachmentTypeOf('IMG_0042.jpeg'), 'image/jpeg')
  assert.equal(attachmentTypeOf('IMG_0042.HEIF'), 'image/heic')
  assert.equal(attachmentTypeOf('notiz.txt'), 'text/plain')
  // nothing a system would run, and nothing that carries a script: refused by its ending
  for (const name of ['setup.exe', 'seite.html', 'bild.svg', 'makro.docm', 'skript.js', 'ohne-endung', 'archiv.zip', '.pdf.exe']) {
    assert.equal(attachmentTypeOf(name), null, name)
  }
  assert.ok(ATTACHMENT_ENDINGS.includes('pdf') && ATTACHMENT_ENDINGS.includes('jpg'))
  const hash = sha(SHEET)
  assert.equal(attachmentFileName(hash, 'application/pdf'), `${hash}.pdf`)
  assert.deepEqual(attachmentOfFileName(`${hash}.pdf`), { hash, type: 'application/pdf' })
  assert.deepEqual(attachmentOfFileName(`${hash}.jpg`), { hash, type: 'image/jpeg' })
  // not named as an attachment is: another name, another ending, a hash that is none
  for (const name of ['Datenblatt.pdf', `${hash}.exe`, `${hash.toUpperCase()}.pdf`, `${hash.slice(1)}.pdf`, `${hash}`, `${hash}.pdf.exe`]) {
    assert.equal(attachmentOfFileName(name), null, name)
  }
  assert.throws(() => attachmentFileName('abc', 'application/pdf'))
  assert.throws(() => attachmentFileName(hash, 'application/x-msdownload'))
})

test('a bundle packed and read again gives every file back byte for byte', async () => {
  const zip = await packBundle(parts())
  assert.equal(isZip(zip), true)
  const back = await unpackBundle(zip)
  assert.deepEqual(back.project, { name: 'Musterküche.abrichten.json', bytes: PROJECT })
  assert.equal(sha(back.project.bytes), sha(PROJECT), 'the project file, byte for byte')
  assert.deepEqual(back.entries, { name: designFileName('Musterküche.abrichten.json'), bytes: ENTRIES })
  // every attachment with its hash: the name says the hash, and the bytes have it
  assert.deepEqual(back.attachments.map((a) => a.name).sort(), [sheet.name, photo.name].sort())
  for (const a of back.attachments) assert.equal(`${sha(a.bytes)}.${a.name.split('.')[1]}`, a.name)
  assert.deepEqual(back.documents.map((d) => [d.name, new TextDecoder().decode(d.bytes)]), [['Musterküche_cut_list.csv', 'Nr;Name\n1;Seite\n']])
  assert.deepEqual(back.leftOut, [])
  assert.equal(bundleBytes(back), PROJECT.length + ENTRIES.length + SHEET.length + PHOTO.length + 16)
  // the layout, as any zip program shows it: the project file and the entries at the top, the two folders
  assert.deepEqual(Object.keys(unzipSync(zip)).sort(), [
    'Musterküche.abrichten.entwurf.json', 'Musterküche.abrichten.json', `attachments/${sheet.name}`, `attachments/${photo.name}`, 'documents/Musterküche_cut_list.csv'
  ].sort())
})

test('the same parts give the same bytes, whatever order they come in and whenever they are packed', async () => {
  const a = await packBundle(parts())
  const b = await packBundle(parts({ attachments: [photo, sheet] }))
  assert.equal(sha(a), sha(b))
  // no time of its own in it: a bundle says nothing about when it was made
  await new Promise((done) => setTimeout(done, 1100))
  assert.equal(sha(await packBundle(parts())), sha(a))
})

test('a project without entries, attachments or documents is a bundle of its project file alone', async () => {
  const zip = await packBundle(parts({ entries: null, attachments: [], documents: [] }))
  assert.deepEqual(Object.keys(unzipSync(zip)), ['Musterküche.abrichten.json'])
  const back = await unpackBundle(zip)
  assert.equal(back.entries, null)
  assert.deepEqual([back.attachments, back.documents, back.leftOut], [[], [], []])
})

test('what is no part of a project is never packed: a name the layout does not have is refused', async () => {
  const refusal = (over) => packBundle(parts(over)).then(() => null, (err) => (err instanceof BundleRefusal ? err.code : `? ${err}`))
  // an attachment is named by its hash; a document lies under documents/ and nowhere else
  assert.equal(await refusal({ attachments: [{ name: 'Datenblatt.pdf', bytes: SHEET }] }), 'unsafeName')
  assert.equal(await refusal({ attachments: [{ name: `../${sheet.name}`, bytes: SHEET }] }), 'unsafeName')
  assert.equal(await refusal({ documents: [{ name: '../settings.json', bytes: utf8('{}') }] }), 'unsafeName')
  assert.equal(await refusal({ documents: [{ name: 'a/../../x.csv', bytes: utf8('x') }] }), 'unsafeName')
  assert.equal(await refusal({ entries: { name: 'anderes.entwurf.json', bytes: ENTRIES } }), 'unsafeName', 'the entries file is named after the project file')
  assert.equal(await refusal({ project: { name: 'Musterküche.abrichten.entwurf.json', bytes: PROJECT } }), 'unsafeName', 'an entries file is no project file')
  assert.equal(await refusal({ project: { name: 'sub/Musterküche.abrichten.json', bytes: PROJECT } }), 'unsafeName')
  assert.equal(await refusal({ attachments: [sheet, sheet] }), 'twice')
  assert.equal(await refusal({ documents: [{ name: 'Liste.csv', bytes: utf8('a') }, { name: 'liste.csv', bytes: utf8('b') }] }), 'twice', 'two names a disk would hold as one')
  for (const name of ['', '.', '..', 'a/b', 'a\\b', 'CON', 'nul.txt', 'x:', 'ende.', 'ende ', 'a\u0000b', 'a|b']) assert.equal(isSafeName(name), false, JSON.stringify(name))
  for (const name of ['Musterküche.abrichten.json', 'Zuschnitt (2).csv', '.verborgen', 'a b']) assert.equal(isSafeName(name), true, name)
})

test('a zip that holds more than a project: the layout is taken, everything else is named and left', async () => {
  const zip = zipSync({
    'Musterküche.abrichten.json': PROJECT,
    'Musterküche.abrichten.entwurf.json': ENTRIES,
    [`attachments/${sheet.name}`]: SHEET,
    // in attachments/, and not named as an attachment is
    'attachments/Datenblatt Backofen.pdf': SHEET,
    'attachments/tief/x.pdf': SHEET,
    'documents/plan/Blatt 1.html': utf8('<p>1</p>'),
    // what is never part of a bundle, whoever put it there: the settings, a key, another project's entries, notes
    'settings.json': utf8('{"apiKey":"sk-nicht-echt"}'),
    'Anderes.abrichten.entwurf.json': ENTRIES,
    'decisions-log.md': utf8('# Log'),
    'notizen/alt.txt': utf8('alt'),
    // names that would lead out of the folder it is unpacked into
    '../draussen.abrichten.json': PROJECT,
    'attachments/../../draussen.pdf': SHEET,
    'documents/../draussen.csv': utf8('x'),
    '__MACOSX/._Musterküche.abrichten.json': utf8('x')
  })
  const back = await unpackBundle(zip)
  assert.equal(back.project.name, 'Musterküche.abrichten.json')
  assert.deepEqual(back.attachments.map((a) => a.name), [sheet.name])
  assert.deepEqual(back.documents.map((d) => d.name), ['plan/Blatt 1.html'])
  assert.deepEqual(back.leftOut, [
    '../draussen.abrichten.json', 'Anderes.abrichten.entwurf.json', '__MACOSX/._Musterküche.abrichten.json', 'attachments/../../draussen.pdf',
    'attachments/Datenblatt Backofen.pdf', 'attachments/tief/x.pdf', 'decisions-log.md', 'documents/../draussen.csv', 'notizen/alt.txt', 'settings.json'
  ])
  // packed again from what was read, none of it is in the bundle
  const again = Object.keys(unzipSync(await packBundle(back)))
  assert.deepEqual(again.sort(), ['Musterküche.abrichten.entwurf.json', 'Musterküche.abrichten.json', `attachments/${sheet.name}`, 'documents/plan/Blatt 1.html'].sort())
})

test('a zip of the project\'s folder itself reads as the bundle does', async () => {
  // as a file manager's "compress" makes it: everything under the one folder
  const zip = zipSync({ Musterküche: { 'Musterküche.abrichten.json': PROJECT, 'Musterküche.abrichten.entwurf.json': ENTRIES, attachments: { [sheet.name]: SHEET }, 'notiz.txt': utf8('x') } })
  const back = await unpackBundle(zip)
  assert.equal(back.project.name, 'Musterküche.abrichten.json')
  assert.equal(sha(back.project.bytes), sha(PROJECT))
  assert.equal(back.entries?.name, 'Musterküche.abrichten.entwurf.json')
  assert.deepEqual(back.attachments.map((a) => a.name), [sheet.name])
  assert.deepEqual(back.leftOut, ['Musterküche/notiz.txt'])
  // a zip written with back-slashes in its names (some Windows tools) reads the same
  const win = await unpackBundle(zipSync({ 'Musterküche.abrichten.json': PROJECT, [`attachments\\${sheet.name}`]: SHEET }))
  assert.deepEqual(win.attachments.map((a) => a.name), [sheet.name])
})

test('a zip that is no bundle is refused in words, and nothing of it is taken', async () => {
  const code = (bytes) => unpackBundle(bytes).then(() => null, (err) => (err instanceof BundleRefusal ? [err.code, err.detail] : `? ${err}`))
  assert.deepEqual(await code(PROJECT), ['notZip', ''])
  assert.equal((await code(Uint8Array.from([0x50, 0x4b, 3, 4, 1, 2, 3])))[0], 'notZip', 'cut off')
  assert.deepEqual(await code(zipSync({ 'notiz.txt': utf8('x') })), ['noProject', ''])
  assert.deepEqual(await code(zipSync({})), ['noProject', ''])
  assert.deepEqual(await code(zipSync({ 'a.abrichten.entwurf.json': ENTRIES })), ['noProject', ''], 'an entries file alone is no project')
  assert.deepEqual(await code(zipSync({ 'Regal.abrichten.json': PROJECT, 'Küche.abrichten.json': PROJECT })), ['severalProjects', 'Regal.abrichten.json, Küche.abrichten.json'])
  assert.deepEqual(await code(zipSync({ 'Regal.abrichten.json': PROJECT, 'documents/Liste.csv': utf8('a'), 'documents/liste.csv': utf8('b') })), ['twice', 'documents/liste.csv'])
  // a refusal comes back through the bridge as text, and reads as itself again
  const refused = new BundleRefusal('severalProjects', 'a.json, b.json')
  assert.deepEqual(bundleRefusalOf(new Error(`Error invoking remote method 'file:open': ${refused.message}`)), { code: 'severalProjects', detail: 'a.json, b.json' })
  assert.deepEqual(bundleRefusalOf(refused.message), { code: 'severalProjects', detail: 'a.json, b.json' })
  assert.equal(bundleRefusalOf(new Error('not UTF-8')), null)
})

test('the attachments the entries name are held against the folder\'s: missing, damaged, and one no entry names', () => {
  const named = namedAttachments(JSON.parse(new TextDecoder().decode(entriesOf([
    { id: 'E1', kind: 'source', statement: 'a', status: 'proposed', attachments: [{ hash: sha(SHEET), type: 'application/pdf', name: 'Datenblatt.pdf' }] },
    // the same file named by a second entry, and one that is not there
    { id: 'E2', kind: 'source', statement: 'b', status: 'proposed', attachments: [{ hash: sha(SHEET), type: 'application/pdf' }, { hash: 'a'.repeat(64), type: 'image/png', name: 'Skizze.png' }] },
    { id: 'E3', kind: 'source', statement: 'c', status: 'proposed', attachments: [{ hash: 'b'.repeat(64), type: 'image/jpeg', name: 'Foto.jpg' }] },
    // what does not read as an attachment names none: said by whoever checks the entries
    { id: 'E4', kind: 'source', statement: 'd', status: 'proposed', attachments: [{ hash: 'kurz', type: 'application/pdf' }, 7, { hash: 'c'.repeat(64), type: 'application/x-sh' }] }
  ]))))
  assert.deepEqual(named.map((a) => [a.entry, a.type, a.name ?? null]), [['E1', 'application/pdf', 'Datenblatt.pdf'], ['E2', 'application/pdf', null], ['E2', 'image/png', 'Skizze.png'], ['E3', 'image/jpeg', 'Foto.jpg']])
  const files = [
    { name: sheet.name, size: SHEET.length, hash: sha(SHEET) },
    // a file under the name the entry gives whose bytes are others
    { name: `${'b'.repeat(64)}.jpg`, size: 9, hash: sha(PHOTO) },
    // named as an attachment is, and no entry names it: kept, and named
    { name: photo.name, size: PHOTO.length, hash: sha(PHOTO) },
    { name: 'Datenblatt alt.pdf', size: 5, hash: 'x' }
  ]
  const report = attachmentReport(named, files)
  assert.deepEqual(report.named.map((a) => [a.file.slice(0, 6), a.entries, a.state, a.name ?? null, a.size ?? null]), [
    [sha(SHEET).slice(0, 6), ['E1', 'E2'], 'present', 'Datenblatt.pdf', SHEET.length],
    ['aaaaaa', ['E2'], 'missing', 'Skizze.png', null],
    ['bbbbbb', ['E3'], 'damaged', 'Foto.jpg', 9]
  ])
  assert.deepEqual(report.unnamed.map((f) => f.name), [photo.name])
  assert.deepEqual(report.foreign.map((f) => f.name), ['Datenblatt alt.pdf'])
  assert.equal(reportSaysSomething(report), true)
  // an entry can name only a file that is there and is what its name says
  assert.deepEqual([...soundAttachmentNames(files)].sort(), [sheet.name, photo.name].sort())
  // nothing named and nothing there: nothing to say; so with everything in its place
  assert.equal(reportSaysSomething(attachmentReport([], [])), false)
  assert.equal(reportSaysSomething(attachmentReport(named.slice(0, 1), files.slice(0, 1))), false)
  // a file that is no entries file names nothing
  assert.deepEqual(namedAttachments(null), [])
  assert.deepEqual(namedAttachments({ entries: 'x' }), [])
})
