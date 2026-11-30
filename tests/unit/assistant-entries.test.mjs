// Entries by the assistant (spec 11 parts 3 and 6, acceptance criteria 7 and 8, decision 0342), through the window's
// own write path. This file is the window with a bridge that stands in for the main process: a `window` with the two
// calls of the entries file is in place before the app's modules load, the project store holds an invented shelf unit
// and the design store its entries file. Known answers:
//  - a proposal of entries writes nothing; accepted, it is written once, over the version it was made for: the entry
//    is proposed, by an AI, and reads "entered by the assistant, not confirmed in the window" — until a person
//    confirms it in the window, which the assistant cannot;
//  - where there is no entries file yet, accepting the proposal makes it (none expected);
//  - no tool sets an entry to decided or in the model, supersedes, confirms or releases: a call that tries is refused,
//    with the sentence a script is given where a script is refused too, and nothing is written;
//  - a proposal made before the entries or the model changed is not written, and says so;
//  - in the assembly workspace no entry is proposed; the entries tool reads the entries as an AI gets them.
import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'

// the desktop app's window, with its bridge: before anything of the app loads
const written = []
const NAME = 'Musterregal.abrichten.entwurf.json'
globalThis.document = { querySelector: () => null }
globalThis.window = {
  location: { search: '' }, document: globalThis.document, addEventListener() {}, removeEventListener() {},
  electronAPI: { designWrite: async (target, content, expected) => { written.push({ target, content, expected }); return { hash: `h${written.length}`, name: NAME } } }
}

const { translator } = await import('../../scripts/lib/app.mjs')
const { IS_WEB_PAGE } = await import('../../src/renderer/src/services/webPage.ts')
const { useProjectStore } = await import('../../src/renderer/src/store/useProjectStore.ts')
const { useUIStore } = await import('../../src/renderer/src/store/useUIStore.ts')
const { setDesignLockSource } = await import('../../src/renderer/src/store/designLock.ts')
const { useDesignStore, OFF } = await import('../../src/renderer/src/design/useDesignStore.ts')
const model = await import('../../src/renderer/src/design/designModel.ts')
const { doorText, refusalText } = await import('../../src/renderer/src/design/designText.ts')
const { applyInWindow } = await import('../../src/renderer/src/design/designSync.ts')
const { runAssistantTool, acceptProposal, discardProposal, pendingProposals, proposalState } = await import('../../src/renderer/src/assistant/run.ts')
const { useProposals } = await import('../../src/renderer/src/assistant/proposals.ts')

const de = await translator('de')
const TARGET = '/Werkstatt/Projekte/Musterregal.abrichten.json'
const board = (id, name, [x, y, z], [w, h, d], partNo) => ({
  id, name, width: w, height: h, depth: d, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex', color: '#d2b48c', role: 'carcass', partNo
})
const musterregal = () => ({
  id: 'musterregal', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  assemblies: [{ id: 'regal', name: 'Regal', visible: true, joints: [], boards: [
    board('sl', 'Seite links', [0, 0, 0], [18, 700, 300], 1), board('fb', 'Fachboden', [18, 350, 0], [564, 19, 280], 2)
  ] }]
})
/** A decision the person made in the window, confirmed as theirs */
function decidedByPerson(project) {
  const ctx = { project, at: '2026-03-01', agent: 'person', by: 'Planerin', via: 'window' }
  return model.applyDesignAction(model.emptyDesign(project.id), 'addEntry', [{ kind: 'decision', statement: 'Fachboden 19 mm', reason: 'Bücher sind schwer.', status: 'decided', links: [{ kind: 'part', id: 'fb' }] }], ctx).design
}
const design = () => useDesignStore.getState().design
const entry = (id) => design().entries.find((e) => e.id === id)
const measurement = { kind: 'measurement', statement: 'Die Fuge an der Wand ist 9 mm.', known: 'measured', provenance: { source: 'im Gespräch gesagt', sourceKind: 'site' }, links: [{ kind: 'part', id: 'sl' }] }
const add = { title: 'Gemessene Fuge festhalten', actions: [{ action: 'addEntry', args: [measurement] }] }

beforeEach(() => {
  written.length = 0
  setDesignLockSource(() => useUIStore.getState().workspace)
  useUIStore.getState().setWorkspace('design')
  for (const p of pendingProposals()) useProposals.getState().settle(p.id, 'discarded')
  useProjectStore.getState().loadProject(musterregal())
  useUIStore.setState({ projectFile: { path: TARGET, target: TARGET, hash: 'p' }, exportStatus: '' })
  useDesignStore.setState({ ...OFF, status: 'loaded', name: NAME, hash: 'e', projectTarget: TARGET, design: decidedByPerson(useProjectStore.getState().project), findings: null })
})

test('this file is the desktop app\'s window, with a bridge that would write', () => {
  assert.equal(IS_WEB_PAGE, false)
})

