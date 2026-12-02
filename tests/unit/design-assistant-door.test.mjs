// The assistant's entries (spec 11 parts 3 and 6, acceptance criteria 7 and 8, decision 0342): the assistant in the
// window writes through the window's own path and is no person. What it writes is a proposal by an AI that reads
// "entered by the assistant, not confirmed in the window" until a person confirms it there; and it decides nothing.
// Known answers, on an invented shelf unit "Musterregal":
//  - an entry the assistant writes is proposed, by an AI, in every stamp; its door reads "assistant", from what the
//    stamps already say (through the window, by an AI): the file has no new field and no new word, and reads as valid;
//  - a person confirms it in the window, and it then says "entered by the assistant, confirmed in the window"; an edit
//    in the window is no confirmation, and a status set there leaves a decided entry uncertain until confirmed;
//  - what only a person may do is refused, with the sentence a script is given where a script is refused too:
//    confirming in the window, releasing a bundle; and with the assistant's own where a script may: a status, a
//    superseding, "checked against the model", a new entry that is not proposed, a change to an entry in force;
//  - so the assistant cannot make an entry accept a finding: not with a new entry, not by pointing an entry in force at one;
//  - a script that says "ai" is held to none of this, as before; and a file written before reads as before.
import { test } from 'node:test'
import assert from 'node:assert/strict'

const { translator } = await import('../../scripts/lib/app.mjs')
const { validateProject } = await import('../../src/renderer/src/utils/validateProject.ts')
const model = await import('../../src/renderer/src/design/designModel.ts')
const { modelIndex } = await import('../../src/renderer/src/design/designRefs.ts')
const { designReport } = await import('../../src/renderer/src/design/designChecks.ts')
const { doorText, reasonText, refusalText } = await import('../../src/renderer/src/design/designText.ts')
const { designView } = await import('../../src/renderer/src/design/designView.ts')
const { decisionsLogMarkdown } = await import('../../src/renderer/src/design/decisionsLog.ts')
const { designFileContent, DESIGN_VERSION } = await import('../../src/shared/designFile.ts')
const { attachmentFileName } = await import('../../src/shared/bundle.ts')
const { collectFindings } = await import('../../src/renderer/src/utils/findings.ts')
const { findingsNow } = await import('../../src/renderer/src/utils/findingStates.ts')

const de = await translator('de')
const en = await translator('en')
const board = (id, name, [x, y, z], [w, h, d], partNo) => ({
  id, name, width: w, height: h, depth: d, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex', color: '#d2b48c', role: 'carcass', partNo
})
const project = validateProject({
  id: 'musterregal', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  assemblies: [{ id: 'regal', name: 'Regal', visible: true, joints: [], boards: [
    board('sl', 'Seite links', [0, 0, 0], [18, 700, 300], 1),
    board('fb', 'Fachboden', [18, 350, 0], [564, 19, 280], 2),
    // lies in the left side: a collision, a finding an entry could point at
    board('q', 'Querholz', [0, 100, 0], [200, 40, 40], 3)
  ] }]
})
const words = (t = de, lang = 'de') => ({ t, lang, unit: project.displayUnit, index: modelIndex(project) })
/** The code paths as they name themselves: the assistant and a person through the window (designSync writeInWindow),
 *  a script (scripts/edit-design.mjs) */
const byAssistant = (extra = {}) => ({ project, at: '2026-03-04', agent: 'ai', via: 'window', ...extra })
const atWindow = (extra = {}) => ({ project, at: '2026-03-05', agent: 'person', by: 'Planerin', via: 'window', ...extra })
const byScript = (extra = {}) => ({ project, at: '2026-03-02', agent: 'ai', via: 'script', ...extra })
const apply = (design, action, args, ctx) => model.applyDesignAction(design, action, args, ctx).design
const refusal = (design, action, args, ctx) => { try { apply(design, action, args, ctx) } catch (e) { assert.ok(e instanceof model.DesignRefusal, String(e)); return e } assert.fail(`${action} was applied`) }
const entry = (design, id = 'E1') => design.entries.find((e) => e.id === id)
const door = (design, id = 'E1') => model.entryDoor(entry(design, id))
const codes = (design, id = 'E1') => designReport(design, project).byId.get(id).reasons.map((r) => r.code)
const question = { kind: 'question', statement: 'Reichen 19 mm für den Fachboden?', links: [{ kind: 'part', id: 'fb' }] }
const proposed = () => apply(model.emptyDesign(project.id), 'addEntry', [question], byAssistant())

