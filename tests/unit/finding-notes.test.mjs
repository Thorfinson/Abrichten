// The notes on findings an earlier version kept in the project file (Project.findingNotes, decision 0211) after an
// accepted finding became an entry of the design module (decisions 0233, 0234). The app writes no note and applies none;
// a file that has them keeps them, and nothing is dropped silently. Known answers, on an invented shelf unit "Regal":
//  - loading checks each note as before, keeps the list as it is, and says in its report that the notes are there, how
//    many of each, and that they no longer apply; that line changes nothing and does not make the project unsaved;
//  - the notes change no finding's state: every finding of the checks is open, with or without them;
//  - against the list as it is, each note says whether its finding is still given, still the same, gone or not known
//    — what the list of findings shows under "Earlier notes", where an accepted one can be turned into an entry;
//  - the store only takes a note away, in every workspace, and no empty list stays in the file;
//  - a script cannot write a note: accepted is an entry written with scripts/edit-design.mjs, seen is the window's;
//    it can take a note away.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

registerHooks({
  resolve(spec, ctx, next) {
    try { return next(spec, ctx) } catch (e) {
      if (spec.startsWith('.') && !/\.\w+$/.test(spec)) return next(spec + '.ts', ctx)
      throw e
    }
  }
})
const mem = new Map([['abrichten-welcomed', '1']])
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) }
})
const { collectFindings } = await import('../../src/renderer/src/utils/findings.ts')
const { applyStates, boardsById, findingBasis } = await import('../../src/renderer/src/utils/findingStates.ts')
const { cleanFindingNotes, noteKeyNow, notesWithout, oldNotes } = await import('../../src/renderer/src/utils/findingNotes.ts')
const { validateProject } = await import('../../src/renderer/src/utils/validateProject.ts')
const { describeLoadChanges, formatLoadChange, isLoadChange } = await import('../../src/renderer/src/utils/loadChanges.ts')
const { translateFrom } = await import('../../src/renderer/src/services/contactText.ts')
const { useProjectStore, isProjectDirty } = await import('../../src/renderer/src/store/useProjectStore.ts')
const { useUIStore } = await import('../../src/renderer/src/store/useUIStore.ts')
const deWords = (await import('../../src/renderer/src/i18n/de.json', { with: { type: 'json' } })).default

const board = (id, w, h, d, [x, y, z], extra = {}) => ({
  id, name: id, width: w, height: h, depth: d, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 },
  materialId: 'multiplex-birke', color: '#ccbb99', ...extra
})
const carcass = () => [
  board('sl', 18, 700, 300, [0, 0, 0]), board('sr', 18, 700, 300, [582, 0, 0]),
  board('boden', 564, 18, 300, [18, 0, 0]), board('deckel', 564, 18, 300, [18, 682, 0])
]
// a shelf that reaches `into` mm into the left side: a collision
const shelf = (into = 8) => board('fb', 564, 18, 300, [18 - into, 300, 0])
const raw = (boards, extra = {}) => ({
  id: 'p', name: 'Regal', displayUnit: 'mm', language: 'de',
  assemblies: [{ id: 'a', name: 'Regal', visible: true, boards, joints: extra.joints ?? [] }], ...extra
})
const project = (boards, extra = {}) => validateProject(raw(boards, extra))
const words = { t: translateFrom(deWords), lang: 'de', unit: 'mm', part: (id) => id }
const SOURCES = { statics: null, drillings: null, crossChecks: null, suggested: null }
const checks = (p, sources = SOURCES) => collectFindings(p, words, sources)
const collision = (list) => list.findings.find((f) => f.kind === 'collision')
/** A note as the earlier version wrote it on the collision: the key with the two parts as the check found them then */
const noteOn = (p, state, reason) => {
  const f = collision(checks(p))
  return { key: 'collision:sl:fb', state, kind: 'collision', severity: 'critical', ...(reason ? { reason } : {}), basis: findingBasis(f, boardsById(p)), text: f.text, at: '2026-01-01T00:00:00.000Z' }
}

