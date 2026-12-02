// An entry names the files it rests on (spec 11 part 9; decision 0355): a data sheet, a photo. Known answers, on an
// invented shelf unit "Musterregal":
//  - the field: a list of { hash, type, name? } — the SHA-256 of the file's bytes, its media type of the fixed list, the
//    name it was added under; anything else is a problem of the file, said and never repaired; an unknown field is
//    kept and named;
//  - an entries file without the field reads, stands and writes exactly as before: no door mark moves (criterion 15);
//  - the actions `attach` and `detach`, for the window and the script: an entry names only a file that is in
//    attachments/ now, once; letting go of a file leaves the file where it is; a new entry may bring its files;
//    `updateEntry` does not touch them;
//  - what an entry rests on is part of how it stands: a script that attaches a file makes the entry the script's;
//  - without provenance an entry names no file: what is published carries no attachments, and reads;
//  - the decisions log names the files; the words exist in both languages.
// The files on a disk and in a bundle: bundle-folder.test.mjs, bundle.test.mjs. In the window: tests/e2e/293-web-bundle.spec.ts.
import { test } from 'node:test'
import assert from 'node:assert/strict'
// the app's sources in Node, with the import forms they use (scripts/lib/app.mjs registers the loader)
import { translator, WORDS } from '../../scripts/lib/app.mjs'

const model = await import('../../src/renderer/src/design/designModel.ts')
const { applyDesignAction, DESIGN_ACTIONS, DesignRefusal, entryDoor, entryStanding, readDesign, withoutProvenance } = model
const { refusalText, problemText } = await import('../../src/renderer/src/design/designText.ts')
const { attachmentReportLines, bytesText, fileWord } = await import('../../src/renderer/src/design/attachmentText.ts')
const { decisionsLogMarkdown } = await import('../../src/renderer/src/design/decisionsLog.ts')
const { modelIndex } = await import('../../src/renderer/src/design/designRefs.ts')
const { designFileContent } = await import('../../src/shared/designFile.ts')
const { attachmentFileName, attachmentReport, namedAttachments } = await import('../../src/shared/bundle.ts')
const { validateProject } = await import('../../src/renderer/src/utils/validateProject.ts')

const SHEET = { hash: '3f'.repeat(32), type: 'application/pdf', name: 'Datenblatt Backofen.pdf' }
const PHOTO = { hash: 'a1'.repeat(32), type: 'image/jpeg', name: 'Nische.jpg' }
const file = (a) => attachmentFileName(a.hash, a.type)
const board = (id, name, [x, y, z], [w, h, d], partNo) => ({
  id, name, width: w, height: h, depth: d, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex', color: '#d2b48c', role: 'carcass', partNo
})
const project = validateProject({
  id: 'musterregal', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  assemblies: [{ id: 'regal', name: 'Regal', visible: true, joints: [], boards: [board('sl', 'Seite links', [0, 0, 0], [18, 700, 300], 1)] }]
})
/** The context of a write: who, through which door, and the files in attachments/ now */
const ctx = (via, there = [SHEET, PHOTO], agent = 'person') => ({ project, at: '2026-03-02', agent, via, attachments: there === null ? null : new Set(there.map(file)) })
const apply = (design, action, args, c) => applyDesignAction(design, action, args, c).design
const refused = (design, action, args, c) => { try { applyDesignAction(design, action, args, c); return null } catch (err) { if (err instanceof DesignRefusal) return err; throw err } }
const start = () => apply(model.emptyDesign('musterregal'), 'addEntry', [{ kind: 'source', statement: 'Datenblatt des Backofens', links: [{ kind: 'part', id: 'sl' }] }], ctx('window'))

