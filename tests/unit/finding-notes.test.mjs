// Guards where the person stands with a finding (utils/findingNotes.ts, decision 0211): a note — seen, or accepted with
// a reason — is kept in the project by the finding's key; it holds while the finding has the severity and the basis it
// was written on (its parts, its number, its step), whatever the language; a finding that changed is open again and
// says what was noted; a note whose finding is gone is resolved, unless its check was not worked out. A note changes
// no check and no severity: accepted leaves what needs attention, seen does not. And a key names what a finding is
// about, never its place in a list, so a note cannot move to another finding.
// Invented data: a shelf unit "Regal".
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
const { collectFindings, filterFindings, findingsPrintHtml } = await import('../../src/renderer/src/utils/findings.ts')
const { applyNotes, boardsById, cleanFindingNotes, findingBasis, needsAttention, noteFor, stateCounts, withNote } = await import('../../src/renderer/src/utils/findingNotes.ts')
const { validateProject } = await import('../../src/renderer/src/utils/validateProject.ts')
const { describeLoadChanges } = await import('../../src/renderer/src/utils/loadChanges.ts')
const { reachProblems } = await import('../../src/renderer/src/utils/drillingReach.ts')
const { translateFrom } = await import('../../src/renderer/src/services/contactText.ts')
const { useProjectStore } = await import('../../src/renderer/src/store/useProjectStore.ts')
const { useUIStore } = await import('../../src/renderer/src/store/useUIStore.ts')
const deWords = (await import('../../src/renderer/src/i18n/de.json', { with: { type: 'json' } })).default
const enWords = (await import('../../src/renderer/src/i18n/en.json', { with: { type: 'json' } })).default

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
const words = (lang = 'de') => ({ t: translateFrom(lang === 'de' ? deWords : enWords), lang, unit: 'mm', part: (id) => id })
const SOURCES = { statics: null, drillings: null, crossChecks: null }
/** The list with the project's notes laid over it */
const noted = (p, lang = 'de', sources = SOURCES) => applyNotes(collectFindings(p, words(lang), sources), p.findingNotes, boardsById(p))
const collision = (list) => list.findings.find((f) => f.kind === 'collision')
/** The project with a note on its collision, written on the finding as it is now */
function withCollisionNote(p, state, reason) {
  const f = collision(noted(p))
  return { ...p, findingNotes: withNote(p.findingNotes, f.key, noteFor(f, state, reason, boardsById(p), '2026-01-01T00:00:00.000Z')) }
}

test('seen is looked at and still to do; accepted with a reason no longer needs attention; the check stays as it is', () => {
  const p = project([...carcass(), shelf()])
  const open = collision(noted(p))
  assert.equal(open.state, 'open')
  assert.equal(open.value, 8, 'the depth of the overlap is the finding\'s number')
  assert.ok(needsAttention(open))

  const seen = collision(noted(withCollisionNote(p, 'seen')))
  assert.equal(seen.state, 'seen')
  assert.equal(seen.severity, 'critical', 'a note changes no severity')
  assert.ok(needsAttention(seen), 'seen is not done')

  const acceptedList = noted(withCollisionNote(p, 'accepted', 'Nut wird vor Ort gefräst'))
  const accepted = collision(acceptedList)
  assert.equal(accepted.state, 'accepted')
  assert.equal(accepted.note.reason, 'Nut wird vor Ort gefräst')
  assert.equal(accepted.severity, 'critical')
  assert.ok(!needsAttention(accepted))
  assert.equal(stateCounts(acceptedList.findings).accepted, 1)
  assert.deepEqual(filterFindings(acceptedList.findings, { states: ['accepted'] }).map((f) => f.key), [accepted.key])
  assert.ok(!filterFindings(acceptedList.findings, { states: ['open'] }).some((f) => f.key === accepted.key))
  // the print names the state and the reason next to the finding
  const html = findingsPrintHtml('Regal', acceptedList, acceptedList.findings, words())
  assert.match(html, /data-state="accepted">angenommen: Nut wird vor Ort gefräst</)
})