test('loading keeps the notes, checks each as before, and says that they are there and no longer apply', () => {
  const notes = [
    { key: 'collision:fb:sl', state: 'accepted', kind: 'collision', severity: 'critical', reason: '  so gewollt\n', basis: 'abc123', text: 'fb / sl', at: '2026-01-01', von: 'Werkstatt' },
    { key: 'collision:fb:sl', state: 'seen', kind: 'collision', severity: 'critical' },             // a second note on the same finding
    { key: 'statics:boden', state: 'accepted', kind: 'statics', severity: 'critical' },              // accepted without a reason
    { key: 'x', state: 'done', kind: 'statics', severity: 'critical' },                              // no such state
    { key: 'y', state: 'seen', kind: 'weather', severity: 'critical' },                              // no such check
    { key: 'z', state: 'seen', kind: 'reach', severity: 'warning', basis: 'not a hash' },
    'nonsense'
  ]
  assert.deepEqual(cleanFindingNotes(notes), [
    { key: 'collision:fb:sl', state: 'accepted', kind: 'collision', severity: 'critical', reason: 'so gewollt', basis: 'abc123', text: 'fb / sl', at: '2026-01-01', von: 'Werkstatt' },
    { key: 'z', state: 'seen', kind: 'reach', severity: 'warning' }
  ])
  assert.equal(cleanFindingNotes([]), undefined)
  assert.equal(cleanFindingNotes('x'), undefined)
  const file = raw(carcass(), { findingNotes: notes })
  const loaded = validateProject(file)
  assert.equal(loaded.findingNotes.length, 2)
  const changes = describeLoadChanges(file, loaded)
  assert.ok(changes.some((c) => c.kind === 'unknown' && c.field.endsWith('.von')), 'the field the app does not know is named, and kept')
  assert.ok(changes.filter((c) => c.kind === 'removed' && c.field.startsWith('findingNotes')).length >= 4, JSON.stringify(changes.map((c) => [c.kind, c.field])))

  // a file whose notes are all usable: nothing is changed, and one line says what the file holds and what became of it
  const kept = [notes[0], notes[5]].map(({ von: _v, ...n }) => ({ ...n, reason: n.reason?.trim(), basis: n.basis === 'not a hash' ? undefined : n.basis }))
  const clean = raw(carcass(), { findingNotes: JSON.parse(JSON.stringify(kept)) })
  const again = validateProject(structuredClone(clean))
  assert.deepEqual(again.findingNotes, clean.findingNotes, 'kept as the file has them')
  const said = describeLoadChanges(clean, again)
  assert.deepEqual(said, [{ kind: 'retired', where: 'Projekt', field: 'findingNotes', before: { accepted: 1, seen: 1 } }])
  assert.ok(!said.some(isLoadChange), 'the line changes nothing: the project is not unsaved by it')
  assert.equal(formatLoadChange(said[0], 'de'), 'Projekt: 1 × „angenommen“ und 1 × „gesehen“ als Vermerke zu Befunden aus einer früheren Version – sie bleiben unverändert in der Datei und gelten nicht mehr: Jeder dieser Befunde ist offen. Ein angenommener Befund ist jetzt ein Eintrag in der Eintragsdatei; die Befundliste zeigt die Vermerke unter „Frühere Vermerke“ und übernimmt einen angenommenen als Eintrag')
  assert.match(formatLoadChange(said[0], 'en'), /^Projekt: 1 × "accepted" and 1 × "seen" as notes on findings from an earlier version – they stay in the file as they are and no longer apply/)
  // a project without notes loads as before
  assert.equal(validateProject(raw(carcass())).findingNotes, undefined)
  assert.deepEqual(describeLoadChanges(raw(carcass()), validateProject(raw(carcass()))), [])
})

test('the notes change no finding\'s state: every finding is open, and each note says what became of its finding', () => {
  const bare = project([...carcass(), shelf()])
  const p = { ...bare, findingNotes: [noteOn(bare, 'accepted', 'Nut wird vor Ort gefräst'), { key: 'statics:boden', state: 'seen', kind: 'statics', severity: 'critical' }] }
  // the list of the checks, and the list as the window shows it without an entries file: no state from a note
  assert.ok(checks(p).findings.every((f) => f.state === undefined))
  const shown = applyStates(checks(p), boardsById(p), { acceptances: null, seen: null })
  assert.ok(shown.findings.every((f) => f.state === 'open' && !f.acceptance && !f.changed))
  assert.deepEqual([shown.waiting, shown.unneeded], [[], []])

  // the old key named the two parts in the order the check found them; the finding has them in a fixed order now
  assert.equal(noteKeyNow('collision:sl:fb'), 'collision:fb:sl')
  assert.equal(noteKeyNow('collision:fb:sl'), 'collision:fb:sl')
  assert.equal(noteKeyNow('collision?:j1'), 'collision?:j1')
  assert.equal(noteKeyNow('statics:boden'), 'statics:boden')
  const [accepted, seen] = oldNotes(checks(p), p.findingNotes, boardsById(p))
  assert.equal(accepted.finding.key, 'collision:fb:sl', 'the finding it was written on is found')
  assert.equal(accepted.same, true)
  assert.deepEqual([seen.finding, seen.same, seen.unknown], [undefined, false, false], 'the statics give no such finding: gone')
  // the shelf moved since: still that pair of parts, no longer the finding that was accepted
  const moved = { ...p, assemblies: p.assemblies.map((a) => ({ ...a, boards: a.boards.map((b) => (b.id === 'fb' ? { ...b, position: { ...b.position, x: 6 } } : b)) })) }
  const [changed] = oldNotes(checks(moved), moved.findingNotes, boardsById(moved))
  assert.equal(changed.finding.key, 'collision:fb:sl')
  assert.equal(changed.same, false)
  // the statics are not worked out: whether the finding of the second note is still given is not known
  const [, waiting] = oldNotes(checks(p, { drillings: null, crossChecks: null, suggested: null }), p.findingNotes, boardsById(p))
  assert.deepEqual([waiting.finding, waiting.unknown], [undefined, true])
  assert.deepEqual(oldNotes(checks(bare), undefined, boardsById(bare)), [])
})