test('an entry the assistant writes is proposed, by an AI, and reads "entered by the assistant, not confirmed in the window"', () => {
  const d = proposed()
  const e = entry(d)
  assert.equal(e.status, 'proposed')
  assert.deepEqual(e.provenance, { at: '2026-03-04', agent: 'ai', via: 'window' })
  assert.deepEqual(e.history, [{ status: 'proposed', at: '2026-03-04', agent: 'ai', via: 'window' }])
  assert.deepEqual({ ...e.entered, seen: undefined }, { at: '2026-03-04', agent: 'ai', via: 'window', seen: undefined })
  assert.equal(e.checked, undefined, 'nothing the assistant writes says "checked"')
  assert.equal(e.confirmedInWindow, undefined)
  assert.equal(door(d), 'assistant')
  assert.equal(model.unconfirmedDoor(door(d)), true)
  assert.equal(doorText('assistant', e, de), 'Vom Assistenten eingetragen, im Fenster nicht bestätigt')
  assert.equal(doorText('assistant', e, en), 'Entered by the assistant, not confirmed in the window')
  // the file has no new field and no new word for it: it reads as valid, in the format as it was
  assert.deepEqual([...model.VIAS], ['window', 'script'])
  assert.equal(DESIGN_VERSION, 1)
  const reading = model.readDesignText(designFileContent(d))
  assert.deepEqual([reading.problems, reading.unknown, reading.newer], [[], [], false])
  // the decisions log says the door of every entry in use
  assert.match(decisionsLogMarkdown(d, words(), { provenance: true, name: 'Musterregal.abrichten.entwurf.json' }), /Vom Assistenten eingetragen, im Fenster nicht bestätigt/)
})

test('a person confirms it in the window; an edit there is no confirmation, and a status set there stays uncertain until then', () => {
  let d = proposed()
  // a person edits it in the window: still the assistant's
  d = apply(d, 'updateEntry', ['E1', { statement: 'Reichen 19 mm für den Fachboden bei 30 kg?' }], atWindow())
  assert.equal(door(d), 'assistant')
  // and decides it there, without confirming: in force, and not OK yet — it was never confirmed
  let decided = apply(apply(d, 'updateEntry', ['E1', { kind: 'decision' }], atWindow()), 'setStatus', ['E1', 'decided'], atWindow())
  assert.equal(door(decided), 'assistant')
  assert.ok(codes(decided).includes('viaAssistant'))
  const reason = designReport(decided, project).byId.get('E1').reasons.find((r) => r.code === 'viaAssistant')
  assert.deepEqual([reason.kind, reasonText(reason, words()), reasonText(reason, words(en, 'en'))],
    ['uncertain', 'vom Assistenten eingetragen, im Fenster nicht bestätigt', 'entered by the assistant, not confirmed in the window'])
  // the view an AI gets says it with the decision in force
  assert.equal(designView(decided, project, {}, de, 'de').inForce.entries[0].note, 'vom Assistenten eingetragen, im Fenster nicht bestätigt')
  // the click only a person in the window has
  decided = apply(decided, 'confirmInWindow', ['E1'], atWindow())
  assert.equal(door(decided), 'confirmed')
  assert.ok(!codes(decided).includes('viaAssistant'))
  assert.equal(doorText('confirmed', entry(decided), de), 'Vom Assistenten eingetragen, im Fenster bestätigt am 2026-03-05')
  assert.equal(doorText('confirmed', entry(decided), en), 'Entered by the assistant, confirmed in the window on 2026-03-05')
  // a proposed entry a person confirmed, changed by the assistant since: the confirmation no longer holds
  let again = apply(proposed(), 'confirmInWindow', ['E1'], atWindow())
  assert.equal(door(again), 'confirmed')
  again = apply(again, 'updateEntry', ['E1', { statement: 'Reichen 22 mm?' }], byAssistant())
  assert.equal(door(again), 'assistant')
  assert.equal(entry(again).confirmedInWindow, undefined)
})