test('a note holds in the other language and after a rename; it ends when the finding changes', () => {
  const p = withCollisionNote(project([...carcass(), shelf()]), 'accepted', 'so gewollt')
  assert.equal(collision(noted(p, 'en')).state, 'accepted', 'the words are not what the note is written on')
  const renamed = { ...p, assemblies: p.assemblies.map((a) => ({ ...a, boards: a.boards.map((b) => (b.id === 'fb' ? { ...b, name: 'Fachboden', color: '#000000' } : b)) })) }
  assert.equal(collision(noted(renamed)).state, 'accepted', 'a name or a colour is not the part')

  // the shelf moved: it overlaps by 12 mm now. The acceptance was given for 8 mm
  const moved = { ...p, assemblies: p.assemblies.map((a) => ({ ...a, boards: a.boards.map((b) => (b.id === 'fb' ? { ...b, position: { ...b.position, x: 6 } } : b)) })) }
  const again = collision(noted(moved))
  assert.equal(again.state, 'open')
  assert.equal(again.changed.reason, 'so gewollt', 'what was noted before is said')
  assert.ok(needsAttention(again))
  // a note without a basis (written by hand) holds while the severity stays
  const loose = { ...moved, findingNotes: moved.findingNotes.map(({ basis: _b, ...n }) => n) }
  assert.equal(collision(noted(loose)).state, 'accepted')
  assert.equal(collision(noted({ ...loose, findingNotes: loose.findingNotes.map((n) => ({ ...n, severity: 'warning' })) })).state, 'open')
})

test('a note whose finding is gone is resolved; one whose check was not worked out waits', () => {
  const p = withCollisionNote(project([...carcass(), shelf()]), 'seen')
  const fixed = { ...p, assemblies: p.assemblies.map((a) => ({ ...a, boards: a.boards.filter((b) => b.id !== 'fb') })) }
  const list = noted(fixed)
  assert.deepEqual(list.resolved.map((n) => [n.kind, n.state]), [['collision', 'seen']])
  assert.match(list.resolved[0].text, /fb/, 'the words of the finding are kept for the record')
  assert.deepEqual(list.waiting, [])
  // a note on a statics finding while the statics are not worked out: not known whether it is resolved
  const statics = { ...fixed, findingNotes: [{ key: 'statics:boden', state: 'accepted', kind: 'statics', severity: 'critical', reason: 'wird verstärkt' }] }
  const pending = noted(statics, 'de', { drillings: null, crossChecks: null })
  assert.deepEqual(pending.waiting.map((n) => n.key), ['statics:boden'])
  assert.deepEqual(pending.resolved, [])
  assert.deepEqual(noted(statics).resolved.map((n) => n.key), ['statics:boden'], 'with no statics at all the caller says so, and the note is resolved')
})

test('a file\'s notes are cleaned and what is dropped is reported; unknown fields of a note are kept', () => {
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
  // a project without notes loads as before
  assert.equal(validateProject(raw(carcass())).findingNotes, undefined)
  assert.deepEqual(describeLoadChanges(raw(carcass()), validateProject(raw(carcass()))).filter((c) => c.field.startsWith('findingNotes')), [])
})

test('the store: a note is set, replaced and taken away in every workspace; the same note again changes nothing', () => {
  const store = () => useProjectStore.getState()
  const ui = () => useUIStore.getState()
  ui().setWorkspace('design')
  store().loadProject(raw([...carcass(), shelf()]))
  const f = collision(noted(store().project))
  const note = noteFor(f, 'accepted', 'so gewollt', boardsById(store().project), '')
  store().setFindingNote(f.key, note)
  assert.equal(collision(noted(store().project)).state, 'accepted')
  assert.ok(store().project.findingNotes[0].at, 'the store sets the time')
  const before = store().project
  store().setFindingNote(f.key, note)
  assert.equal(store().project, before, 'the same note again is no change')
  // accepted without a reason is refused, as a file with it would be
  store().setFindingNote(f.key, { ...note, reason: '   ' })
  assert.equal(store().project, before)
  // in the assembly workspace too: a note is about the checks' results, not the design
  ui().setWorkspace('assembly')
  store().setFindingNote(f.key, noteFor(f, 'seen', undefined, boardsById(store().project), ''))
  assert.equal(collision(noted(store().project)).state, 'seen')
  store().setFindingNote(f.key, null)
  assert.equal(store().project.findingNotes, undefined, 'no empty list is left in the file')
  ui().setWorkspace('design')
})