test('an entry with attachments reads; what is no attachment is a problem of the file, said and not repaired', async () => {
  const entry = (attachments) => ({ format: 'abrichten-entwurf', version: 1, entries: [{ id: 'E1', kind: 'source', statement: 'a', status: 'proposed', attachments }] })
  const ok = readDesign(entry([SHEET, { hash: PHOTO.hash, type: PHOTO.type }]))
  assert.deepEqual([ok.problems, ok.unknown], [[], []])
  assert.deepEqual(ok.design.entries[0].attachments, [SHEET, { hash: PHOTO.hash, type: PHOTO.type }], 'the file as it is: nothing added, nothing taken')
  const problems = (attachments) => readDesign(entry(attachments)).problems.map((p) => [p.code, p.where, p.field ?? null])
  assert.deepEqual(problems('x.pdf'), [['list', 'E1', 'attachments']])
  assert.deepEqual(problems(['x.pdf']), [['value', 'E1.attachments[0]', null]])
  assert.deepEqual(problems([{ type: 'application/pdf' }]), [['missing', 'E1.attachments[0]', 'hash']])
  assert.deepEqual(problems([{ hash: SHEET.hash }]), [['missing', 'E1.attachments[0]', 'type']])
  // a hash is 64 hex digits in lower case, as the file's name writes it; a type is one of the list
  for (const hash of ['3f', SHEET.hash.toUpperCase(), `${SHEET.hash}0`, 7]) assert.deepEqual(problems([{ ...SHEET, hash }]), [['value', 'E1.attachments[0]', 'hash']], String(hash))
  for (const type of ['application/x-msdownload', 'text/html', 'image/svg+xml', 'pdf', '']) assert.deepEqual(problems([{ ...SHEET, type }]), [['value', 'E1.attachments[0]', 'type']], type)
  assert.deepEqual(problems([{ ...SHEET, name: 7 }]), [['value', 'E1.attachments[0]', 'name']])
  assert.deepEqual(problems([SHEET, { ...SHEET, name: 'Kopie.pdf' }]), [['value', 'E1.attachments[1]', 'hash']], 'the same file twice in one entry')
  // a file with a problem is not used as it is: shown with it, never written
  assert.equal(readDesign(entry([{ hash: 'x', type: 'application/pdf' }])).design, null)
  // a field this build does not know is kept and named
  const more = readDesign(entry([{ ...SHEET, seiten: 12 }]))
  assert.deepEqual([more.problems, more.unknown, more.design.entries[0].attachments[0].seiten], [[], ['E1.attachments[0].seiten'], 12])
  // the words for a problem are the module's own
  const t = await translator('en')
  assert.equal(problemText(readDesign(entry([{ hash: 'x', type: 'application/pdf' }])).problems[0], t), 'E1.attachments[0]: "hash" has an invalid value (x)')
})

test('an entry without attachments stands as it did before the field was there: no door mark moves', () => {
  const design = start()
  const e = design.entries[0]
  assert.equal('attachments' in e, false, 'a new entry carries no empty list')
  // the same fingerprint with the field missing and with an empty list: nothing an old file's marks would notice
  assert.equal(entryStanding({ ...e, attachments: [] }), entryStanding(e))
  assert.equal(entryDoor(e), 'window')
  // written and read again: the same file
  const text = designFileContent(design)
  assert.doesNotMatch(text, /attachments/)
  assert.deepEqual(readDesign(JSON.parse(text)).design, design)
  // the actions of before are all still there, in their order, and the two new ones among them; the actions on the
  // texts in the other language came after (decision 0423)
  assert.deepEqual(Object.keys(DESIGN_ACTIONS).slice(0, 15), ['addEntry', 'updateEntry', 'setStatus', 'supersede', 'link', 'unlink', 'relate', 'unrelate', 'attach', 'detach', 'confirm', 'confirmInWindow', 'markToCheck', 'addBundle', 'releaseBundle'])
  assert.deepEqual([DESIGN_ACTIONS.attach, DESIGN_ACTIONS.detach], [['entry', 'obj'], ['entry', 'str']])
})

test('attach names a file that is in attachments/ now, once; detach lets go of it and leaves the file', async () => {
  const t = await translator('en')
  let design = start()
  design = apply(design, 'attach', ['E1', SHEET], ctx('window'))
  assert.deepEqual(design.entries[0].attachments, [SHEET])
  // a second file, without a name; a name of blanks is no name
  design = apply(design, 'attach', ['E1', { hash: PHOTO.hash, type: PHOTO.type, name: '  ' }], ctx('window'))
  assert.deepEqual(design.entries[0].attachments, [SHEET, { hash: PHOTO.hash, type: PHOTO.type }])
  assert.deepEqual(readDesign(JSON.parse(designFileContent(design))).problems, [], 'what is written reads')
  // the same file again: nothing changes
  assert.equal(refused(design, 'attach', ['E1', { ...SHEET, name: 'Kopie.pdf' }], ctx('window')).code, 'noChange')
  // a file that is not there, and a folder that was not read: not written, in words
  const gone = refused(design, 'attach', ['E1', { hash: 'b2'.repeat(32), type: 'image/png' }], ctx('window'))
  assert.deepEqual([gone.code, gone.params], ['attachmentMissing', { file: `${'b2'.repeat(32)}.png` }])
  assert.equal(refusalText(gone, t), `The file ${'b2'.repeat(32)}.png is not in the project's attachments/ folder (or its content is not what its name says); an entry names only an attachment that is there.`)
  assert.equal(refused(design, 'attach', ['E1', SHEET], ctx('window', null)).code, 'attachmentsNotRead')
  assert.equal(refused(design, 'attach', ['E1', SHEET], { project, at: '2026-03-02', agent: 'person', via: 'window' }).code, 'attachmentsNotRead')
  // not an attachment at all, a field too many, an entry that is not there
  assert.equal(refused(design, 'attach', ['E1', { hash: 'x', type: 'application/pdf' }], ctx('window')).code, 'invalid')
  assert.equal(refused(design, 'attach', ['E1', { ...PHOTO, size: 9 }], ctx('window')).code, 'unknownField')
  assert.equal(refused(design, 'attach', ['E9', SHEET], ctx('window')).code, 'noEntry')
  // detach: by the hash; also for a file that is gone meanwhile (this is how a missing one is dealt with on purpose)
  design = apply(design, 'detach', ['E1', SHEET.hash], ctx('window', []))
  assert.deepEqual(design.entries[0].attachments, [{ hash: PHOTO.hash, type: PHOTO.type }])
  assert.equal(refused(design, 'detach', ['E1', SHEET.hash], ctx('window')).code, 'noChange')
  design = apply(design, 'detach', ['E1', PHOTO.hash], ctx('window'))
  assert.equal('attachments' in design.entries[0], false, 'the last one gone: no empty list stays')
  // a superseded entry takes no new file
  let two = apply(start(), 'addEntry', [{ kind: 'source', statement: 'neues Datenblatt' }], ctx('window'))
  two = apply(two, 'supersede', ['E2', 'E1'], ctx('window'))
  assert.equal(refused(two, 'attach', ['E1', SHEET], ctx('window')).code, 'superseded')
})

