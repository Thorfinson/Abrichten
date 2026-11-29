// A finding of the checks is accepted by an entry of the design module (decision 0233). The four states of a finding
// are four kinds of thing: accepted is a decision in force that gives its reason and points at the finding by its key,
// in the entries file; resolved is derived (the checks no longer give the finding); seen is a mark of the window;
// open is nothing kept anywhere. Known answers, on an invented shelf unit "Regal" whose shelf reaches into its side:
//  - an entry points at a finding by its key, only at one the checks give now, and keeps the finding's mark: no value;
//  - a decision in force with its reason accepts the finding: the list names the entry and the reason and no longer
//    counts it; a proposal, an entry without a reason, another kind and a superseded entry accept nothing;
//  - the acceptance is for the finding as it was: one that changed is open again and its entry is to check; a script
//    that takes the mark again does not keep a person's door;
//  - a finding that is gone needs no entry any more, said at the entry as a pointer at a missing id is; a finding whose
//    check was not worked out is not known, never gone;
//  - seen holds while the finding is the one looked at, and comes after accepted;
//  - two findings told apart by a count carry no pointer (the keys themselves: finding-keys.test.mjs);
//  - from a script the acceptance is an entry written with scripts/edit-design.mjs, which reads "entered by a script,
//    not confirmed in the window" until a person confirms it.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile, access } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { app, translator } from '../../scripts/lib/app.mjs'

const mem = new Map([['abrichten-welcomed', '1']])
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) }
})

const { collectFindings, findingsPrintHtml, withDesignFindings } = await app('renderer/src/utils/findings.ts')
const { applyStates, boardsById, findingMark, findingsNow, needsAttention, stateCounts } = await app('renderer/src/utils/findingStates.ts')
const { validateProject } = await app('renderer/src/utils/validateProject.ts')
const model = await app('renderer/src/design/designModel.ts')
const { designReport, filterEntries } = await app('renderer/src/design/designChecks.ts')
const { modelIndex } = await app('renderer/src/design/designRefs.ts')
const { linkTitle } = await app('renderer/src/design/designText.ts')
const { designFindingsOf, findingAcceptancesOf } = await app('renderer/src/components/findings/designFindingList.ts')
const { useSeenFindings, seenOf } = await app('renderer/src/components/findings/seenFindings.ts')
const { projectFileContent } = await app('shared/projectFile.ts')
const { editDesign } = await import('../../scripts/edit-design.mjs')
const de = await translator('de')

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
const project = (boards, extra = {}) => validateProject({
  id: 'regal', name: 'Regal', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  assemblies: [{ id: 'a', name: 'Regal', visible: true, boards, joints: extra.joints ?? [] }], ...extra
})
const words = { t: de, lang: 'de', unit: 'mm', part: (id) => id }
/** Every check that costs a run named as not there, and the put-in check as asked: the list is whole */
const SOURCES = { statics: null, drillings: null, crossChecks: null, suggested: null }
const KEY = 'collision:fb:sl'

/** The list of the checks without the entries, and what it says about its findings by key */
const checks = (p, sources = SOURCES) => collectFindings(p, words, { ...sources, design: null })
const now = (p, sources = SOURCES) => findingsNow(checks(p, sources), p)
const collision = (list) => list.findings.find((f) => f.kind === 'collision')
/** An action as the window applies it, against the findings as they are */
const atWindow = (p, extra = {}) => ({ project: p, at: '2026-03-02', agent: 'person', by: 'Planerin', via: 'window', findings: now(p), ...extra })
const byScript = (p, extra = {}) => ({ ...atWindow(p), at: '2026-03-03', via: 'script', ...extra })
const apply = (design, action, args, ctx) => model.applyDesignAction(design, action, args, ctx)
const refusal = (fn) => { try { fn() } catch (e) { if (e instanceof model.DesignRefusal) return e.code; throw e } return null }
const pointer = { kind: 'finding', id: KEY }
/** A finding accepted as the window does it: a decision that stands as the model is, checked against the finding */
function accepted(p, reason = 'Nut wird vor Ort gefräst') {
  const added = apply(model.emptyDesign(p.id), 'addEntry', [{ kind: 'decision', status: 'inModel', statement: 'Befund angenommen, bleibt wie er ist: Kollisionen', reason, links: [pointer] }], atWindow(p))
  return apply(added.design, 'confirm', [added.returned], atWindow(p)).design
}
/** The list as the window shows it: the entries read against the findings of the other checks, then laid over them */
function listOf(p, design, { seen = null, sources = SOURCES } = {}) {
  const base = checks(p, sources)
  const n = findingsNow(base, p)
  const report = design ? designReport(design, p, n) : null
  const w = { t: de, lang: 'de', unit: 'mm', index: modelIndex(p, n) }
  return applyStates(withDesignFindings(base, report ? designFindingsOf(report, w) : null), boardsById(p), { acceptances: report ? findingAcceptancesOf(report) : null, seen })
}
const edit = (p, id, patch) => ({ ...p, assemblies: p.assemblies.map((a) => ({ ...a, boards: a.boards.map((b) => (b.id === id ? { ...b, ...patch } : b)) })) })

