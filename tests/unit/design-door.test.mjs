// An entry says through which door it came (decision 0194): the window, or a script. The code path that writes says
// it, never the caller, so a script cannot write an entry that reads as if a person had typed it in the window.
// Known answers, on an invented shelf unit "Musterregal":
//  - a script write is marked as entered by a script, whoever the request says writes: in every stamp it leaves
//    (`via`), and on the entry (`entered`); a decided one reads "entered by a script, not confirmed in the window";
//  - a window write reads as the window's; a file written before the door was recorded reads "not known", never
//    "window", and so does an entry changed by something that did not record its door;
//  - a person confirms an entry in the window (confirmInWindow): that clears the mark; a script cannot, whoever it
//    says it is; it is not "checked against the model" (confirm, `checked`), which stays what it was;
//  - the confirmation covers the entry as it stood: a script that changes it since brings the mark back; a check
//    against the model does not; an edit in the window is no confirmation;
//  - the views say it: the view an AI gets, the decisions log, the script's own result; without provenance too.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const { editDesign } = await import('../../scripts/edit-design.mjs')
const { translator } = await import('../../scripts/lib/app.mjs')
const { projectFileContent } = await import('../../src/shared/projectFile.ts')
const { DESIGN_FORMAT } = await import('../../src/shared/designFile.ts')
const { validateProject } = await import('../../src/renderer/src/utils/validateProject.ts')
const model = await import('../../src/renderer/src/design/designModel.ts')
const { modelIndex } = await import('../../src/renderer/src/design/designRefs.ts')
const { designReport } = await import('../../src/renderer/src/design/designChecks.ts')
const { doorText, refusalText } = await import('../../src/renderer/src/design/designText.ts')
const { designView, designViewText } = await import('../../src/renderer/src/design/designView.ts')
const { decisionsLogMarkdown } = await import('../../src/renderer/src/design/decisionsLog.ts')

const de = await translator('de')
const en = await translator('en')
const NAME = 'Musterregal.abrichten.entwurf.json'
const board = (id, name, [x, y, z], [w, h, d], partNo) => ({
  id, name, width: w, height: h, depth: d, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex', color: '#d2b48c', role: 'carcass', partNo
})
const shelf = () => validateProject({
  id: 'musterregal', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  assemblies: [{ id: 'regal', name: 'Regal', visible: true, joints: [], boards: [
    board('sl', 'Seite links', [0, 0, 0], [18, 700, 300], 1),
    board('fb', 'Fachboden', [18, 350, 0], [564, 19, 280], 2)
  ] }]
})
const project = shelf()
const words = (t = de, lang = 'de') => ({ t, lang, unit: project.displayUnit, index: modelIndex(project) })
/** The two doors as the code paths name them (designSync applyInWindow, scripts/edit-design.mjs), and none */
const atWindow = (extra = {}) => ({ project, at: '2026-03-05', agent: 'person', by: 'Planerin', via: 'window', ...extra })
const byScript = (extra = {}) => ({ project, at: '2026-03-02', agent: 'person', by: 'Planerin', via: 'script', ...extra })
const apply = (design, action, args, ctx) => model.applyDesignAction(design, action, args, ctx).design
const refused = (design, action, args, ctx) => { try { apply(design, action, args, ctx); return 'applied' } catch (e) { return e.code } }
const door = (design, id = 'E1') => model.entryDoor(design.entries.find((e) => e.id === id))
const codes = (design, id = 'E1') => designReport(design, project).byId.get(id).reasons.map((r) => r.code)
const decided = { kind: 'decision', statement: 'Fachboden 19 mm', reason: 'Bücher sind schwer.', wording: 'Lieber einen Millimeter mehr.', status: 'decided', links: [{ kind: 'part', id: 'fb' }] }
/** One decision a script entered in a person's name, with her wording */
const scripted = () => apply(model.emptyDesign(project.id), 'addEntry', [decided], byScript())