test('a new entry may bring its files, each there now; updateEntry does not touch them', () => {
  const design = apply(start(), 'addEntry', [{ kind: 'measurement', statement: 'Nische gemessen', attachments: [PHOTO] }], ctx('script', [PHOTO], 'ai'))
  assert.deepEqual(design.entries[1].attachments, [PHOTO])
  // one that is not there: the entry is not written at all
  assert.equal(refused(start(), 'addEntry', [{ kind: 'source', statement: 'x', attachments: [SHEET] }], ctx('window', [PHOTO])).code, 'attachmentMissing')
  assert.equal(refused(start(), 'addEntry', [{ kind: 'source', statement: 'x', attachments: [SHEET, SHEET] }], ctx('window')).code, 'invalid', 'the same file twice')
  assert.equal(refused(start(), 'addEntry', [{ kind: 'source', statement: 'x', attachments: 'x.pdf' }], ctx('window')).code, 'invalid')
  // the attachments have their own actions
  assert.equal(refused(design, 'updateEntry', ['E2', { attachments: [] }], ctx('window')).code, 'notEditable')
  const edited = apply(design, 'updateEntry', ['E2', { reason: 'mit dem Zollstock' }], ctx('window'))
  assert.deepEqual(edited.entries[1].attachments, [PHOTO])
})

test('what an entry rests on is part of how it stands: a script that attaches a file makes the entry the script\'s', () => {
  let design = start()
  assert.equal(entryDoor(design.entries[0]), 'window')
  const before = entryStanding(design.entries[0])
  // in the window: the window's entry stays the window's, with what it rests on now
  const inWindow = apply(design, 'attach', ['E1', SHEET], ctx('window'))
  assert.notEqual(entryStanding(inWindow.entries[0]), before)
  assert.equal(entryDoor(inWindow.entries[0]), 'window')
  // by a script: entered by a script, until a person confirms it in the window
  design = apply(design, 'attach', ['E1', SHEET], ctx('script', [SHEET], 'ai'))
  assert.equal(entryDoor(design.entries[0]), 'script')
  design = apply(design, 'confirmInWindow', ['E1'], ctx('window'))
  assert.equal(entryDoor(design.entries[0]), 'confirmed')
  // the name it was added under is a word about the file, not what the entry rests on: the hash and the type are
  const renamed = { ...design, entries: [{ ...design.entries[0], attachments: [{ ...SHEET, name: 'anders.pdf' }] }] }
  assert.equal(entryStanding(renamed.entries[0]), entryStanding(design.entries[0]))
  // and letting go of it by a script moves the door again
  assert.equal(entryDoor(apply(design, 'detach', ['E1', SHEET.hash], ctx('script', [], 'tool')).entries[0]), 'script')
})

test('without provenance an entry names no file: what is published carries no attachments, and reads', () => {
  let design = apply(start(), 'attach', ['E1', SHEET], ctx('window'))
  design = apply(design, 'addEntry', [{ kind: 'decision', statement: 'Seiten aus 18 mm Multiplex' }], ctx('window'))
  const bare = withoutProvenance(design)
  assert.equal(bare.entries.some((e) => 'attachments' in e), false)
  assert.doesNotMatch(designFileContent(bare), /attachments|Datenblatt Backofen\.pdf|3f3f3f/)
  assert.deepEqual(namedAttachments(bare), [], 'so none can be missing where it is published')
  assert.deepEqual(readDesign(JSON.parse(designFileContent(bare))).problems, [])
  // the door an entry came through still reads the same: the mark is bound to what is left of the entry
  assert.deepEqual(bare.entries.map(entryDoor), ['window', 'window'])
  // the file given is not touched
  assert.deepEqual(design.entries[0].attachments, [SHEET])
})

