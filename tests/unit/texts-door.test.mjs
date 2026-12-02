// What a script and the assistant write in a text reads "not read by a person" until a person confirms it in the window
// (spec 13 part P1, decision 0422; store/projectActions, scripts/edit-project.mjs). Known answers on an invented shelf
// unit "Musterregal", its texts written in German:
//  - the text actions are on the door's one list; confirming is a person's, refused to both doors in one sentence, and a
//    door marks in its own name only;
//  - a door's translation is made against the field as it is, or the hash its request names (then older where the field
//    moved on), and is marked with its door; the run says how many;
//  - whatever action carries a translation (a part, a room element, a copy), the run marks it, and a mark the run took
//    off comes back; a person's writing in the window takes the mark off what the person wrote, and only that;
//  - the door says why it refuses, in the app's words;
//  - scripts/edit-project.mjs: `writtenIn` for what a request makes, the count of what reads "not read", the design lock
//    of the request's workspace, and the listing for a translator (`--texts`), filled in and given back.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { promisify } from 'node:util'
import { app, translator } from '../../scripts/lib/app.mjs'

const { editProject, listProjectTexts } = await import('../../scripts/edit-project.mjs')
const { PROJECT_ACTIONS, ActionRefusal, personOnly, runActions } = await app('renderer/src/store/projectActions.ts')
const { scratchProjectStore } = await app('renderer/src/store/useProjectStore.ts')
const { validateProject } = await app('renderer/src/utils/validateProject.ts')
const { textHash, textState } = await app('renderer/src/utils/texts.ts')
const { projectFileContent } = await app('shared/projectFile.ts')

const ROOT = new URL('../../', import.meta.url)
const t = await translator('de')
const sha = (b) => createHash('sha256').update(b).digest('hex')