test('a script write is marked as entered by a script, whoever the request says writes', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'abrichten-door-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const file = join(dir, 'Musterregal.abrichten.json')
  const entriesFile = join(dir, NAME)
  await writeFile(file, projectFileContent(project))
  const request = (expectedSha256, actions, extra = {}) => ({ expectedSha256, agent: 'person', by: 'Planerin', at: '2026-03-02', actions, ...extra })
  const r = await editDesign(file, request(null, [{ action: 'addEntry', args: [decided] }, { action: 'addEntry', args: [{ kind: 'decision', statement: 'Seite 18 mm', links: [{ kind: 'part', id: 'sl' }] }] }]))
  assert.equal(r.ok, true, JSON.stringify(r.error))
  const [e1, e2] = JSON.parse(await readFile(entriesFile, 'utf8')).entries
  // the request said "person", with her name and wording: wanted, and kept — but every stamp names the door
  assert.deepEqual(e1.provenance, { at: '2026-03-02', by: 'Planerin', agent: 'person', via: 'script' })
  assert.deepEqual(e1.history, [{ status: 'decided', at: '2026-03-02', by: 'Planerin', agent: 'person', via: 'script' }])
  assert.deepEqual({ ...e1.entered, seen: undefined }, { at: '2026-03-02', by: 'Planerin', agent: 'person', via: 'script', seen: undefined })
  assert.match(e1.entered.seen, /^[0-9a-f]{14}$/, 'a fingerprint of what the entry says, no value')
  assert.equal(e1.wording, 'Lieber einen Millimeter mehr.')
  // the script's own result says so: the same marks as the window
  assert.deepEqual(r.entries.map((e) => [e.id, e.status, e.door]), [['E1', 'decided', 'script'], ['E2', 'proposed', 'script']])
  assert.deepEqual(r.entries[0].reasons.filter((x) => x.code === 'viaScript'), [{ kind: 'uncertain', code: 'viaScript', text: 'per Skript eingetragen, im Fenster nicht bestätigt' }])
  assert.ok(r.entries[0].notOk.includes('uncertain'), 'a decision a script entered is not OK yet')
  assert.ok(!r.entries[1].reasons.some((x) => x.code === 'viaScript'), 'a proposal is no decision: its door is said, not counted')
  assert.equal(e2.entered.via, 'script')

  // the request cannot say otherwise, in any place
  const before = await readFile(entriesFile)
  const say = async (actions, extra) => (await editDesign(file, request(r.sha256After, actions, extra))).error
  assert.equal((await say([{ action: 'confirm', args: ['E1'] }], { via: 'window' })).code, 'invalid-request')
  for (const given of [{ entered: { via: 'window' } }, { confirmedInWindow: { agent: 'person', via: 'window' } }, { provenance: { via: 'window' } }]) {
    const error = await say([{ action: 'addEntry', args: [{ kind: 'decision', statement: 'x', ...given }] }])
    assert.equal(error.code, 'rule', JSON.stringify(given))
    assert.match(error.message, /setzt die App selbst; es wird nicht mitgegeben\.$/)
  }
  assert.equal((await say([{ action: 'updateEntry', args: ['E1', { provenance: { by: 'Planerin', via: 'window' } }] }])).message, '„provenance.via“ setzt die App selbst; es wird nicht mitgegeben.')
  // and a script cannot confirm in the window, whoever it says it is
  const confirm = await say([{ action: 'confirmInWindow', args: ['E1'] }])
  assert.deepEqual([confirm.code, confirm.message], ['rule', 'Bestätigt wird nur im Fenster, von einer Person; ein Skript kann das nicht (E1).'])
  assert.deepEqual(await readFile(entriesFile), before, 'refused: the file is byte-identical')
})