test('the decisions log names an entry\'s files, and leaves them out without provenance', async () => {
  const design = apply(apply(start(), 'attach', ['E1', SHEET], ctx('window')), 'attach', ['E1', { hash: PHOTO.hash, type: PHOTO.type }], ctx('window'))
  for (const lang of ['de', 'en']) {
    const t = await translator(lang)
    const words = { t, lang, unit: 'mm', index: modelIndex(project) }
    const page = decisionsLogMarkdown(design, words, { provenance: true, name: 'Musterregal.abrichten.entwurf.json' })
    assert.ok(page.includes(`- ${lang === 'de' ? 'Anhänge' : 'Attachments'}: Datenblatt Backofen.pdf (PDF, attachments/${file(SHEET)}); JPG (JPG, attachments/${file(PHOTO)})`), page)
    assert.doesNotMatch(decisionsLogMarkdown(design, words, { provenance: false, name: 'x' }), /attachments\/|Datenblatt Backofen/)
    // an entry without files has no such line: a log of an old entries file is the same bytes as before
    assert.doesNotMatch(decisionsLogMarkdown(start(), words, { provenance: true, name: 'x' }), /Anhänge|Attachments/)
  }
})

test('what a project\'s attachments have to say, in words, in both languages', async () => {
  const named = [{ entry: 'E1', ...SHEET }, { entry: 'E2', ...SHEET }, { entry: 'E3', ...PHOTO }, { entry: 'E3', hash: 'c3'.repeat(32), type: 'image/png' }]
  const report = attachmentReport(named, [
    { name: file(PHOTO), size: 5, hash: 'x' },
    { name: `${'d4'.repeat(32)}.txt`, size: 1200, hash: 'd4'.repeat(32) },
    { name: 'Notiz von Hand.txt', size: 3, hash: 'y' }
  ])
  const en = await translator('en')
  assert.deepEqual(attachmentReportLines(report, en), [
    'Attachments missing (an entry names them, the file is not there): Datenblatt Backofen.pdf (E1, E2); PNG c3c3c3c3… (E3).',
    'Attachments whose content is not what the entry names: Nische.jpg (E3).',
    'Attachments no entry names are kept: TXT d4d4d4d4….',
    'In attachments/ and not named as an attachment is (left where it is, in no project bundle): Notiz von Hand.txt.'
  ])
  const de = await translator('de')
  assert.deepEqual(attachmentReportLines(report, de).map((l) => l.split(':')[0]), [
    'Anhänge fehlen (ein Eintrag nennt sie, die Datei ist nicht da)', 'Anhänge mit anderem Inhalt, als der Eintrag nennt', 'Anhänge, die kein Eintrag nennt, bleiben erhalten',
    'In attachments/, aber nicht als Anhang benannt (bleibt liegen, kommt in kein Projektbündel)'
  ])
  assert.deepEqual(attachmentReportLines(attachmentReport([], []), en), [])
  assert.equal(fileWord('Notiz von Hand.txt'), 'Notiz von Hand.txt')
  assert.deepEqual([bytesText(850, 'en'), bytesText(850_000, 'en'), bytesText(1_250_000, 'en'), bytesText(1_250_000, 'de'), bytesText(123_400_000, 'de')], ['850 B', '850 KB', '1.3 MB', '1,3 MB', '123,4 MB'])
  // every word the module and the bundle say exists in both languages, with the same keys
  const keys = (o, prefix = '') => Object.entries(o).flatMap(([k, v]) => (typeof v === 'object' ? keys(v, `${prefix}${k}.`) : [`${prefix}${k}`]))
  assert.deepEqual(keys(WORDS.de.design.attachment), keys(WORDS.en.design.attachment))
  assert.deepEqual(keys(WORDS.de.bundle), keys(WORDS.en.bundle))
  for (const code of ['attachmentsNotRead', 'attachmentMissing']) for (const lang of ['de', 'en']) assert.equal(typeof WORDS[lang].design.refused[code], 'string', `${lang}: ${code}`)
  for (const code of ['notZip', 'noProject', 'severalProjects', 'tooLarge', 'unsafeName', 'twice', 'folderNotEmpty', 'overProject', 'noFolder']) {
    for (const lang of ['de', 'en']) assert.equal(typeof WORDS[lang].bundle.refused[code], 'string', `${lang}: bundle.refused.${code}`)
  }
})