test('an entry points at a finding by its key, only at one the checks give now, and keeps its mark: no value', () => {
  const p = project([...carcass(), shelf()])
  const f = collision(checks(p))
  assert.equal(f.key, KEY)
  assert.ok(model.LINK_KINDS.includes('finding'))
  const { design, returned } = apply(model.emptyDesign(p.id), 'addEntry', [{ kind: 'decision', statement: 'Fachboden greift in die Seite', links: [pointer] }], atWindow(p))
  assert.equal(returned, 'E1')
  const link = design.entries[0].links[0]
  assert.deepEqual(link, { kind: 'finding', id: KEY, seen: { self: findingMark(f, boardsById(p)) } })
  assert.match(link.seen.self, /^[0-9a-f]{14}$/)
  // the file reads as an entries file, and holds nothing of what the finding says
  assert.deepEqual(model.readDesign(JSON.parse(JSON.stringify(design))).problems, [])
  assert.ok(!JSON.stringify(design).includes(f.text) && !/8 ?mm/.test(JSON.stringify(design)))
  // shown in the finding's own words, read from the list
  assert.equal(linkTitle(link, { t: de, lang: 'de', unit: 'mm', index: modelIndex(p, now(p)) }), `Befund: ${f.text}`)

  const add = (links, ctx = atWindow(p)) => refusal(() => apply(model.emptyDesign(p.id), 'addEntry', [{ kind: 'decision', statement: 'x', links }], ctx))
  assert.equal(add([{ kind: 'finding', id: 'collision:sl:sr' }]), 'findingMissing', 'a finding the checks do not give')
  assert.equal(add([pointer], atWindow(p, { findings: null })), 'findingsNotRead', 'no list handed in: nothing to write against')
  assert.equal(add([pointer], atWindow(p, { findings: now(project(carcass())) })), 'findingsNotRead', 'a list of another version of the model says nothing')
  // the statics were not worked out: whether the finding is there is not known
  assert.equal(add([{ kind: 'finding', id: 'statics:boden' }], atWindow(p, { findings: now(p, { drillings: null, crossChecks: null, suggested: null }) })), 'findingNotKnown')
  assert.equal(add([{ kind: 'finding', id: 'statics:boden' }]), 'findingMissing', 'worked out, or said to be not there: no such finding')
  assert.equal(add([{ kind: 'finding', id: 'design:E1' }]), 'findingOfEntry', 'an entry\'s own state is no finding of a check')
  assert.equal(add([{ ...pointer, field: 'width' }]), 'invalid', 'a field is a part\'s')
  assert.equal(add([{ ...pointer, seen: { self: '00' } }]), 'seenGiven', 'the mark is the app\'s to take')
  // the action "link" asks the same
  assert.equal(refusal(() => apply(design, 'link', ['E1', { kind: 'finding', id: 'collision:sl:sr' }], atWindow(p))), 'findingMissing')
  // two findings of one key, told apart by a count: neither carries a pointer
  const twice = { findings: [{ ...f, byPlace: true }, { ...f, key: `${KEY}#2`, byPlace: true }], pending: [], absent: [] }
  for (const id of [KEY, `${KEY}#2`]) assert.equal(add([{ kind: 'finding', id }], atWindow(p, { findings: findingsNow(twice, p) })), 'findingByPlace')
})