test('the store only takes a note away, in every workspace; no note is written and no empty list stays', () => {
  const store = () => useProjectStore.getState()
  const ui = () => useUIStore.getState()
  ui().setWorkspace('design')
  const bare = project([...carcass(), shelf()])
  store().loadProject(raw([...carcass(), shelf()], { findingNotes: [noteOn(bare, 'accepted', 'so gewollt'), { key: 'release', state: 'seen', kind: 'release', severity: 'info' }] }))
  assert.equal(isProjectDirty(store()), false, 'a file with old notes loads as saved')
  const before = store().project
  assert.equal(before.findingNotes.length, 2)
  // nothing but null does anything: a note is written nowhere any more
  store().setFindingNote('collision:sl:fb', { state: 'seen', kind: 'collision', severity: 'critical' })
  store().setFindingNote('statics:boden', { state: 'accepted', kind: 'statics', severity: 'critical', reason: 'so gewollt' })
  store().setFindingNote('statics:boden', null)
  assert.equal(store().project, before)
  // taken away, also in the assembly workspace: it changes no part and no output
  ui().setWorkspace('assembly')
  store().setFindingNote('collision:sl:fb', null)
  assert.deepEqual(store().project.findingNotes.map((n) => n.key), ['release'])
  assert.deepEqual(notesWithout(before.findingNotes, 'release').map((n) => n.key), ['collision:sl:fb'])
  store().setFindingNote('release', null)
  assert.equal(store().project.findingNotes, undefined, 'no empty list is left in the file')
  assert.equal('findingNotes' in store().project, false)
  ui().setWorkspace('design')
})

test('a script writes no note into the project file: accepted is an entry, seen is the window\'s; it takes a note away', async (t) => {
  const { mkdtemp, readFile, rm, writeFile } = await import('node:fs/promises')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  const { createHash } = await import('node:crypto')
  const { editProject } = await import('../../scripts/edit-project.mjs')
  const { projectFileContent } = await import('../../src/shared/projectFile.ts')
  const dir = await mkdtemp(join(tmpdir(), 'abrichten-notes-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const file = join(dir, 'Regal.abrichten.json')
  const bare = project([...carcass(), shelf()])
  const p = { ...bare, findingNotes: [noteOn(bare, 'accepted', 'so gewollt')], createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' }
  await writeFile(file, projectFileContent(p))
  const sha = async () => createHash('sha256').update(await readFile(file)).digest('hex')
  const before = await sha()
  const request = (key, note) => ({ expectedSha256: before, at: '2026-03-01T09:30:00.000Z', actions: [{ action: 'setFindingNote', args: [key, note] }] })
  const base = { kind: 'collision', severity: 'critical' }
  for (const lang of ['de', 'en']) {
    // accepted: a person decides, and the script is told where such an entry is written
    const refused = await editProject(file, request('collision:fb:sl', { ...base, state: 'accepted', reason: 'so gewollt' }), { lang, ignoreAppState: true })
    assert.equal(refused.ok, false)
    assert.equal(refused.error.code, 'rule')
    assert.match(refused.error.message, lang === 'de' ? /Person/ : /person/)
    assert.match(refused.error.message, /scripts\/edit-design\.mjs/)
    assert.match(refused.error.message, lang === 'de' ? /im Fenster nicht bestätigt/ : /not confirmed in the window/)
    // seen: the window's mark, kept in no file
    const seen = await editProject(file, request('collision:fb:sl', { ...base, state: 'seen' }), { lang, ignoreAppState: true })
    assert.equal(seen.ok, false)
    assert.equal(seen.error.code, 'rule')
    assert.match(seen.error.message, lang === 'de' ? /merkt sich das Fenster/ : /remembered by the window/)
    assert.equal(await sha(), before, 'a refused run leaves the file as it is')
  }
  // a note of an earlier version is taken away
  const removed = await editProject(file, request('collision:sl:fb', null), { ignoreAppState: true })
  assert.equal(removed.ok, true, JSON.stringify(removed.error))
  assert.equal('findingNotes' in JSON.parse(await readFile(file, 'utf8')), false)
})
