// A person's acceptance given in words outside the window, entered by a script (decision 0444; utils/byWord, the store's
// acceptByWord, the entries' acceptByWord). Known answers on an invented shelf unit "Musterregal" whose texts are German,
// the word given by "the owner":
//  - the word needs a name, a day and the words as said; the window and the assistant cannot enter it, a script can;
//  - in the project file it takes the mark "not read by a person" off what a script translated and keeps the hash of each
//    translation it accepted, in one acceptance on the project; the run's own marking leaves them alone; a later script
//    translation brings the mark back, a person's confirmation in the window takes the text out of the acceptance; no
//    fingerprint moves; a print counts what it holds, with the word;
//  - in the entries file it stands behind an entry a script entered (no longer "entered by a script, not confirmed"),
//    behind a decision an AI took, makes a proposal the person's decision and leaves a question open; a later script
//    change ends it; without provenance it names nobody and reads as the owner's word;
//  - loading keeps a stamp that reads and drops one that does not; the published example's project file names nobody;
//  - the requests a script sends through scripts/edit-project.mjs and scripts/edit-design.mjs.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { app, translator } from '../../scripts/lib/app.mjs'

const { editProject } = await import('../../scripts/edit-project.mjs')
const { editDesign } = await import('../../scripts/edit-design.mjs')
const { byWordBare } = await import('../../scripts/publish-example.mjs')
const { ActionRefusal, runActions } = await app('renderer/src/store/projectActions.ts')
const { scratchProjectStore } = await app('renderer/src/store/useProjectStore.ts')
const { withTextSource } = await app('renderer/src/store/textSource.ts')
const { validateProject } = await app('renderer/src/utils/validateProject.ts')
const { describeLoadChanges } = await app('renderer/src/utils/loadChanges.ts')
const { textHash, shownText } = await app('renderer/src/utils/texts.ts')
const byWord = await app('renderer/src/utils/byWord.ts')
const { printTextsOf, printTextsLine } = await app('renderer/src/utils/textMarks.ts')
const { releaseSnapshot } = await app('renderer/src/utils/release.ts')
const model = await app('renderer/src/design/designModel.ts')
const { designReport } = await app('renderer/src/design/designChecks.ts')
const { doorText } = await app('renderer/src/design/designText.ts')
const { decisionsLogMarkdown } = await app('renderer/src/design/decisionsLog.ts')
const { modelIndex } = await app('renderer/src/design/designRefs.ts')
const { projectFileContent } = await app('shared/projectFile.ts')
const { designFileContent } = await app('shared/designFile.ts')

const de = await translator('de')
const en = await translator('en')
const sha = (b) => createHash('sha256').update(b).digest('hex')
const WORD = { by: 'the owner', at: '2026-12-02', wording: 'I accept all of it now.' }