test('a decision in force with its reason accepts the finding: the list names the entry and the reason and no longer counts it', () => {
  const p = project([...carcass(), shelf()])
  const open = collision(listOf(p, null))
  assert.equal(open.state, 'open')
  assert.ok(needsAttention(open))

  const design = accepted(p)
  const list = listOf(p, design)
  const f = collision(list)
  assert.equal(f.state, 'accepted')
  assert.deepEqual(f.acceptance, { key: KEY, entryId: 'E1', reason: 'Nut wird vor Ort gefräst', mark: findingMark(f, boardsById(p)) })
  assert.equal(f.severity, 'critical', 'the check and its severity stay as they are')
  assert.ok(!needsAttention(f))
  assert.equal(stateCounts(list.findings).accepted, 1)
  // the entry itself is OK: a person wrote it in the window and checked it against the finding
  assert.equal(model.entryDoor(design.entries[0]), 'window')
  assert.deepEqual(list.findings.filter((x) => x.kind === 'design'), [], 'no finding about the entry takes the accepted one\'s place')
  assert.deepEqual([list.waiting, list.unneeded], [[], []])
  assert.match(findingsPrintHtml('Regal', list, list.findings, words), /data-state="accepted">angenommen mit E1: Nut wird vor Ort gefräst</)
  // in the other language, and after a rename: the words and a name are not what was accepted
  assert.equal(collision(listOf(edit(p, 'fb', { name: 'Fachboden', color: '#000000' }), design)).state, 'accepted')

  // what accepts nothing: a proposal, a decision without its reason, another kind of entry
  const entry = (extra) => apply(model.emptyDesign(p.id), 'addEntry', [{ kind: 'decision', status: 'decided', statement: 'x', reason: 'weil', links: [pointer], ...extra }], atWindow(p)).design
  for (const [extra, why] of [[{ status: 'proposed' }, 'a proposal'], [{ reason: undefined }, 'no reason'], [{ reason: '  ' }, 'an empty reason'], [{ kind: 'question' }, 'a question'], [{ kind: 'requirement' }, 'a requirement']]) {
    const state = collision(listOf(p, entry(extra)))
    assert.equal(state.state, 'open', why)
    assert.equal(state.changed, undefined, why)
  }
  assert.equal(collision(listOf(p, entry({}))).state, 'accepted', 'decided is in force as "in the model" is')

  // taken back at the entry: no longer in force, the finding is open again
  assert.equal(collision(listOf(p, apply(design, 'setStatus', ['E1', 'proposed', 'doch ändern'], atWindow(p)).design)).state, 'open')
  // superseded: kept in the file, never used, and the finding is open again
  const other = apply(design, 'addEntry', [{ kind: 'decision', status: 'decided', statement: 'Fachboden wird gekürzt', reason: 'passt sonst nicht' }], atWindow(p)).design
  const superseded = apply(other, 'supersede', ['E2', 'E1', 'wird doch geändert'], atWindow(p)).design
  assert.equal(superseded.entries[0].status, 'superseded')
  assert.equal(collision(listOf(p, superseded)).state, 'open')
  assert.deepEqual(findingAcceptancesOf(designReport(superseded, p, now(p))), [])
})