test('what only a person may do is refused: with the sentence a script is given, or the assistant\'s own where a script may', () => {
  const d = proposed()
  const said = (r, t = de) => refusalText(r, t)
  // refused for a script too: the same sentence
  const confirm = refusal(d, 'confirmInWindow', ['E1'], byAssistant())
  assert.equal(confirm.code, 'confirmInWindowOnly')
  assert.equal(said(confirm), said(refusal(d, 'confirmInWindow', ['E1'], byScript())), 'the sentence the script gives')
  assert.equal(said(confirm), 'Bestätigt wird nur im Fenster, von einer Person; ein Skript kann das nicht (E1).')
  const withBundle = apply(d, 'addBundle', [{ title: 'Fachboden', entries: ['E1'] }], byAssistant())
  const release = refusal(withBundle, 'releaseBundle', ['B1'], byAssistant())
  assert.equal(release.code, 'releaseByPerson')
  assert.equal(said(release), said(refusal(withBundle, 'releaseBundle', ['B1'], byScript())))
  // a script may; the assistant may not, and says why
  assert.equal(refusal(d, 'setStatus', ['E1', 'decided'], byAssistant()).code, 'assistantDecides')
  assert.equal(refusal(d, 'setStatus', ['E1', 'inModel'], byAssistant()).code, 'assistantDecides')
  assert.match(said(refusal(d, 'setStatus', ['E1', 'decided'], byAssistant())), /Den Status eines Eintrags setzt eine Person.*\(E1\)/)
  assert.match(said(refusal(d, 'setStatus', ['E1', 'decided'], byAssistant()), en), /A person sets an entry's status.*\(E1\)/)
  const two = apply(d, 'addEntry', [{ kind: 'decision', statement: 'Fachboden 22 mm' }], byAssistant())
  assert.equal(refusal(two, 'supersede', ['E2', 'E1'], byAssistant()).code, 'assistantDecides')
  assert.equal(refusal(d, 'confirm', ['E1'], byAssistant()).code, 'assistantChecks')
  for (const status of ['decided', 'inModel']) {
    const r = refusal(d, 'addEntry', [{ kind: 'decision', statement: 'Fachboden 22 mm', status }], byAssistant())
    assert.equal(r.code, 'assistantProposes')
    assert.match(said(r), /Der Assistent trägt nur Vorschläge ein/)
  }
  assert.equal(entry(apply(d, 'addEntry', [{ kind: 'decision', statement: 'Fachboden 22 mm', status: 'proposed' }], byAssistant()), 'E2').status, 'proposed')
  // what a person decided is theirs: the assistant changes, points and relates proposed entries only
  const decided = apply(apply(two, 'setStatus', ['E2', 'decided'], atWindow()), 'confirmInWindow', ['E2'], atWindow())
  for (const [action, args] of [['updateEntry', ['E2', { statement: 'Fachboden 25 mm' }]], ['link', ['E2', { kind: 'part', id: 'sl' }]], ['unlink', ['E2', 'part', 'fb']], ['relate', ['E2', 'concerns', 'E1']], ['unrelate', ['E2', 'concerns', 'E1']]]) {
    assert.equal(refusal(decided, action, args, byAssistant()).code, 'assistantOnlyProposed', action)
  }
  assert.match(said(refusal(decided, 'updateEntry', ['E2', { statement: 'x' }], byAssistant())), /Der Assistent ändert nur vorgeschlagene Einträge; E2/)
  // a file an entry rests on (decision 0355) is named on a proposed entry, and never put on or taken off one in force
  const sheet = { hash: 'a'.repeat(64), type: 'application/pdf', name: 'Datenblatt.pdf' }
  const attachments = new Set([attachmentFileName(sheet.hash, sheet.type)])
  assert.equal(refusal(decided, 'attach', ['E2', sheet], byAssistant({ attachments })).code, 'assistantOnlyProposed')
  assert.equal(refusal(decided, 'detach', ['E2', sheet.hash], byAssistant({ attachments })).code, 'assistantOnlyProposed')
  const rests = apply(decided, 'attach', ['E1', sheet], byAssistant({ attachments }))
  assert.deepEqual(entry(rests, 'E1').attachments, [sheet])
  assert.equal(door(rests, 'E1'), 'assistant')
  // from a proposed entry to a decided one it may relate, and it may mark any entry to be looked at again: neither decides
  assert.doesNotThrow(() => apply(decided, 'relate', ['E1', 'concerns', 'E2'], byAssistant()))
  const marked = apply(decided, 'markToCheck', ['E2', 'Die Seite ist inzwischen 16 mm.'], byAssistant())
  assert.equal(entry(marked, 'E2').toCheck, 'Die Seite ist inzwischen 16 mm.')
  assert.equal(door(marked, 'E2'), 'confirmed', 'a mark "to check" moves no door')
  // every refusal has its words in both languages
  for (const code of ['assistantProposes', 'assistantDecides', 'assistantChecks', 'assistantOnlyProposed']) {
    for (const t of [de, en]) assert.ok(!t(`design.refused.${code}`, { id: 'E1', status: 'decided' }).startsWith('design.'), code)
  }
})

test('the assistant cannot make an entry accept a finding', () => {
  const t = (k, v) => de(k, v)
  const list = collectFindings(project, { t, lang: 'de', unit: 'mm', part: (id) => id }, { statics: null, design: null, crossChecks: null })
  const collision = list.findings.find((f) => f.kind === 'collision')
  assert.ok(collision, 'the invented shelf has a collision to point at')
  const findings = findingsNow(list, project)
  const accepting = { kind: 'decision', statement: 'Das Querholz darf in der Seite liegen', reason: 'Es wird eingelassen.', links: [{ kind: 'finding', id: collision.key }] }
  // a new entry in force is refused; as a proposal it is a pointer and accepts nothing
  assert.equal(refusal(model.emptyDesign(project.id), 'addEntry', [{ ...accepting, status: 'decided' }], byAssistant({ findings })).code, 'assistantProposes')
  const pointer = apply(model.emptyDesign(project.id), 'addEntry', [accepting], byAssistant({ findings }))
  assert.equal(entry(pointer).status, 'proposed')
  assert.deepEqual(model.acceptedFindings(entry(pointer)), [])
  // nor by pointing a decision in force at the finding
  const inForce = apply(model.emptyDesign(project.id), 'addEntry', [{ kind: 'decision', statement: 'Querholz bleibt', reason: 'So gewollt.', status: 'decided' }], atWindow({ findings }))
  assert.equal(refusal(inForce, 'link', ['E1', { kind: 'finding', id: collision.key }], byAssistant({ findings })).code, 'assistantOnlyProposed')
  // a person who decides the proposal accepts the finding — and it stays "not confirmed" until they confirm it
  const taken = apply(pointer, 'setStatus', ['E1', 'decided'], atWindow({ findings }))
  assert.equal(model.acceptedFindings(entry(taken)).length, 1)
  assert.equal(door(taken), 'assistant')
})

test('a script that says "ai" is as before, and a file written before reads as before', () => {
  // through a script an AI may set a status; it then reads "decided by an AI", and the door is the script's
  let d = apply(model.emptyDesign(project.id), 'addEntry', [{ kind: 'decision', statement: 'Fachboden 19 mm', links: [{ kind: 'part', id: 'fb' }] }], byScript())
  d = apply(d, 'setStatus', ['E1', 'decided'], byScript())
  assert.equal(door(d), 'script')
  assert.ok(codes(d).includes('decidedBy'))
  assert.doesNotThrow(() => apply(d, 'confirm', ['E1'], byScript()))
  // a person's entry in the window is the window's, with or without a kind of agent in its stamp
  const mine = apply(model.emptyDesign(project.id), 'addEntry', [question], atWindow())
  assert.equal(door(mine), 'window')
  const e = entry(mine)
  const bare = { ...mine, entries: [{ ...e, entered: { via: 'window', seen: e.entered.seen } }] }
  assert.equal(door(bare), 'window')
  // and one whose door was never recorded is "not known", never the assistant's
  const { entered: _entered, ...old } = e
  assert.equal(model.entryDoor(old), 'unknown')
  assert.equal(model.enteredThrough(old), null)
})

// the texts in the other language (decision 0423): a translation decides nothing, so the assistant may translate an entry
// a person decided; what it writes reads "translated by the assistant, not read by a person" until a person confirms
// it in the window, which only a person can
test('the assistant translates a decided entry; it reads "not read by a person" until a person confirms it, which the assistant cannot', () => {
  const stated = { ...project, textLanguage: 'de' }
  const ctx = (make) => make({ project: stated })
  let d = apply(model.emptyDesign(project.id), 'addEntry', [{ kind: 'decision', statement: 'Fachboden 19 mm', reason: 'Trägt 30 kg', links: [{ kind: 'part', id: 'fb' }] }], ctx((x) => byScript({ ...x, agent: 'person' })))
  d = apply(apply(d, 'setStatus', ['E1', 'decided'], ctx((x) => byScript({ ...x, agent: 'person' }))), 'confirmInWindow', ['E1'], ctx(atWindow))
  assert.equal(door(d), 'confirmed')
  // a status is still the person's; a translation is not a decision
  assert.equal(refusal(d, 'setStatus', ['E1', 'inModel'], ctx(byAssistant)).code, 'assistantDecides')
  const t = apply(d, 'translateEntry', ['E1', 'en', { statement: 'Shelf 19 mm', reason: 'Carries 30 kg' }], ctx(byAssistant))
  assert.deepEqual(Object.values(entry(t).translations.en).map((r) => r.unread), ['assistant', 'assistant'])
  assert.equal(door(t), 'confirmed', 'the person\'s confirmation of what the entry says still holds')
  assert.deepEqual(codes(t), codes(d), 'and it is no less OK than before')
  // the English view and the log say it; the German ones are as before
  assert.equal(designView(t, stated, {}, en, 'en').inForce.entries[0].statement, 'Shelf 19 mm†')
  assert.equal(designView(t, stated, {}, de, 'de').inForce.entries[0].statement, 'Fachboden 19 mm')
  const w = { t: en, lang: 'en', unit: 'mm', index: modelIndex(stated) }
  assert.match(decisionsLogMarkdown(t, w, { provenance: true, name: 'Musterregal.abrichten.entwurf.json' }), /\n- Entered by a script, confirmed in the window on 2026-03-05; translated by the assistant, not read by a person\n/)
  // confirming is a person's, in the window: the assistant is refused with the sentence a script gets
  const r = refusal(t, 'confirmTranslation', ['E1', 'en'], ctx(byAssistant))
  assert.equal(r.code, 'confirmTranslationInWindowOnly')
  assert.equal(refusalText(r, en), refusalText(refusal(t, 'confirmTranslation', ['E1', 'en'], ctx(byScript)), en))
  const read = apply(t, 'confirmTranslation', ['E1', 'en'], ctx(atWindow))
  assert.deepEqual(Object.values(entry(read).translations.en).map((x) => x.unread), [undefined, undefined])
  assert.equal(designView(read, stated, {}, en, 'en').inForce.entries[0].statement, 'Shelf 19 mm')
  // which language a decided entry's texts are in is the person's to say
  assert.equal(refusal(d, 'setEntryBase', ['E1', 'en'], ctx(byAssistant)).code, 'assistantOnlyProposed')
})