test('a key names what the finding is about, never its place in a list: a note cannot move to another finding', () => {
  // two units side by side, each with a screw the other's side is in the way of: two reach problems
  const side = (id, x) => board(id, 18, 720, 300, [x, 0, 0])
  const bottom = (id, x) => board(id, 564, 18, 300, [x, 0, 0])
  const screws = (a, b) => ({ id: `${a}~${b}`, type: 'screw', boardA: a, boardB: b, position: { x: 0, y: 0, z: 0 },
    fasteners: [{ id: 'f', type: 'wood_screw', diameter: 4, length: 40, quantity: 3, headType: 'countersunk', material: 'steel' }] })
  const boards = [side('s1', 0), bottom('b1', 18), side('s2', -118), bottom('b2', -682)]
  const steps = (first) => [{ id: 'st0', title: 'Wand', boardIds: first }, { id: 'st1', title: 'Rest', boardIds: boards.map((b) => b.id).filter((id) => !first.includes(id)) }]
  const p = (first, joints) => project(boards, { joints, assemblySteps: steps(first) })
  const reachOf = (q) => collectFindings(q, words(), { ...SOURCES, steps: { states: [], insertion: [], reach: reachProblems(q) } }).findings.filter((f) => f.kind === 'reach' && f.severity === 'critical')
  const both = p(['s1', 's2'], [screws('b1', 's1'), screws('b2', 's2')])
  const one = p(['s1', 's2'], [screws('b2', 's2')])
  const keysBoth = reachOf(both).map((f) => f.key)
  assert.equal(keysBoth.length, 2)
  assert.ok(keysBoth.every((k) => !/:\d+$/.test(k)), `no place in the list at the end of a key: ${keysBoth.join(' ')}`)
  // with the first problem gone, the second keeps its key
  const keysOne = reachOf(one).map((f) => f.key)
  assert.equal(keysOne.length, 1)
  assert.ok(keysBoth.includes(keysOne[0]))
  assert.equal(new Set(collectFindings(both, words(), SOURCES).findings.map((f) => f.key)).size, collectFindings(both, words(), SOURCES).findings.length, 'every key once')
  assert.equal(typeof findingBasis(reachOf(both)[0], boardsById(both)), 'string')
})

test('a script marks a finding as seen, never as accepted: a person decides that at the window (decision 0213)', async (t) => {
  const { mkdtemp, readFile, rm, writeFile } = await import('node:fs/promises')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  const { createHash } = await import('node:crypto')
  const { editProject } = await import('../../scripts/edit-project.mjs')
  const { projectFileContent } = await import('../../src/shared/projectFile.ts')
  const dir = await mkdtemp(join(tmpdir(), 'abrichten-notes-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const file = join(dir, 'Regal.abrichten.json')
  const p = { ...project([...carcass(), shelf()]), createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' }
  await writeFile(file, projectFileContent(p))
  const sha = async () => createHash('sha256').update(await readFile(file)).digest('hex')
  const before = await sha()
  const f = collision(noted(p))
  const request = (note) => ({ expectedSha256: before, at: '2026-03-01T09:30:00.000Z', actions: [{ action: 'setFindingNote', args: [f.key, note] }] })
  const base = { kind: f.kind, severity: f.severity }
  for (const lang of ['de', 'en']) {
    const refused = await editProject(file, request({ ...base, state: 'accepted', reason: 'so gewollt' }), { lang, ignoreAppState: true })
    assert.equal(refused.ok, false)
    assert.equal(refused.error.code, 'rule')
    assert.match(refused.error.message, lang === 'de' ? /Person/ : /person/)
    assert.equal(await sha(), before, 'a refused run leaves the file as it is')
  }
  const seen = await editProject(file, request({ ...base, state: 'seen' }), { ignoreAppState: true })
  assert.equal(seen.ok, true, JSON.stringify(seen.error))
  const written = JSON.parse(await readFile(file, 'utf8'))
  assert.deepEqual(written.findingNotes.map((n) => [n.key, n.state]), [[f.key, 'seen']])
})