test('a proposal of entries writes nothing; accepted, the entry is proposed, by an AI, and reads "not confirmed" until a person confirms it', async () => {
  const before = design()
  const told = await runAssistantTool('propose_entries', add)
  assert.equal(told.ok, true, told.text)
  assert.deepEqual(written, [], 'nothing is written by a proposal')
  assert.equal(design(), before)
  const [p] = pendingProposals()
  assert.deepEqual([p.id, p.kind, p.title, p.entriesHash], [told.proposalId, 'entries', 'Gemessene Fuge festhalten', 'e'])
  assert.deepEqual(p.entries, [{ what: 'added', id: 'E2', kind: 'Messung', status: 'vorgeschlagen', statement: 'Die Fuge an der Wand ist 9 mm.', points: ['Regal 1 Seite links'] }])
  assert.match(told.text, /is made and NOT written/)
  assert.match(told.text, /reads "Vom Assistenten eingetragen, im Fenster nicht bestätigt" until the person confirms it/)

  // the person accepts it at the card: one write, over the version the proposal was made for
  assert.deepEqual(await acceptProposal(p.id), { ok: true, text: de('proposal.acceptedEntries', { count: 1 }) })
  assert.equal(written.length, 1)
  assert.deepEqual([written[0].target, written[0].expected], [TARGET, 'e'])
  assert.equal(proposalState(p.id), 'accepted')
  const e = JSON.parse(written[0].content).entries.find((x) => x.id === 'E2')
  assert.equal(e.status, 'proposed')
  assert.equal(e.provenance.agent, 'ai')
  assert.equal(e.provenance.via, 'window')
  // the person is named as the source of what they measured; who wrote the entry is the assistant
  assert.equal(e.provenance.source, 'im Gespräch gesagt')
  assert.deepEqual(e.history.map((h) => [h.status, h.agent, h.via]), [['proposed', 'ai', 'window']])
  assert.deepEqual([e.entered.agent, e.entered.via], ['ai', 'window'])
  assert.equal(e.checked, undefined, 'nothing the assistant writes says "checked"')
  assert.equal(e.confirmedInWindow, undefined)
  assert.equal(model.entryDoor(e), 'assistant')
  assert.equal(doorText(model.entryDoor(e), e, de), 'Vom Assistenten eingetragen, im Fenster nicht bestätigt')
  // the window holds what was written, and the person's own entry is as it was
  assert.equal(model.entryDoor(entry('E2')), 'assistant')
  assert.deepEqual(entry('E1'), before.entries[0])

  // only a person confirms, in the window: the entries panel's button
  assert.equal(await applyInWindow('confirmInWindow', ['E2']), true)
  assert.equal(model.entryDoor(entry('E2')), 'confirmed')
  assert.match(doorText('confirmed', entry('E2'), de), /^Vom Assistenten eingetragen, im Fenster bestätigt am /)
  assert.equal(entry('E2').status, 'proposed', 'confirmed is not decided: the status is the person\'s to set')
})

test('without an entries file yet, accepting the proposal makes it', async () => {
  useDesignStore.setState({ ...OFF, status: 'none', name: NAME, projectTarget: TARGET })
  const told = await runAssistantTool('propose_entries', add)
  assert.equal(told.ok, true, told.text)
  assert.deepEqual(written, [])
  assert.equal((await acceptProposal(told.proposalId)).ok, true)
  assert.deepEqual([written.length, written[0].expected], [1, null], 'none expected: a file that appeared meanwhile is not overwritten')
  const file = JSON.parse(written[0].content)
  assert.deepEqual(file.entries.map((e) => [e.id, e.status, e.provenance.agent]), [['E1', 'proposed', 'ai']])
  assert.equal(useDesignStore.getState().status, 'loaded')
})