test('the acceptance is for the finding as it was: one that changed is open again, its entry is to check, and checking it again is a person\'s to do', () => {
  const p = project([...carcass(), shelf()])
  const design = accepted(p)
  // the shelf moves further in: 12 mm now. The acceptance was given for 8 mm
  const moved = edit(p, 'fb', { position: { x: 6, y: 300, z: 0 } })
  const list = listOf(moved, design)
  const f = collision(list)
  assert.equal(f.state, 'open')
  assert.equal(f.changed.entryId, 'E1', 'it says which entry had accepted it')
  assert.equal(f.changed.reason, 'Nut wird vor Ort gefräst')
  assert.ok(needsAttention(f))
  const report = designReport(design, moved, now(moved))
  assert.deepEqual(report.entries[0].notOk, ['outdated'])
  assert.equal(report.entries[0].toCheck, true)
  const said = list.findings.find((x) => x.key === 'design:E1')
  assert.equal(said.severity, 'warning')
  assert.match(said.text, /der Befund ist nicht mehr der, auf den der Eintrag geschrieben wurde .*: eine Annahme gilt dafür nicht/)

  // a person checks the entry against the finding as it is now, in the window: accepted again, still the window's
  const again = apply(design, 'confirm', ['E1'], atWindow(moved)).design
  assert.equal(collision(listOf(moved, again)).state, 'accepted')
  assert.equal(model.entryDoor(again.entries[0]), 'window')
  // a script that does the same has changed what the entry accepts: it is the script's now, and says so
  const scripted = apply(design, 'confirm', ['E1'], byScript(moved)).design
  assert.equal(model.entryDoor(scripted.entries[0]), 'script')
  const after = listOf(moved, scripted)
  assert.match(after.findings.find((x) => x.key === 'design:E1').text, /per Skript eingetragen, im Fenster nicht bestätigt/)
  assert.ok(needsAttention(after.findings.find((x) => x.key === 'design:E1')), 'so it does not leave the list unseen')
  // while the finding is the same, a check by a script moves no door
  assert.equal(model.entryDoor(apply(design, 'confirm', ['E1'], byScript(p)).design.entries[0]), 'window')
  // an entry written by hand without a mark was never checked against a finding: it accepts none
  const byHand = { ...design, entries: [{ ...design.entries[0], links: [pointer] }] }
  assert.equal(collision(listOf(p, byHand)).state, 'open')
  assert.equal(collision(listOf(p, byHand)).changed.entryId, 'E1')
})

test('a finding that is gone needs no entry any more, said at the entry as a pointer at a missing id is; not known is not gone', () => {
  const p = project([...carcass(), shelf()])
  const design = accepted(p)
  // the shelf no longer reaches into the side: resolved. Nothing is kept for that
  const fixed = edit(p, 'fb', { position: { x: 18, y: 300, z: 0 } })
  const list = listOf(fixed, design)
  assert.equal(collision(list), undefined)
  assert.deepEqual(list.unneeded.map((a) => [a.key, a.entryId]), [[KEY, 'E1']])
  assert.deepEqual(list.waiting, [])
  const report = designReport(design, fixed, now(fixed))
  assert.deepEqual(report.entries[0].reasons.map((r) => [r.kind, r.code]), [['outdated', 'missing']])
  assert.equal(report.entries[0].missing, true)
  assert.deepEqual(filterEntries(report, 'missing').map((r) => r.entry.id), ['E1'])
  assert.equal(list.findings.find((x) => x.key === 'design:E1').text,
    `E1: Befund angenommen, bleibt wie er ist: Kollisionen – die Prüfungen melden den Befund ${KEY} nicht mehr: eine Annahme dafür ist nicht mehr nötig`)
  // checking the entry again does not confirm the pointer away, and it is taken away on purpose
  assert.deepEqual(apply(design, 'confirm', ['E1'], atWindow(fixed, { at: '2026-03-09' })).design.entries[0].links, design.entries[0].links)
  assert.equal(apply(design, 'unlink', ['E1', 'finding', KEY], atWindow(fixed)).design.entries[0].links, undefined)

  // an entry about a finding of the statics, read while the statics are not worked out: not known, never gone
  const statics = { ...design, entries: [{ ...design.entries[0], links: [{ kind: 'finding', id: 'statics:boden', seen: { self: '0'.repeat(14) } }] }] }
  const pending = { drillings: null, crossChecks: null, suggested: null }
  const waiting = listOf(p, statics, { sources: pending })
  assert.deepEqual(waiting.waiting.map((a) => a.key), ['statics:boden'])
  assert.deepEqual(waiting.unneeded, [])
  const notKnown = designReport(statics, p, now(p, pending))
  assert.deepEqual(notKnown.entries[0].reasons, [], 'nothing is said about a pointer that is not known')
  assert.equal(notKnown.entries[0].links[0].found.unknown, true)
  assert.match(linkTitle(statics.entries[0].links[0], { t: de, lang: 'de', unit: 'mm', index: modelIndex(p, now(p, pending)) }), /ob er noch gemeldet wird, ist nicht bekannt/)
  // with no findings handed in at all (a caller that runs no check), the same
  assert.deepEqual(designReport(design, p).entries[0].reasons, [])
  assert.deepEqual(designReport(design, fixed).entries[0].reasons, [])
  // and once the caller says the statics are worked out (or not there), the finding is gone
  assert.deepEqual(listOf(p, statics).unneeded.map((a) => a.key), ['statics:boden'])
  // a key no check of the list makes is never "gone"
  assert.equal(now(p).presence('weather:rain'), 'unknown')
  assert.equal(now(p).presence('collision:sl:sr'), 'gone')
  assert.equal(now(p).presence(KEY), 'present')
})