test('a window write reads as the window\'s; an old file, and a write that names no door, read "not known", never "window"', () => {
  const written = apply(model.emptyDesign(project.id), 'addEntry', [decided], atWindow())
  assert.equal(door(written), 'window')
  assert.deepEqual([written.entries[0].provenance.via, written.entries[0].history[0].via, written.entries[0].entered.via], ['window', 'window', 'window'])
  assert.ok(!codes(written).includes('viaScript'))
  assert.equal(doorText('window', written.entries[0], de), 'Im Fenster eingetragen')

  // written before the door was recorded: valid as it is, and not known
  const old = { format: DESIGN_FORMAT, version: 1, entries: [{ id: 'E1', kind: 'decision', statement: 'Fachboden 19 mm', status: 'decided',
    provenance: { by: 'Planerin', agent: 'person', at: '2026-01-10' }, history: [{ status: 'decided', by: 'Planerin', agent: 'person', at: '2026-01-10' }] }] }
  const reading = model.readDesign(old)
  assert.deepEqual([reading.problems, reading.unknown], [[], []])
  assert.equal(door(reading.design), 'unknown')
  assert.equal(doorText('unknown', reading.design.entries[0], de), 'Nicht bekannt, ob im Fenster oder per Skript eingetragen')
  assert.equal(doorText('unknown', reading.design.entries[0], en), 'Not known whether entered in the window or by a script')
  assert.ok(!codes(reading.design).includes('viaScript'), 'not known is said, it is not a mark of its own')
  // changed in the window, it is still not known where it came from: an edit is no confirmation
  const edited = apply(reading.design, 'updateEntry', ['E1', { reason: 'Bücher sind schwer.' }], atWindow())
  assert.equal(door(edited), 'unknown')
  assert.equal(edited.entries[0].entered, undefined)
  // a write that names no door records none
  const noDoor = apply(model.emptyDesign(project.id), 'addEntry', [decided], { project, at: '2026-03-02', agent: 'person' })
  assert.deepEqual([door(noDoor), noDoor.entries[0].entered, noDoor.entries[0].provenance], ['unknown', undefined, { at: '2026-03-02', agent: 'person' }])
  // a door the file names wrongly is a problem of the file, never a guess
  assert.deepEqual(model.readDesign({ ...old, entries: [{ ...old.entries[0], entered: { via: 'fenster' } }] }).problems, [{ code: 'value', where: 'E1.entered', field: 'via', value: 'fenster' }])
})

test('confirming in the window clears the mark; only a person at the window can, and it is not the check against the model', () => {
  const design = scripted()
  assert.equal(door(design), 'script')
  assert.deepEqual(codes(design), ['neverChecked', 'viaScript'])
  // not through a script, not by an AI, not without a door
  assert.equal(refused(design, 'confirmInWindow', ['E1'], byScript()), 'confirmInWindowOnly')
  assert.equal(refused(design, 'confirmInWindow', ['E1'], atWindow({ agent: 'ai' })), 'confirmInWindowOnly')
  assert.equal(refused(design, 'confirmInWindow', ['E1'], { project, at: '2026-03-05', agent: 'person' }), 'confirmInWindowOnly')
  assert.equal(refusalText({ code: 'confirmInWindowOnly', params: { id: 'E1' } }, en), 'Only a person confirms, and only in the window; a script cannot (E1).')

  const confirmed = apply(design, 'confirmInWindow', ['E1'], atWindow())
  const e = confirmed.entries[0]
  assert.equal(door(confirmed), 'confirmed')
  assert.deepEqual(e.confirmedInWindow, { at: '2026-03-05', by: 'Planerin', agent: 'person', via: 'window', seen: model.entryStanding(e) })
  assert.equal(e.entered.via, 'script', 'that a script entered it stays written')
  assert.deepEqual(codes(confirmed), ['neverChecked'], 'the mark is gone; it is still not checked against the model')
  assert.equal(e.checked, undefined, 'confirmed in the window is not "checked against the model"')
  assert.equal(doorText('confirmed', e, de), 'Per Skript eingetragen, im Fenster bestätigt am 2026-03-05')
  assert.equal(refused(confirmed, 'confirmInWindow', ['E1'], atWindow()), 'noChange')
  // the check against the model stays its own: it clears "never checked" and leaves the door alone
  const checked = apply(design, 'confirm', ['E1'], atWindow())
  assert.deepEqual([door(checked), codes(checked)], ['script', ['viaScript']])

  // an entry the window wrote needs no confirmation; one whose door is not known can get one
  const mine = apply(model.emptyDesign(project.id), 'addEntry', [decided], atWindow())
  assert.equal(refused(mine, 'confirmInWindow', ['E1'], atWindow()), 'noChange')
  const old = { ...mine, entries: [{ id: 'E1', kind: 'decision', statement: 'Fachboden 19 mm', status: 'decided' }] }
  const known = apply(old, 'confirmInWindow', ['E1'], atWindow())
  assert.equal(door(known), 'confirmed')
  assert.equal(doorText('confirmed', known.entries[0], de), 'Im Fenster bestätigt am 2026-03-05')
  // a superseded entry is not changed again
  let two = apply(design, 'addEntry', [{ kind: 'decision', statement: 'Fachboden 22 mm' }], byScript())
  two = apply(two, 'supersede', ['E2', 'E1'], byScript())
  assert.equal(refused(two, 'confirmInWindow', ['E1'], atWindow()), 'superseded')
})