test('no tool decides, supersedes, confirms or releases: a call that tries is refused, and nothing is written', async () => {
  const refused = async (actions) => {
    const told = await runAssistantTool('propose_entries', { title: 'x', actions })
    assert.equal(told.ok, false, JSON.stringify(actions))
    assert.equal(told.proposalId, undefined)
    assert.deepEqual(pendingProposals(), [])
    assert.deepEqual(written, [])
    return told.text
  }
  const said = (code, params) => refusalText({ code, params }, de)
  // refused for a script too: the sentence a script is given
  assert.ok((await refused([{ action: 'confirmInWindow', args: ['E1'] }])).includes('Bestätigt wird nur im Fenster, von einer Person; ein Skript kann das nicht (E1).'))
  assert.ok((await refused([{ action: 'addBundle', args: [{ title: 'Fachboden', entries: ['E1'] }] }, { action: 'releaseBundle', args: ['B1'] }])).includes(said('releaseByPerson', { id: 'B1' })))
  // the assistant's own: a status, a superseding, "checked", a new entry that is not proposed, a change to an entry in force
  assert.ok((await refused([{ action: 'setStatus', args: ['E1', 'inModel'] }])).includes(said('assistantDecides', { id: 'E1' })))
  assert.ok((await refused([{ action: 'addEntry', args: [{ ...measurement, kind: 'decision' }] }, { action: 'setStatus', args: ['E2', 'decided'] }])).includes(said('assistantDecides', { id: 'E2' })))
  assert.ok((await refused([{ action: 'addEntry', args: [{ kind: 'decision', statement: 'Fachboden 22 mm' }] }, { action: 'supersede', args: ['E2', 'E1'] }])).includes(said('assistantDecides', { id: 'E2' })))
  assert.ok((await refused([{ action: 'confirm', args: ['E1'] }])).includes(said('assistantChecks', { id: 'E1' })))
  assert.ok((await refused([{ action: 'addEntry', args: [{ ...measurement, status: 'decided' }] }])).includes(said('assistantProposes', { status: 'decided' })))
  assert.ok((await refused([{ action: 'addEntry', args: [{ ...measurement, status: 'inModel' }] }])).includes(said('assistantProposes', { status: 'inModel' })))
  assert.ok((await refused([{ action: 'updateEntry', args: ['E1', { statement: 'Fachboden 16 mm' }] }])).includes(said('assistantOnlyProposed', { id: 'E1' })))
  // the door is the code path's to say, never the caller's
  assert.ok((await refused([{ action: 'addEntry', args: [{ ...measurement, provenance: { via: 'window' } }] }])).includes(said('notGiven', { field: 'provenance.via' })))
  assert.ok((await refused([{ action: 'addEntry', args: [{ ...measurement, confirmedInWindow: { at: '2026-03-01' } }] }])).includes(said('notGiven', { field: 'confirmedInWindow' })))
  // not an action of the module, and not a request
  assert.ok((await refused([{ action: 'writeFile', args: [] }])).includes(said('unknownAction', { name: 'writeFile' })))
  assert.match(await refused([]), /non-empty list of actions/)
  assert.equal(entry('E1').status, 'decided')
})

test('a proposal made before the entries or the model changed is not written, and says so', async () => {
  const told = await runAssistantTool('propose_entries', add)
  // the person writes an entry meanwhile: the file is another version
  assert.equal(await applyInWindow('markToCheck', ['E1', 'noch einmal ansehen']), true)
  const writes = written.length
  assert.deepEqual(await acceptProposal(told.proposalId), { ok: false, stale: true, text: de('proposal.staleEntries') })
  assert.equal(written.length, writes, 'nothing written by the stale proposal')
  assert.equal(proposalState(told.proposalId), 'pending')
  assert.equal((await discardProposal(told.proposalId)).ok, true)
  // made again, it is written
  const again = await runAssistantTool('propose_entries', add)
  assert.equal((await acceptProposal(again.proposalId)).ok, true)
  // and the model: a proposal made before a part changed is not written either
  const late = await runAssistantTool('propose_entries', { title: 'Frage', actions: [{ action: 'addEntry', args: [{ kind: 'question', statement: 'Reicht die Tiefe?', links: [{ kind: 'part', id: 'fb' }] }] }] })
  useProjectStore.getState().updateBoard('regal', 'fb', { depth: 260 })
  const before = written.length
  assert.deepEqual(await acceptProposal(late.proposalId), { ok: false, stale: true, text: de('proposal.staleEntries') })
  assert.equal(written.length, before)
})

test('in the assembly workspace no entry is proposed; the entries are read as an AI gets them', async () => {
  useUIStore.getState().setWorkspace('assembly')
  const told = await runAssistantTool('propose_entries', add)
  assert.equal(told.ok, false)
  assert.ok(told.text.includes(de('design.refused.notWritable', { why: de('design.panel.readOnlyAssembly') })), told.text)
  assert.deepEqual(pendingProposals(), [])
  assert.deepEqual(written, [])
  // reading goes on: the decisions in force, whatever the question, and what is not OK yet
  const read = await runAssistantTool('entries', {})
  assert.equal(read.ok, true)
  assert.ok(read.text.includes('E1 [Entscheidung, entschieden] Fachboden 19 mm'), read.text)
  const around = await runAssistantTool('entries', { part_ids: ['fb'] })
  assert.match(around.text, /Regal 2 Fachboden/)
  // a file that is there and cannot be used is said as such, never as "no entries"
  useDesignStore.setState({ ...OFF, status: 'invalid', name: NAME, projectTarget: TARGET, problems: [{ code: 'notJson', where: 'file', value: 'x' }] })
  const broken = await runAssistantTool('entries', {})
  assert.equal(broken.ok, false)
  assert.match(broken.text, /is there and cannot be used; nothing of it was read \(this is not "no entries"\)/)
})