const v = (value) => ({ value, status: 'measured' })
const board = (id, name, extra = {}) => ({ id, name, width: 600, height: 720, depth: 18, position: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', ...extra })
const wall = (id, name, extra = {}) => ({ id, kind: 'wall', name, position: { x: v(0), y: v(0), z: v(-100) }, width: v(3000), height: v(2500), depth: v(100), facing: '+z', ...extra })
/** An invented shelf unit, its texts in German, as the app saves it */
const musterregal = (more = {}, boden = {}) => ({
  id: 'mr7k2p', name: 'Musterregal', displayUnit: 'mm', language: 'de', textLanguage: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  assemblies: [
    { id: 'regal', name: 'Regal', visible: true, boards: [
      board('seite-l', 'Seite links', { partNo: 1 }),
      board('seite-r', 'Seite rechts', { partNo: 2, position: { x: 582, y: 0, z: 0 } }),
      board('boden', 'Boden', { partNo: 3, width: 564, height: 18, depth: 300, position: { x: 18, y: 0, z: 0 }, ...boden })
    ], joints: [{ id: 'j1', type: 'screw', boardA: 'seite-l', boardB: 'boden', position: { x: 0, y: 0, z: 0 }, fasteners: [], note: 'vorbohren' }] }
  ],
  assemblySteps: [{ id: 's1', title: 'Seiten stellen', boardIds: ['seite-l', 'seite-r'] }],
  room: { elements: [wall('w1', 'Rückwand')] },
  ...more
})
const read = (name, en, extra = {}) => ({ en: { name: { text: en, of: textHash(name), ...extra } } })
const scratch = (p = musterregal()) => scratchProjectStore(validateProject(structuredClone(p)))
const ctx = (door, more = {}) => ({ t, lang: 'de', door, mac: false, ...more })
const part = (s, id) => s.getState().project.assemblies.flatMap((a) => a.boards).find((b) => b.id === id)
const refusal = (fn) => { try { fn() } catch (err) { assert.ok(err instanceof ActionRefusal, String(err)); return err } assert.fail('not refused') }

test('the text actions are on the door\'s list; confirming is a person\'s, and a door marks in its own name only', () => {
  for (const name of ['setTextLanguage', 'setTexts', 'setTextBase', 'confirmTexts', 'takeTextTable', 'markTextsUnread']) assert.ok(name in PROJECT_ACTIONS, name)
  for (const door of ['script', 'assistant']) {
    assert.equal(personOnly('confirmTexts', [{ board: 'boden' }, 'en'], t, door), t('texts.door.confirmByPerson'))
    const s = scratch(musterregal({}, { translations: read('Boden', 'Bottom', { unread: 'script' }) }))
    const before = s.getState().project
    const err = refusal(() => runActions(s, [{ action: 'confirmTexts', args: [{ board: 'boden' }, 'en'] }], ctx(door)))
    assert.equal(err.code, 'rule')
    assert.equal(err.message, t('texts.door.confirmByPerson'))
    assert.equal(s.getState().project, before)
  }
  const s = scratch()
  const err = refusal(() => runActions(s, [{ action: 'markTextsUnread', args: ['assistant', [{ target: { board: 'boden' }, lang: 'en', path: 'name' }]] }], ctx('script')))
  assert.equal(err.message, t('texts.door.ownDoor', { where: t('texts.door.where', { n: 1, action: 'markTextsUnread' }), door: 'script' }))
})

test('a door\'s translation is made against the field as it is, or the hash it names, and says its door', () => {
  for (const door of ['script', 'assistant']) {
    const s = scratch()
    let said = null
    runActions(s, [{ action: 'setTexts', args: [{ board: 'boden' }, 'en', { name: 'Bottom' }] }], ctx(door, { onTexts: (x) => { said = x } }))
    assert.deepEqual(part(s, 'boden').translations, { en: { name: { text: 'Bottom', of: textHash('Boden'), unread: door } } })
    assert.deepEqual(said, { count: 1, text: t('texts.door.unread', { count: 1 }) })
  }
  // made against an earlier text of the field (a listing filled in meanwhile): it lands as the older side
  const s = scratch()
  runActions(s, [{ action: 'setTexts', args: [{ board: 'boden' }, 'en', { name: 'Floor' }, { of: { name: textHash('Unterboden') } }] }], ctx('script'))
  assert.equal(textState('board', part(s, 'boden'), 'name', 'de'), 'translationOlder')
  assert.equal(part(s, 'boden').translations.en.name.unread, 'script')
  // a door writing the field itself marks nothing: the translation a person read stays read, and reads as older
  const r = scratch(musterregal({}, { translations: read('Boden', 'Bottom') }))
  let said = null
  runActions(r, [{ action: 'setTexts', args: [{ board: 'boden' }, 'de', { name: 'Unterboden' }] }], ctx('script', { onTexts: (x) => { said = x } }))
  assert.equal(part(r, 'boden').name, 'Unterboden')
  assert.deepEqual(part(r, 'boden').translations, read('Boden', 'Bottom'))
  assert.equal(said, null)
})

test('whatever action carries a translation, the run marks it as its door\'s, and a mark it took off comes back', () => {
  // a part's translations written with updateBoard, as if read
  const s = scratch()
  runActions(s, [{ action: 'updateBoard', args: ['regal', 'boden', { translations: read('Boden', 'Bottom') }] }], ctx('assistant'))
  assert.equal(part(s, 'boden').translations.en.name.unread, 'assistant')
  // written back without its mark: the mark comes back; one a person read stays read
  const marked = { en: { name: { text: 'Bottom', of: textHash('Boden'), unread: 'script' }, 'cutouts[id:c1].purpose': { text: 'Cable', of: textHash('Kabel') } } }
  const cut = { cutouts: [{ id: 'c1', x: 50, z: 50, width: 80, depth: 80, purpose: 'Kabel' }] }
  const b = scratch(musterregal({}, { ...cut, translations: marked }))
  const without = { en: { name: { text: 'Bottom', of: textHash('Boden') }, 'cutouts[id:c1].purpose': marked.en['cutouts[id:c1].purpose'] } }
  runActions(b, [{ action: 'updateBoard', args: ['regal', 'boden', { translations: without, width: 560 }] }], ctx('script'))
  assert.deepEqual(part(b, 'boden').translations, marked)
  // a new part with its translations, a room element with its, a copy of a part a person read
  const n = scratch(musterregal({}, { translations: read('Boden', 'Bottom') }))
  const runs = runActions(n, [
    { action: 'addBoard', args: ['regal', board(undefined, 'Fachboden', { translations: read('Fachboden', 'Shelf') })] },
    { action: 'setRoomElement', args: [wall('w1', 'Rückwand', { translations: read('Rückwand', 'Back wall') })] },
    { action: 'duplicateBoard', args: ['regal', 'boden'] }
  ], ctx('script'))
  assert.equal(part(n, runs[0].returned).translations.en.name.unread, 'script')
  assert.equal(n.getState().project.room.elements[0].translations.en.name.unread, 'script')
  assert.equal(part(n, runs[2].returned).translations.en.name.unread, 'script', 'a door\'s copy reads not read')
  assert.equal(part(n, 'boden').translations.en.name.unread, undefined, 'the original stays read')
})

test('a person\'s writing takes the mark off what the person wrote, and only that', async () => {
  const { useProjectStore } = await app('renderer/src/store/useProjectStore.ts')
  const store = () => useProjectStore.getState()
  store().loadProject(musterregal({ assemblySteps: [{ id: 's1', title: 'Seiten stellen', boardIds: [], translations: { en: { title: { text: 'Stand sides', of: textHash('Seiten stellen'), unread: 'script' } } } }] },
    { translations: { en: { name: { text: 'Bottom', of: textHash('Boden'), unread: 'script' } } } }))
  store().setTexts({ board: 'boden' }, 'en', { name: 'Bottom shelf' })
  assert.deepEqual(store().project.assemblies[0].boards[2].translations.en.name, { text: 'Bottom shelf', of: textHash('Boden') })
  // the field written: the translation beside it was not what the person wrote
  store().setTexts({ step: 's1' }, 'de', { title: 'Beide Seiten stellen' })
  assert.equal(store().project.assemblySteps[0].translations.en.title.unread, 'script')
})

test('the door says why it refuses a text action, in the app\'s words', () => {
  const where = (n, action) => t('texts.door.where', { n, action })
  const unstated = scratch(musterregal({ textLanguage: undefined }))
  assert.equal(refusal(() => runActions(unstated, [{ action: 'setTexts', args: [{ board: 'boden' }, 'en', { name: 'Bottom' }] }], ctx('script'))).message, t('texts.door.unstated'))
  const cases = [
    [{ action: 'setTexts', args: [{ board: 'nirgends' }, 'en', { name: 'x' }] }, t('texts.door.target', { where: where(1, 'setTexts') })],
    [{ action: 'setTexts', args: [{ board: 'boden' }, 'en', { farbe: 'x' }] }, t('texts.door.notText', { where: where(1, 'setTexts'), path: 'farbe' })],
    [{ action: 'setTexts', args: [{ board: 'boden' }, 'en', { 'cutouts[id:c9].purpose': 'x' }] }, t('texts.door.notHeld', { where: where(1, 'setTexts'), path: 'cutouts[id:c9].purpose' })],
    [{ action: 'setTexts', args: [{ board: 'boden' }, 'de', { name: '' }] }, t('texts.door.required', { where: where(1, 'setTexts'), path: 'name' })],
    [{ action: 'setTexts', args: [{ board: 'boden' }, 'en', { name: 'x' }, { of: { name: 'kein Prüfwert' } }] }, t('texts.door.of', { where: where(1, 'setTexts'), path: 'name' })],
    [{ action: 'setTexts', args: [{ board: 'boden' }, 'en', { name: 'x' }, { ofs: {} }] }, t('texts.door.options', { where: where(1, 'setTexts') })],
    [{ action: 'setTextBase', args: [{ step: 's9' }, 'en'] }, t('texts.door.target', { where: where(1, 'setTextBase') })],
    [{ action: 'takeTextTable', args: ['de', [{ old: 'Boden', new: 'Floor' }, { old: '', new: 'x' }, { old: 'a', new: 'b', kind: 'board', path: 'name' }]] }, t('texts.door.rows', { where: where(1, 'takeTextTable'), rows: '2, 3' })]
  ]
  for (const [action, message] of cases) assert.equal(refusal(() => runActions(scratch(), [action], ctx('script'))).message, message, action.action)
  // the language of the texts, once a translation reads by it
  const translated = scratch(musterregal({}, { translations: read('Boden', 'Bottom') }))
  assert.equal(refusal(() => runActions(translated, [{ action: 'setTextLanguage', args: ['en'] }], ctx('script'))).message, t('texts.door.languageTaken'))
  // a room element whose translations the store would read otherwise: one in its own language
  const own = refusal(() => runActions(scratch(), [{ action: 'setRoomElement', args: [wall('w1', 'Rückwand', { translations: { de: { name: { text: 'Wand', of: '' } } } })] }], ctx('script')))
  assert.equal(own.message, t('texts.door.wouldChange', { where: where(1, 'setRoomElement') }))
  assert.deepEqual(own.details, ['w1: translations.de.name'])
  // a table that changes nothing says what each row did
  const none = refusal(() => runActions(scratch(), [{ action: 'takeTextTable', args: ['en', [{ old: 'Nowhere', new: 'Nirgends' }]] }], ctx('script')))
  assert.equal(none.code, 'no-op')
  assert.deepEqual(none.details, [t('texts.door.row', { row: 1, did: t('texts.door.did.notFound') })])
})

async function setup(t2, project = musterregal()) {
  const dir = await mkdtemp(join(tmpdir(), 'abrichten-texts-'))
  t2.after(() => rm(dir, { recursive: true, force: true }))
  const file = join(dir, 'Musterregal.abrichten.json')
  await writeFile(file, projectFileContent(project))
  return { file, hash: sha(await readFile(file)) }
}
const written = async (file) => JSON.parse(await readFile(file, 'utf8'))

test('scripts/edit-project.mjs: what a request makes in another language says so; the result counts what reads "not read"', async (t2) => {
  const { file, hash } = await setup(t2)
  const r = await editProject(file, { expectedSha256: hash, writtenIn: 'en', actions: [
    { action: 'addBoard', args: ['regal', board('fach', 'Shelf', { partNo: undefined, height: 18, depth: 280, position: { x: 18, y: 360, z: 0 } })] },
    { action: 'setTexts', args: [{ board: 'boden' }, 'en', { name: 'Bottom' }] }
  ] })
  assert.equal(r.ok, true, JSON.stringify(r.error))
  assert.deepEqual(r.translations, { unread: 1, text: t('texts.door.unread', { count: 1 }) })
  const p = await written(file)
  assert.deepEqual(p.assemblies[0].boards.find((b) => b.id === 'fach').translations, { base: 'en' })
  assert.equal(p.assemblies[0].boards.find((b) => b.id === 'boden').translations.en.name.unread, 'script')
  const bad = await editProject(file, { expectedSha256: sha(await readFile(file)), writtenIn: 'fr', actions: [{ action: 'setTextLanguage', args: [null] }] })
  assert.equal(bad.error.code, 'invalid-request')
  // the workspace a request names holds its lock: a step's text in the assembly workspace, a part's not
  const now = sha(await readFile(file))
  const step = await editProject(file, { expectedSha256: now, workspace: 'assembly', actions: [{ action: 'setTexts', args: [{ step: 's1' }, 'en', { title: 'Stand the sides' }] }] }, { dryRun: true })
  assert.equal(step.ok, true, JSON.stringify(step.error))
  const part = await editProject(file, { expectedSha256: now, workspace: 'assembly', actions: [{ action: 'setTexts', args: [{ board: 'seite-l' }, 'en', { name: 'Left side' }] }] })
  assert.equal(part.ok, false)
  assert.match(part.error.message, /Montage|Entwurf/)
  assert.equal(sha(await readFile(file)), now, 'the file is byte-identical')
})

test('the listing for a translator: every text with its hash; filled in, it comes back, older where the field moved on', async (t2) => {
  const { file, hash } = await setup(t2, musterregal({}, { translations: read('Boden', 'Bottom') }))
  const missing = await listProjectTexts(file, { lang: 'en', state: 'missing' })
  assert.equal(missing.ok, true)
  assert.equal(missing.textLanguage, 'de')
  assert.equal(missing.sha256, hash)
  const left = missing.texts.find((x) => x.kind === 'board' && x.id === 'seite-l')
  assert.deepEqual(left, { kind: 'board', id: 'seite-l', path: 'name', label: 'Regal 1 Seite links', lang: 'de', original: 'Seite links', of: textHash('Seite links'), text: null, state: 'untranslated' })
  assert.ok(!missing.texts.some((x) => x.id === 'boden' && x.path === 'name'), 'a text with its English is not missing')
  assert.ok(missing.texts.some((x) => x.kind === 'joint' && x.label === 'Regal 1 Seite links – Regal 3 Boden'))
  assert.deepEqual((await listProjectTexts(file, { lang: 'de', state: 'missing' })).texts, [], 'German is every field\'s own')
  // filled in and given back with the hash the listing named; the field changes before it lands
  const r1 = await editProject(file, { expectedSha256: hash, actions: [{ action: 'setTexts', args: [{ board: 'seite-l' }, 'de', { name: 'Seitenwand links' }] }] })
  assert.equal(r1.ok, true)
  const r2 = await editProject(file, { expectedSha256: sha(await readFile(file)), actions: [{ action: 'setTexts', args: [{ board: 'seite-l' }, 'en', { name: 'Left side' }, { of: { name: left.of } }] }] })
  assert.equal(r2.ok, true, JSON.stringify(r2.error))
  const older = await listProjectTexts(file, { lang: 'en', state: 'older' })
  assert.deepEqual(older.texts.map((x) => [x.id, x.path, x.state, x.text]), [['seite-l', 'name', 'translationOlder', 'Left side']])
  const unread = await listProjectTexts(file, { lang: 'en', state: 'unread' })
  assert.deepEqual(unread.texts.map((x) => [x.id, x.unread]), [['seite-l', 'script']])
  // the command line, read only
  const run = (args) => promisify(execFile)(process.execPath, ['scripts/edit-project.mjs', ...args], { cwd: ROOT, windowsHide: true })
  const out = JSON.parse((await run(['--texts', 'en', '--state', 'unread', file])).stdout)
  assert.deepEqual(out.texts, unread.texts)
  await assert.rejects(run(['--texts', 'fr', file]), (err) => err.code === 2)
  await assert.rejects(run(['--texts', 'en', '--state', 'alle', file]), (err) => err.code === 2)
})