test('seen is the window\'s mark on the finding as it was looked at: it still counts, and it comes after accepted', () => {
  const p = project([...carcass(), shelf()])
  const mark = findingMark(collision(checks(p)), boardsById(p))
  const seen = collision(listOf(p, null, { seen: { [KEY]: mark } }))
  assert.equal(seen.state, 'seen')
  assert.ok(needsAttention(seen), 'seen is not done')
  // the finding changed since it was looked at: open again
  assert.equal(collision(listOf(edit(p, 'fb', { position: { x: 6, y: 300, z: 0 } }), null, { seen: { [KEY]: mark } })).state, 'open')
  // accepted says more than seen
  assert.equal(collision(listOf(p, accepted(p), { seen: { [KEY]: mark } })).state, 'accepted')

  // the marks are kept per project by the window, never in the project: marking changes no project and no entry
  const store = () => useSeenFindings.getState()
  store().mark('regal', KEY, mark, [KEY, 'release'])
  store().mark('regal', 'release', 'aa', [KEY, 'release'])
  store().mark('anderes', KEY, 'bb')
  assert.deepEqual(seenOf(store(), 'regal'), { [KEY]: mark, release: 'aa' })
  assert.deepEqual(JSON.parse(mem.get('abrichten-findings-seen')).anderes, { [KEY]: 'bb' })
  // a mark of a finding the list no longer holds goes when the next one is set
  store().mark('regal', 'release', 'cc', ['release'])
  assert.deepEqual(seenOf(store(), 'regal'), { release: 'cc' })
  store().unmark('regal', 'release')
  assert.deepEqual(seenOf(store(), 'regal'), {})
  assert.deepEqual(Object.keys(JSON.parse(mem.get('abrichten-findings-seen'))), ['anderes'])
  assert.equal(p.findingNotes, undefined)
})

test('from a script an acceptance is an entry written with edit-design: it reads as entered by a script until a person confirms it', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'abrichten-accept-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const file = join(dir, 'Regal.abrichten.json')
  const entries = join(dir, 'Regal.abrichten.entwurf.json')
  const p = project([...carcass(), shelf()])
  await writeFile(file, projectFileContent(p))
  const before = await readFile(file)
  const request = (expectedSha256, actions) => ({ expectedSha256, agent: 'person', by: 'Planerin', at: '2026-03-03', actions })
  const decision = (id) => ({ kind: 'decision', status: 'decided', statement: 'Fachboden greift in die Seite, bleibt so', reason: 'Nut wird vor Ort gefräst', links: [{ kind: 'finding', id }] })

  // a finding the checks do not give: refused, and no entries file is made
  const refused = await editDesign(file, request(null, [{ action: 'addEntry', args: [decision('collision:sl:sr')] }]))
  assert.equal(refused.ok, false)
  assert.equal(refused.error.code, 'rule')
  assert.match(refused.error.message, /Den Befund collision:sl:sr melden die Prüfungen nicht/)
  await assert.rejects(access(entries), 'nothing was written')

  const r = await editDesign(file, request(null, [{ action: 'addEntry', args: [decision(KEY)] }, { action: 'confirm', args: ['E1'] }]))
  assert.equal(r.ok, true, JSON.stringify(r.error))
  assert.deepEqual(r.findingsFor, { payloadKg: 20 }, 'the checks were run for it, and the result says for which payload')
  assert.deepEqual(await readFile(file), before, 'the project file is byte-identical')
  const [e1] = r.entries
  assert.deepEqual(e1.accepts, [{ finding: KEY, state: 'accepted' }])
  assert.equal(e1.door, 'script')
  assert.deepEqual(e1.reasons.map((x) => x.text), ['per Skript eingetragen, im Fenster nicht bestätigt'])
  const written = model.readDesignText(await readFile(entries, 'utf8')).design
  assert.equal(written.entries[0].entered.via, 'script')
  assert.match(written.entries[0].links[0].seen.self, /^[0-9a-f]{14}$/)

  // the window's list: the finding is accepted, and the entry stands in the list until a person confirms it
  const loaded = validateProject(JSON.parse(before.toString('utf8')))
  const list = listOf(loaded, written)
  assert.equal(collision(list).state, 'accepted')
  assert.equal(collision(list).acceptance.entryId, 'E1')
  const about = list.findings.find((x) => x.key === 'design:E1')
  assert.match(about.text, /per Skript eingetragen, im Fenster nicht bestätigt/)
  assert.ok(needsAttention(about))
  const confirmed = apply(written, 'confirmInWindow', ['E1'], atWindow(loaded)).design
  assert.deepEqual(listOf(loaded, confirmed).findings.filter((x) => x.kind === 'design'), [])
  // a script cannot confirm it, whoever it says it is
  const again = await editDesign(file, request(r.sha256After, [{ action: 'confirmInWindow', args: ['E1'] }]))
  assert.equal(again.ok, false)
  // and a later run reads the acceptance against the findings as they are, without being asked to
  const shown = await editDesign(file, request(r.sha256After, [{ action: 'markToCheck', args: ['E1', 'mit der Werkstatt klären'] }]), { dryRun: true })
  assert.deepEqual(shown.entries[0].accepts, [{ finding: KEY, state: 'accepted' }])
})