const board = (id, name, extra = {}) => ({ id, name, width: 600, height: 720, depth: 18, position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex', ...extra })
/** Two parts a script translated (not read), one a person translated (read) */
const musterregal = () => ({
  id: 'musterregal', name: 'Musterregal', displayUnit: 'mm', language: 'de', textLanguage: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  assemblies: [{ id: 'regal', name: 'Regal', visible: true, joints: [], boards: [
    board('sl', 'Seite links', { partNo: 1, translations: { en: { name: { text: 'Left side', of: textHash('Seite links'), unread: 'script' } } } }),
    board('sr', 'Seite rechts', { partNo: 2, translations: { en: { name: { text: 'Right side', of: textHash('Seite rechts'), unread: 'script' } } } }),
    board('fb', 'Fachboden', { partNo: 3, translations: { en: { name: { text: 'Shelf', of: textHash('Fachboden') } } } })
  ] }]
})
const scratch = (p = musterregal()) => scratchProjectStore(validateProject(structuredClone(p)))
const ctx = (door) => ({ t: de, lang: 'de', door, mac: false })
const part = (s, id) => s.getState().project.assemblies[0].boards.find((b) => b.id === id)
const refusal = (fn) => { try { fn() } catch (err) { assert.ok(err instanceof ActionRefusal, String(err)); return err } assert.fail('not refused') }

test('a word needs a name, a day and the words as said', () => {
  assert.equal(byWord.wordRefusal(WORD), null)
  assert.equal(byWord.wordRefusal({ ...WORD, by: ' ' }), 'by')
  assert.equal(byWord.wordRefusal({ ...WORD, at: '2.12.2026' }), 'at')
  assert.equal(byWord.wordRefusal({ ...WORD, wording: '' }), 'wording')
  assert.equal(byWord.wordRefusal({ by: 'the owner', at: '2026-12-02' }), 'wording')
  assert.equal(byWord.wordRefusal({ ...WORD, agent: 'ai' }), 'word')
})

test('the window and the assistant cannot accept on a word; a script can, and the run leaves what it accepted unmarked', () => {
  // the window: a person reads and confirms, the store refuses a word
  const window = scratch()
  assert.equal(window.getState().acceptByWord('all', WORD), 0)
  // the assistant: refused at the door, in the app's words
  const a = refusal(() => runActions(scratch(), [{ action: 'acceptByWord', args: ['all', WORD] }], ctx('assistant')))
  assert.equal(a.message, de('texts.door.byWordNotAssistant'))
  // without the words, or naming nothing of the project
  assert.equal(refusal(() => runActions(scratch(), [{ action: 'acceptByWord', args: ['all', { by: 'the owner', at: '2026-12-02' }] }], ctx('script'))).code, 'invalid-request')
  assert.equal(refusal(() => runActions(scratch(), [{ action: 'acceptByWord', args: [['nirgends'], WORD] }], ctx('script'))).code, 'rule')

  const s = scratch()
  const before = s.getState().project
  runActions(s, [{ action: 'acceptByWord', args: ['all', WORD] }], ctx('script'))
  const p = s.getState().project
  // the marks are gone, also after the run's own marking (translationsAfterRun)
  assert.equal(part(s, 'sl').translations.en.name.unread, undefined)
  assert.equal(part(s, 'sr').translations.en.name.unread, undefined)
  // one acceptance with the word, holding each translation's hash: the two the script wrote, not the one a person read
  assert.equal(p.acceptedByWord.length, 1)
  const [stamp] = p.acceptedByWord
  assert.deepEqual({ by: stamp.by, at: stamp.at, wording: stamp.wording, via: stamp.via }, { ...WORD, via: 'script' })
  assert.deepEqual(Object.keys(stamp.texts).sort(), ['board:sl', 'board:sr'])
  assert.equal(stamp.texts['board:sl'].en.name, byWord.acceptedHash(part(s, 'sl').translations.en.name))
  assert.equal(byWord.projectWordOf(p.acceptedByWord, 'board', 'sl', part(s, 'sl'), 'en', 'name'), stamp)
  assert.equal(byWord.projectWordOf(p.acceptedByWord, 'board', 'fb', part(s, 'fb'), 'en', 'name'), null)
  // the window shows no "not read" and no "†"; the release's fingerprint does not move
  assert.equal(shownText('board', part(s, 'sl'), 'name', 'en', 'de').unread, undefined)
  assert.equal(releaseSnapshot(p).fingerprint, releaseSnapshot(before).fingerprint)
  // a print counts what a word accepted, with the word, and prints no "†"
  const tx = printTextsOf(p, 'en')
  assert.equal(tx('board', part(s, 'sl'), 'name'), 'Left side')
  tx('board', part(s, 'sr'), 'name'); tx('board', part(s, 'fb'), 'name')
  assert.deepEqual(tx.tally().byWord, [{ word: stamp, count: 2 }])
  assert.equal(printTextsLine(tx.tally(), en), 'Texts in English · 2 translations accepted on the word of the owner on 2026-12-02, not read in the window (“I accept all of it now.”)')
})

test('a later script translation brings the mark back; a person who reads it in the window takes it out of the word', () => {
  const s = scratch()
  runActions(s, [{ action: 'acceptByWord', args: ['all', WORD] }], ctx('script'))
  runActions(s, [{ action: 'setTexts', args: [{ board: 'sl' }, 'en', { name: 'Left side panel' }] }], ctx('script'))
  let p = s.getState().project
  assert.equal(part(s, 'sl').translations.en.name.unread, 'script')
  assert.equal(byWord.projectWordOf(p.acceptedByWord, 'board', 'sl', part(s, 'sl'), 'en', 'name'), null)
  // the person reads the other one in the window and confirms it: read, and no longer the word's
  assert.ok(s.getState().confirmTexts({ board: 'sr' }, 'en', ['name']))
  p = s.getState().project
  assert.equal(p.acceptedByWord[0].texts['board:sr'], undefined)
  // a second word takes what the first one holds and what is unread again; the first one, empty, goes
  runActions(s, [{ action: 'acceptByWord', args: [['sl'], { ...WORD, at: '2026-12-03' }] }], ctx('script'))
  p = s.getState().project
  assert.equal(p.acceptedByWord.length, 1)
  assert.equal(p.acceptedByWord[0].at, '2026-12-03')
  assert.deepEqual(Object.keys(p.acceptedByWord[0].texts), ['board:sl'])
})

test('loading keeps an acceptance that reads, drops one that does not, and a file published names nobody', () => {
  const s = scratch()
  runActions(s, [{ action: 'acceptByWord', args: ['all', WORD] }], ctx('script'))
  const file = JSON.parse(projectFileContent(s.getState().project))
  assert.deepEqual(validateProject(structuredClone(file)).acceptedByWord, file.acceptedByWord)
  assert.deepEqual(describeLoadChanges(file, validateProject(structuredClone(file))), [])
  const bad = { ...file, acceptedByWord: [{ ...file.acceptedByWord[0], via: 'window' }, { by: 'x', via: 'script', texts: { 'board:sl': { en: { name: 'nohash' } } } }] }
  assert.equal(validateProject(structuredClone(bad)).acceptedByWord, undefined)
  assert.ok(describeLoadChanges(bad, validateProject(structuredClone(bad))).some((c) => c.field.startsWith('acceptedByWord')))
  // the example published from it: the same acceptance without who, when and the words, loading unchanged
  const published = JSON.parse(byWordBare(file).toString('utf8'))
  assert.deepEqual(published.acceptedByWord, [{ via: 'script', texts: file.acceptedByWord[0].texts }])
  assert.equal(JSON.stringify(published).includes('the owner'), false)
  assert.deepEqual(describeLoadChanges(published, validateProject(structuredClone(published))), [])
  assert.equal(byWordBare(musterregal()), null, 'a file without a word is published byte for byte')
})

// ── The entries file ──────────────────────────────────────────────────────────────

const project = validateProject(musterregal())
const byScript = (extra = {}) => ({ project, at: '2026-12-02', agent: 'person', via: 'script', ...extra })
const atWindow = (extra = {}) => ({ project, at: '2026-12-02', agent: 'person', by: 'Planerin', via: 'window', ...extra })
const apply = (d, action, args, c) => model.applyDesignAction(d, action, args, c).design

/** Entries a script wrote: a decision, a proposal, an AI's decision, a question; one with a translation not read */
function entries() {
  let d = model.emptyDesign('musterregal')
  d = apply(d, 'addEntry', [{ kind: 'decision', statement: 'Seiten aus Multiplex', reason: 'Kanten sichtbar', status: 'decided', links: [{ kind: 'part', id: 'sl' }] }], byScript())
  d = apply(d, 'addEntry', [{ kind: 'decision', statement: 'Fachboden 19 mm', status: 'proposed', links: [{ kind: 'part', id: 'fb' }] }], byScript())
  d = apply(d, 'addEntry', [{ kind: 'decision', statement: 'Rückwand genutet', status: 'decided', provenance: { agent: 'ai' }, links: [{ kind: 'part', id: 'sr' }] }], byScript({ agent: 'ai' }))
  d = apply(d, 'addEntry', [{ kind: 'question', statement: 'Sockel oder Füße?', links: [{ kind: 'part', id: 'fb' }] }], byScript())
  d = apply(d, 'translateEntry', ['E1', 'en', { statement: 'Sides of multiplex', reason: 'Edges visible' }], byScript())
  d = apply(d, 'translateEntry', ['E2', 'en', { statement: 'Shelf 19 mm' }], byScript())
  return d
}
const reportOf = (d) => designReport(d, project)
const codes = (d, id) => reportOf(d).entries.find((r) => r.entry.id === id).reasons.map((r) => r.code)

test('in the entries file a word stands behind what a script entered and an AI decided; a proposal becomes decided, a question stays open', () => {
  const d0 = entries()
  assert.equal(model.entryDoor(d0.entries[0]), 'script')
  assert.ok(codes(d0, 'E1').includes('viaScript'))
  assert.ok(codes(d0, 'E3').includes('decidedBy'))
  // never the window, never the assistant, never an AI's script, never without the words
  for (const c of [atWindow(), atWindow({ agent: 'ai' }), byScript({ agent: 'ai' })]) {
    assert.throws(() => model.applyDesignAction(d0, 'acceptByWord', ['all', WORD], c), (err) => err.code === 'byWordScriptOnly')
  }
  assert.throws(() => model.applyDesignAction(d0, 'acceptByWord', ['all', { by: 'the owner', at: '2026-12-02', wording: ' ' }], byScript()), (err) => err.code === 'byWordWords')
  assert.throws(() => model.applyDesignAction(d0, 'acceptByWord', [['E9'], WORD], byScript()), (err) => err.code === 'noEntry')

  const out = model.applyDesignAction(d0, 'acceptByWord', ['all', WORD], byScript({ by: 'edit script' }))
  assert.deepEqual(out.returned, { entries: 4, texts: 3 })
  const d = out.design
  const [e1, e2, e3, e4] = d.entries
  // the door: the word's, never "confirmed in the window"
  for (const e of d.entries) assert.equal(model.entryDoor(e), 'byWord')
  assert.ok(!codes(d, 'E1').includes('viaScript'))
  assert.ok(!codes(d, 'E3').includes('decidedBy'))
  // the proposal is the person's decision, by the person whose word it is; the question stays a question, open
  assert.equal(e2.status, 'decided')
  assert.deepEqual(e2.history.at(-1), { status: 'decided', at: '2026-12-02', by: 'the owner', agent: 'person', via: 'script' })
  assert.equal(e4.status, 'proposed')
  assert.ok(codes(d, 'E4').includes('openQuestion'))
  // the translations a script wrote lose their mark, and the stamp holds them; the stamp stands before the translations
  assert.equal(e1.translations.en.statement.unread, undefined)
  assert.equal(model.textWordOf(e1, 'en', 'statement'), e1.acceptedByWord)
  assert.deepEqual(Object.keys(e1).slice(-2), ['acceptedByWord', 'translations'])
  assert.equal(e3.acceptedByWord.seen, model.entryStanding(e3))
  // in words: who, the day and the words; the log says it once per entry and counts it in its head
  assert.equal(doorText('byWord', e1, de), 'Auf das Wort von the owner am 2026-12-02 angenommen, nicht im Fenster gelesen: „I accept all of it now.“')
  const log = decisionsLogMarkdown(d, { t: en, lang: 'en', unit: 'mm', index: modelIndex(project) }, { provenance: true, name: 'Musterregal' })
  assert.match(log, /4 entries and 3 translations accepted on the word of the owner on 2026-12-02, not read in the window \(“I accept all of it now\.”\)\./)
  assert.match(log, /- Accepted on the word of the owner on 2026-12-02, not read in the window: “I accept all of it now\.”/)

  // a print counts them once per word, whichever entry holds its own stamp
  const ptx = printTextsOf(project, 'en')
  for (const e of d.entries) ptx('entry', e, 'statement')
  assert.deepEqual(ptx.tally().byWord.map((w) => w.count), [2])
  // a later change by a script ends it: entered by a script again
  const later = apply(d, 'updateEntry', ['E1', { reason: 'Kanten bleiben sichtbar' }], byScript())
  assert.equal(model.entryDoor(later.entries[0]), 'script')
  // a person who confirms a translation in the window takes it out of the word
  const read = apply(d, 'confirmTranslation', ['E1', 'en', ['statement']], atWindow())
  assert.equal(read.entries[0].acceptedByWord.texts.en.statement, undefined)
  assert.equal(model.textWordOf(read.entries[0], 'en', 'reason'), read.entries[0].acceptedByWord)
  // and confirming the entry in the window is stronger than the word
  assert.equal(model.entryDoor(apply(d, 'confirmInWindow', ['E1'], atWindow()).entries[0]), 'confirmed')
})

test('without provenance an accepted entry names nobody and reads as the owner\'s word; the file reads back', () => {
  const d = apply(entries(), 'acceptByWord', ['all', WORD], byScript())
  const bare = model.withoutProvenance(d)
  const e1 = bare.entries[0]
  assert.deepEqual(Object.keys(e1.acceptedByWord).sort(), ['seen', 'texts', 'via'])
  assert.equal(model.entryDoor(e1), 'byWord')
  assert.equal(doorText('byWord', e1, de), 'Auf das Wort des Eigentümers angenommen, nicht im Fenster gelesen')
  assert.equal(doorText('byWord', e1, en), "Accepted on the owner's word, not read in the window")
  const back = model.readDesignText(designFileContent(bare))
  assert.deepEqual(back.problems, [])
  assert.equal(JSON.stringify(bare).includes('the owner'), false)
  // a stamp that does not read is a problem of the file
  const broken = { ...d, entries: [{ ...d.entries[0], acceptedByWord: { ...d.entries[0].acceptedByWord, via: 'window' } }, ...d.entries.slice(1)] }
  assert.ok(model.readDesignText(designFileContent(broken)).problems.some((p) => p.where === 'E1.acceptedByWord'))
})

test('the requests a script sends: accept everything of a project and of its entries file', async (t2) => {
  const dir = await mkdtemp(join(tmpdir(), 'abrichten-word-'))
  t2.after(() => rm(dir, { recursive: true, force: true }))
  const file = join(dir, 'Musterregal.abrichten.json')
  await writeFile(file, projectFileContent(validateProject(musterregal())))
  const r = await editProject(file, { expectedSha256: sha(await readFile(file)), actions: [{ action: 'acceptByWord', args: ['all', WORD] }] })
  assert.equal(r.ok, true, JSON.stringify(r.error))
  const saved = JSON.parse(await readFile(file, 'utf8'))
  assert.equal(saved.acceptedByWord[0].wording, WORD.wording)
  assert.equal(saved.assemblies[0].boards[0].translations.en.name.unread, undefined)

  const first = await editDesign(file, { expectedSha256: null, agent: 'person', at: '2026-12-01', actions: [
    { action: 'addEntry', args: [{ kind: 'decision', statement: 'Seiten aus Multiplex', status: 'decided', links: [{ kind: 'part', id: 'sl' }] }] }
  ] })
  assert.equal(first.ok, true, JSON.stringify(first.error))
  const accepted = await editDesign(file, { expectedSha256: first.sha256After, agent: 'person', by: 'the owner', at: '2026-12-02', actions: [{ action: 'acceptByWord', args: ['all', WORD] }] })
  assert.equal(accepted.ok, true, JSON.stringify(accepted.error))
  assert.equal(accepted.entries.find((e) => e.id === 'E1').door, 'byWord')
  // the assistant's agent through the script is refused, and nothing is written
  const ai = await editDesign(file, { expectedSha256: accepted.sha256After, agent: 'ai', at: '2026-12-02', actions: [{ action: 'acceptByWord', args: ['all', WORD] }] })
  assert.equal(ai.ok, false)
})

test('the store refuses a word from the window, and takes one from a script\'s run only', () => {
  const s = scratch()
  assert.equal(withTextSource({ writer: 'assistant' }, () => s.getState().acceptByWord('all', WORD)), 0)
  assert.ok(withTextSource({ writer: 'script' }, () => s.getState().acceptByWord('all', WORD)) > 0)
})