test('the confirmation covers the entry as it stood: a script that changes it brings the mark back', () => {
  const confirmed = apply(scripted(), 'confirmInWindow', ['E1'], atWindow())
  // a script changes what it says, how it stands, or what it points at: entered by a script again
  for (const [action, args] of [
    ['updateEntry', ['E1', { statement: 'Fachboden 22 mm' }]], ['updateEntry', ['E1', { wording: 'Mach 22.' }]], ['setStatus', ['E1', 'inModel']],
    ['link', ['E1', { kind: 'part', id: 'sl' }]], ['unlink', ['E1', 'part', 'fb']]
  ]) {
    const after = apply(confirmed, action, args, byScript({ at: '2026-03-06' }))
    assert.equal(door(after), 'script', action)
    assert.equal(after.entries[0].confirmedInWindow, undefined, `${action}: the confirmation no longer holds`)
    assert.deepEqual({ ...after.entries[0].entered, seen: undefined }, { at: '2026-03-06', by: 'Planerin', agent: 'person', via: 'script', seen: undefined })
  }
  // a script that checks it against the model, or marks it to check, changes nothing it says: still confirmed
  const checked = apply(confirmed, 'confirm', ['E1'], byScript({ agent: 'ai', by: undefined }))
  assert.equal(door(checked), 'confirmed')
  assert.deepEqual(checked.entries[0].checked, { at: '2026-03-02', agent: 'ai', via: 'script' }, 'who checked, and through which door')
  assert.equal(door(apply(confirmed, 'markToCheck', ['E1', 'Maß prüfen'], byScript())), 'confirmed')
  // changed in the window by the person, it is the window's
  const mine = apply(confirmed, 'updateEntry', ['E1', { statement: 'Fachboden 20 mm' }], atWindow({ at: '2026-03-07' }))
  assert.deepEqual([door(mine), mine.entries[0].entered.via, mine.entries[0].entered.at], ['window', 'window', '2026-03-07'])
  // … but an edit in the window of an entry a script entered is no confirmation
  const edited = apply(scripted(), 'updateEntry', ['E1', { statement: 'Fachboden 20 mm' }], atWindow())
  assert.equal(door(edited), 'script')
  // a script that changes an entry the window wrote: entered by a script
  const windows = apply(model.emptyDesign(project.id), 'addEntry', [decided], atWindow())
  assert.equal(door(apply(windows, 'updateEntry', ['E1', { reason: 'Anders.' }], byScript())), 'script')
  // the same goes for a relation, and for the entry that supersedes
  let two = apply(windows, 'addEntry', [{ kind: 'decision', statement: 'Fachboden 22 mm' }], atWindow())
  assert.equal(door(apply(two, 'relate', ['E2', 'dependsOn', 'E1'], byScript()), 'E2'), 'script')
  two = apply(two, 'supersede', ['E2', 'E1', 'nachgerechnet'], byScript())
  assert.deepEqual([door(two, 'E2'), two.entries[0].history.at(-1).via], ['script', 'script'])

  // changed by something that did not record its door (an older build, a hand): not known, never the window's
  const by = (design) => ({ ...design, entries: design.entries.map((e) => ({ ...e, statement: 'Fachboden 12 mm' })) })
  assert.equal(door(by(windows)), 'unknown')
  assert.equal(door(by(confirmed)), 'unknown')
  assert.equal(door(by(scripted())), 'unknown')
})