test('the export command and the evaluation interface read an entry against the findings; the decisions log names the finding by its key', async (t) => {
  const { mkdir, readdir } = await import('node:fs/promises')
  const { exportDocuments } = await import('../../scripts/export-documents.mjs')
  const { evaluateProject } = await import('../../scripts/evaluate-project.mjs')
  const { designFileContent } = await app('shared/designFile.ts')
  const dir = await mkdtemp(join(tmpdir(), 'abrichten-accept-out-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const p = project([...carcass(), shelf()])
  const fixed = edit(p, 'fb', { position: { x: 18, y: 300, z: 0 } })
  const design = accepted(p)
  /** The findings document, the decisions log and the evaluation of a project file with the entries beside it */
  async function outputs(folder, model) {
    await mkdir(join(dir, folder))
    const file = join(dir, folder, 'Regal.abrichten.json')
    await writeFile(file, projectFileContent(model))
    await writeFile(join(dir, folder, 'Regal.abrichten.entwurf.json'), designFileContent(design))
    const out = join(dir, folder, 'unterlagen')
    const r = await exportDocuments(file, out, { only: ['findings', 'decisionsLog'] })
    assert.equal(r.ok, true, JSON.stringify(r.error))
    const names = await readdir(out)
    return {
      page: await readFile(join(out, names.find((n) => /findings/.test(n))), 'utf8'),
      log: await readFile(join(out, 'decisions-log.md'), 'utf8'),
      evaluation: await evaluateProject(file)
    }
  }
  // the finding is there as it was accepted: the entry is OK, and the documents say nothing against it
  const held = await outputs('mit', p)
  assert.doesNotMatch(held.page, /E1: /)
  assert.deepEqual(held.evaluation.findings.list.filter((f) => f.kind === 'design'), [])
  assert.ok(held.evaluation.findings.list.some((f) => f.key === KEY), 'the finding itself is listed as its check gives it')
  // the log is a function of the two files: the finding by its kind of check and the parts its key names, with the key,
  // none of its words, and no mark about it
  assert.match(held.log, /- Zeigt im Modell auf: Befund „Kollisionen“ zu Regal 5 fb, Regal 1 sl \(`collision:fb:sl`\)\n/)
  assert.doesNotMatch(held.log, /8 ?mm|Noch nicht OK/)

  // the finding is gone: the entry says that it is no longer needed, in the findings document and in the evaluation
  const gone = await outputs('ohne', fixed)
  const said = `E1: Befund angenommen, bleibt wie er ist: Kollisionen – die Prüfungen melden den Befund ${KEY} nicht mehr: eine Annahme dafür ist nicht mehr nötig`
  assert.ok(gone.page.includes(said), 'the findings document names the entry')
  assert.deepEqual(gone.evaluation.findings.list.filter((f) => f.kind === 'design').map((f) => [f.key, f.severity, f.text]), [['design:E1', 'warning', said]])
  assert.equal(gone.log, held.log, 'the log does not change with the findings')
})