test('a patch of the provenance keeps the door as recorded; a bundle\'s release names its door', () => {
  const design = scripted()
  const patched = apply(design, 'updateEntry', ['E1', { provenance: { source: 'Notizblatt', by: 'Planerin', agent: 'person', via: 'script' } }], atWindow())
  assert.deepEqual(patched.entries[0].provenance, { source: 'Notizblatt', by: 'Planerin', agent: 'person', via: 'script' })
  assert.equal(refused(design, 'updateEntry', ['E1', { provenance: { source: 'Notizblatt', via: 'window' } }], atWindow()), 'notGiven')
  // left out or removed, it stays
  assert.deepEqual(apply(design, 'updateEntry', ['E1', { provenance: { source: 'Notizblatt' } }], atWindow()).entries[0].provenance, { source: 'Notizblatt', via: 'script' })
  assert.deepEqual(apply(design, 'updateEntry', ['E1', { provenance: null }], atWindow()).entries[0].provenance, { via: 'script' })
  // an entry without a door gets none from a patch
  const old = apply(model.emptyDesign(project.id), 'addEntry', [decided], { project, at: '2026-03-02', agent: 'person' })
  assert.equal(refused(old, 'updateEntry', ['E1', { provenance: { via: 'window' } }], atWindow()), 'notGiven')

  let bundled = apply(design, 'addBundle', [{ title: 'Böden', entries: ['E1'] }], byScript())
  bundled = apply(bundled, 'releaseBundle', ['B1'], byScript())
  assert.deepEqual(bundled.bundles[0].released, { at: '2026-03-02', by: 'Planerin', agent: 'person', via: 'script' })
  assert.deepEqual(model.readDesign(JSON.parse(JSON.stringify(bundled))).problems, [])
})

test('the views say it: what an AI gets, the decisions log, also without provenance', () => {
  // E1 a script entered in a person's name; E2 the same, confirmed in the window; E3 the window's; E4 an AI's, by a script
  let design = scripted()
  design = apply(design, 'addEntry', [{ kind: 'decision', statement: 'Seite 18 mm', status: 'decided', links: [{ kind: 'part', id: 'sl' }] }], byScript())
  design = apply(design, 'confirmInWindow', ['E2'], atWindow())
  design = apply(design, 'addEntry', [{ kind: 'decision', statement: 'Kanten gefast', status: 'decided', relations: [{ kind: 'concerns', to: 'E1' }] }], atWindow())
  design = apply(design, 'addEntry', [{ kind: 'decision', statement: 'Rückwand entfällt', status: 'decided', relations: [{ kind: 'concerns', to: 'E1' }] }], byScript({ agent: 'ai', by: undefined }))
  // E5 from a file written before the door was recorded
  design = { ...design, entries: [...design.entries, { id: 'E5', kind: 'decision', statement: 'Sockel 60 mm', status: 'decided', relations: [{ kind: 'concerns', to: 'E1' }], history: [{ status: 'decided', agent: 'person' }] }] }
  assert.deepEqual(design.entries.map((e) => model.entryDoor(e)), ['script', 'confirmed', 'window', 'script', 'unknown'])

  const view = designView(design, project, { partIds: ['sl'] }, de, 'de')
  assert.deepEqual(view.inForce.entries.map((e) => [e.id, e.note]), [
    ['E1', 'per Skript eingetragen, im Fenster nicht bestätigt'], ['E2', undefined], ['E3', undefined],
    ['E4', 'von einer KI entschieden, nicht von einer Person'], ['E5', undefined]
  ])
  assert.equal(view.inForce.unknownDoor, 1)
  const text = designViewText(view, de, NAME)
  assert.match(text, /\n- E1 \[Entscheidung, entschieden\] Fachboden 19 mm – Grund: Bücher sind schwer\. \(per Skript eingetragen, im Fenster nicht bestätigt\)\n/)
  assert.match(text, /\nBei 1 der geltenden Einträge ist nicht bekannt, ob sie im Fenster oder per Skript eingetragen wurden\.\n/)
  // the entry around the selection carries the mark among what is not OK yet — none, once confirmed
  assert.deepEqual(view.entries.map((e) => [e.id, e.notOk.filter((n) => n.includes('Skript'))]), [['E2', []]])
  assert.ok(designView(design, project, { partIds: ['fb'] }, de, 'de').entries[0].notOk.includes('unsicher: per Skript eingetragen, im Fenster nicht bestätigt'))

  const log = decisionsLogMarkdown(design, words(), { provenance: true, name: NAME })
  const block = (id) => { const end = log.indexOf(`## E${Number(id.slice(1)) + 1} `); return log.slice(log.indexOf(`## ${id} `), end < 0 ? undefined : end) }
  assert.match(block('E1'), /- Entschieden: von Planerin \(Person\) am 2026-03-02, per Skript\n- Eingetragen: von Planerin \(Person\) am 2026-03-02, per Skript\n- Per Skript eingetragen, im Fenster nicht bestätigt\n/)
  assert.match(block('E1'), /unsicher: per Skript eingetragen, im Fenster nicht bestätigt/)
  assert.match(block('E2'), /- Per Skript eingetragen, im Fenster bestätigt am 2026-03-05\n/)
  assert.doesNotMatch(block('E2'), /nicht bestätigt/)
  assert.match(block('E3'), /- Entschieden: von Planerin \(Person\) am 2026-03-05, im Fenster\n- Eingetragen: von Planerin \(Person\) am 2026-03-05, im Fenster\n- Im Fenster eingetragen\n/)
  assert.match(block('E4'), /- Entschieden: KI am 2026-03-02, per Skript\n- Eingetragen: KI am 2026-03-02, per Skript\n- Per Skript eingetragen, im Fenster nicht bestätigt\n/)
  assert.match(block('E5'), /- Entschieden: Person\n- Nicht bekannt, ob im Fenster oder per Skript eingetragen\n/)

  // without provenance every entry keeps its door: names and times go, the marks stay
  const bare = model.withoutProvenance(design)
  assert.deepEqual(bare.entries.map((e) => model.entryDoor(e)), ['script', 'confirmed', 'window', 'script', 'unknown'])
  assert.deepEqual(bare.entries[1].confirmedInWindow, { agent: 'person', via: 'window', seen: model.entryStanding(bare.entries[1]) })
  assert.deepEqual(bare.entries[0].entered, { agent: 'person', via: 'script', seen: model.entryStanding(bare.entries[0]) })
  assert.deepEqual(model.readDesign(JSON.parse(JSON.stringify(bare))).problems, [])
  const plain = decisionsLogMarkdown(design, words(), { provenance: false, name: NAME })
  assert.match(plain, /\*\*Fachboden 19 mm\*\*\n\n- Grund: Bücher sind schwer\.\n- Entschieden: Person, per Skript\n- Eingetragen: Person, per Skript\n- Per Skript eingetragen, im Fenster nicht bestätigt\n/)
  assert.match(plain, /- Per Skript eingetragen, im Fenster bestätigt\n/)
  assert.doesNotMatch(plain, /Planerin|2026-03/)
})

test('the door is said by the code path: the window says "window", the script says "script", and no request field does', async () => {
  const sync = await readFile(new URL('../../src/renderer/src/design/designSync.ts', import.meta.url), 'utf8')
  const script = await readFile(new URL('../../scripts/edit-design.mjs', import.meta.url), 'utf8')
  // one context for every action of a write from the window (also the two of an accepted finding, decision 0233)
  // (since spec 11 the context is made by one function, which takes who writes from the code path that calls — a person,
  // or the assistant — and the door from nobody: decision 0342; a write and a dry run apply through the same lines)
  assert.match(sync, /const windowContext = \(agent: Agent\): DesignContext => \(\{[^}]*\bvia: 'window' \}\)/, 'the window names its door where it builds the context')
  assert.match(sync, /const ctx = windowContext\(agent\)\s*plan\(\(action, args\) => \{\s*const out = applyDesignAction\(next, action, args, ctx\)/, 'and applies an action with it')
  assert.equal(sync.match(/\bvia:/g).length, 1)
  assert.equal(sync.match(/applyDesignAction\(/g).length, 1, 'and applies actions in that one place')
  assert.equal(sync.match(/windowContext\(/g).length, 1, 'with that one context')
  assert.match(script, /const ctx = \{.*\bvia: 'script' \}/, 'the script names its door where it builds the context')
  assert.equal(script.match(/\bvia: '/g).length, 1, 'and nowhere takes one from a request')
  // (the language the texts of new entries are in, decision 0423, is a request's to say: it is no door)
  assert.match(script, /\['expectedSha256', 'agent', 'by', 'at', 'payloadKg', 'writtenIn', 'actions'\]/, 'the request\'s fields: no door among them')
})
