// A change by the assistant is a proposal the person accepts (spec 11 part 3, acceptance criteria 5, 6 and 7, decision
// 0341). This test is the window without a view: the project store holds an invented shelf unit, the tools are run by
// name, and a proposal is accepted or discarded by the calls the card makes.
// Known answers on "Musterregal" — two sides, a bottom that nothing holds, a rail that lies in the left side (a
// collision), one key dimension between the sides:
//  - a proposal changes nothing: the window's project is the very object, its file content the same bytes, no undo
//    step, not unsaved; it holds its actions, the parts that would be added, changed and removed with their ids and
//    names, the change in the load report's words, and its effect on the checks — the findings that would go and
//    come, the key dimension that would move, and the checks the comparison did not work out;
//  - accepted, the model is what scripts/edit-project.mjs writes for the same actions, byte for byte, in one undo
//    step, with the ids the proposal showed; undone, it is the very object from before;
//  - discarded, the model is unchanged byte for byte;
//  - a proposal made before the model changed is not applied, and says so; one accepted makes the others stale;
//  - what only a person may do is refused in the sentence the script gives, and no proposal is made;
//  - in the assembly workspace no proposal is made and none is accepted (the design lock);
//  - a proposal that changes an assembly order a person confirmed says that it would be a suggestion again, and
//    accepted it is; none confirms an order (decision 0338).
import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { app, translator } from '../../scripts/lib/app.mjs'
import { editProject } from '../../scripts/edit-project.mjs'

const { useProjectStore, isProjectDirty } = await app('renderer/src/store/useProjectStore.ts')
const { useUIStore } = await app('renderer/src/store/useUIStore.ts')
const { setDesignLockSource } = await app('renderer/src/store/designLock.ts')
const { projectFileContent } = await app('shared/projectFile.ts')
const { undo, redo } = await app('renderer/src/services/history.ts')
const { runAssistantTool, acceptProposal, discardProposal, pendingProposals, proposalState } = await app('renderer/src/assistant/run.ts')
const { useProposals } = await app('renderer/src/assistant/proposals.ts')
const { partChanges } = await app('renderer/src/assistant/propose.ts')

const de = await translator('de')
const sha = (s) => createHash('sha256').update(s).digest('hex')
const board = (id, name, w, h, d, x, y, z, extra = {}) => ({ id, name, width: w, height: h, depth: d, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex-birke', color: '#ffffff', ...extra })
const musterregal = () => ({
  id: 'mr', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  assemblies: [
    { id: 'r', name: 'Regal', visible: true, joints: [], boards: [
      board('links', 'Seite links', 18, 720, 300, 0, 0, 0, { grainDirection: 'height' }), board('rechts', 'Seite rechts', 18, 720, 300, 582, 0, 0, { grainDirection: 'height' }),
      board('boden', 'Boden', 564, 18, 300, 18, 340, 0, { grainDirection: 'width' }),
      // lies 8 mm deep in the left side: a collision
      board('leiste', 'Leiste', 200, 40, 20, 10, 100, 280)
    ] },
    { id: 'z', name: 'Zusatz', visible: false, joints: [], boards: [board('extra', 'Brett', 400, 18, 300, 1200, 500, 0)] }
  ],
  keyDimensions: [{ id: 'kd-licht', name: 'Lichte Breite', a: { boardId: 'links', face: '+x' }, b: { boardId: 'rechts', face: '-x' }, target: 564, minus: 1, plus: 1 }]
})
const store = () => useProjectStore.getState()
const past = () => useProjectStore.temporal.getState().pastStates.length
const pending = () => pendingProposals()

beforeEach(() => {
  // the lock reads the workspace the window shows (the script, which this file runs too, names its own while it runs)
  setDesignLockSource(() => useUIStore.getState().workspace)
  useUIStore.getState().setWorkspace('design')
  for (const p of pending()) useProposals.getState().settle(p.id, 'discarded')
  store().loadProject(musterregal())
})

/** The actions of one change: the rail out of the side, the bottom down on the floor, the right side 10 mm further out,
 *  and a new shelf with a named id */
const CHANGE = [
  { action: 'updateBoard', args: ['r', 'leiste', { position: { x: 18, y: 100, z: 280 } }] },
  { action: 'updateBoard', args: ['r', 'rechts', { position: { x: 592, y: 0, z: 0 } }] },
  { action: 'addBoard', args: ['r', { id: 'fach', name: 'Fachboden', width: 574, height: 18, depth: 280, position: { x: 18, y: 500, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex-birke', color: '#ffffff' }] },
  { action: 'removeBoard', args: ['r', 'boden'] }
]

test('a proposal changes nothing, and says what would change and what that would do to the checks', async () => {
  const before = store().project
  const bytes = projectFileContent(before)
  const steps = past()
  const told = await runAssistantTool('propose_changes', { title: 'Regal 10 mm breiter, mit Fachboden', actions: CHANGE })
  assert.equal(told.ok, true, told.text)
  // the model is the very object it was: not a step, not unsaved, the same bytes
  assert.equal(store().project, before)
  assert.equal(projectFileContent(store().project), bytes)
  assert.equal(past(), steps)
  assert.equal(isProjectDirty(store()), false)

  const [p] = pending()
  assert.equal(told.proposalId, p.id)
  assert.equal(proposalState(p.id), 'pending')
  assert.deepEqual([p.kind, p.title, p.basis === before], ['design', 'Regal 10 mm breiter, mit Fachboden', true])
  // the actions, as given, and what each made
  assert.deepEqual(p.actions, CHANGE)
  assert.deepEqual(p.runs.map((r) => [r.action, r.returned ?? null]), [['updateBoard', null], ['updateBoard', null], ['addBoard', 'fach'], ['removeBoard', null]])
  // the parts added, changed and removed, with their ids and names
  assert.deepEqual(p.parts.map((c) => [c.what, c.id, c.title, !!c.moved]), [
    ['changed', 'rechts', 'Regal 2 Seite rechts', true], ['changed', 'leiste', 'Regal 4 Leiste', true], ['added', 'fach', 'Regal 5 Fachboden', false], ['removed', 'boden', 'Regal 3 Boden', false]
  ])
  assert.deepEqual(p.parts.find((c) => c.id === 'rechts').before.position, { x: 582, y: 0, z: 0 }, 'where it was')
  assert.deepEqual(p.parts.find((c) => c.id === 'rechts').after.position, { x: 592, y: 0, z: 0 }, 'where it would be')
  // in the words of the load report, by id
  assert.ok(p.changes.includes('Seite rechts: Lage, x 582 → 592'), p.changes.join(' | '))
  assert.ok(p.changes.some((c) => /^Boden: Teil 3 entfernt/.test(c)) && p.changes.some((c) => /^Fachboden: Teil \d ergänzt/.test(c)), p.changes.join(' | '))

  // its effect on the checks: the collision goes, the bottom's finding goes with the bottom, the new shelf has none to
  // hold it, and the key dimension leaves its limits
  const e = p.effect
  assert.ok(e, 'worked out')
  const keys = (list) => list.map((f) => f.key)
  assert.ok(keys(e.gone).some((k) => k.startsWith('collision:')), keys(e.gone).join(' '))
  assert.ok(keys(e.gone).includes('statics:boden'))
  assert.ok(keys(e.come).includes('statics:fach'), keys(e.come).join(' '))
  assert.ok(keys(e.come).some((k) => k.startsWith('keyDimension:')), 'the key dimension is out of its limits: a finding that comes')
  assert.deepEqual(e.keyDimensions.map((k) => [k.id, k.stateBefore, k.stateAfter]), [['kd-licht', 'ok', 'out']])
  assert.match(e.keyDimensions[0].before, /✓ 564 im Modell/)
  assert.match(e.keyDimensions[0].after, /✗ 574 im Modell/)
  assert.deepEqual(e.statics, { before: 'fails', after: 'fails' })
  // what the comparison did not work out is named, never read as "no effect"
  assert.ok(e.notWorkedOut.includes('drilling') && e.notWorkedOut.includes('insertion'), e.notWorkedOut.join(' '))
  // and the assistant is told the same, with the note that nothing was applied
  assert.match(told.text, /is made and NOT applied/)
  assert.match(told.text, /parts: 1 added \(Regal 5 Fachboden \[id fach\]\), 2 changed \(.*\), 1 removed \(Regal 3 Boden \[id boden\]\)/)
  assert.match(told.text, /- findings that would go \(\d+\):/)
  assert.match(told.text, /- key dimensions that would move \(1\):/)
  assert.match(told.text, /not worked out for this comparison/)
})

test('accepted, the model is what the script writes for the same actions, in one undo step', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'abrichten-proposal-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const file = join(dir, 'Musterregal.abrichten.json')
  const before = store().project
  const original = projectFileContent(before)
  await writeFile(file, original)
  const steps = past()

  const told = await runAssistantTool('propose_changes', { title: 'Regal breiter', actions: CHANGE })
  const accepted = await acceptProposal(told.proposalId)
  assert.deepEqual(accepted, { ok: true, text: de('proposal.accepted') })
  assert.deepEqual(pending(), [])
  assert.equal(proposalState(told.proposalId), 'accepted')
  const now = store().project
  assert.notEqual(now, before)
  assert.equal(past(), steps + 1, 'one undo step for four actions')
  assert.equal(isProjectDirty(store()), true)
  const window = projectFileContent(now)

  // the script, on the file the window had saved, with the same actions and the window's time of the change
  const r = await editProject(file, { expectedSha256: sha(original), at: now.updatedAt, actions: CHANGE })
  assert.equal(r.ok, true, JSON.stringify(r.error))
  assert.equal(await readFile(file, 'utf8'), window, 'byte for byte what the script writes')

  // (the script loaded its file into the same store: put the window's state back for the undo)
  useProjectStore.setState({ project: now })
  useProjectStore.temporal.setState({ pastStates: [{ project: before }], futureStates: [] })
  assert.equal(undo(), true)
  assert.equal(store().project, before, 'undone: the very object from before')
  assert.equal(redo(), true)
  assert.equal(projectFileContent(store().project), window)
})

test('accepted, the parts are those the proposal showed, also where the store gave their ids', async () => {
  const actions = [
    { action: 'addAssemblyWithBoards', args: ['Aufsatz', [{ name: 'Deckel', width: 600, height: 18, depth: 300, position: { x: 0, y: 720, z: 0 }, materialId: 'multiplex-birke' }]] },
    { action: 'duplicateBoard', args: ['r', 'boden'] }
  ]
  const told = await runAssistantTool('propose_changes', { title: 'Aufsatz', actions })
  assert.equal(told.ok, true, told.text)
  const [p] = pending()
  const shown = p.parts.filter((c) => c.what === 'added').map((c) => c.id).sort()
  assert.equal(shown.length, 2)
  const before = new Set(store().project.assemblies.flatMap((a) => a.boards.map((b) => b.id)))
  assert.equal((await acceptProposal(p.id)).ok, true)
  const made = store().project.assemblies.flatMap((a) => a.boards.map((b) => b.id)).filter((id) => !before.has(id)).sort()
  assert.deepEqual(made, shown)
  assert.equal(store().project.assemblies.find((a) => a.name === 'Aufsatz').id, p.runs[0].returned)
})

test('discarded, the model is unchanged byte for byte', async () => {
  const before = store().project
  const bytes = projectFileContent(before)
  const steps = past()
  const told = await runAssistantTool('propose_changes', { title: 'Regal breiter', actions: CHANGE })
  const discarded = await discardProposal(told.proposalId)
  assert.deepEqual(discarded, { ok: true, text: de('proposal.discarded') })
  assert.equal(store().project, before)
  assert.equal(projectFileContent(store().project), bytes)
  assert.equal(past(), steps)
  assert.equal(isProjectDirty(store()), false)
  assert.deepEqual(pending(), [])
  assert.equal(proposalState(told.proposalId), 'discarded')
  // and it is gone: accepting it afterwards finds nothing to apply
  assert.deepEqual(await acceptProposal(told.proposalId), { ok: false, text: de('proposal.noSuch', { id: told.proposalId }) })
  assert.equal(store().project, before)
})

test('a proposal made before the model changed is not applied, and says so', async () => {
  const told = await runAssistantTool('propose_changes', { title: 'Regal breiter', actions: CHANGE })
  // the person changes something meanwhile
  store().updateBoard('r', 'links', { depth: 310 })
  const changed = store().project
  const steps = past()
  const r = await acceptProposal(told.proposalId)
  assert.deepEqual(r, { ok: false, stale: true, text: de('proposal.stale') })
  assert.equal(r.text, 'Das Modell hat sich geändert, seit dieser Vorschlag gemacht wurde. Er wird nicht übernommen: Lass ihn neu machen.')
  assert.equal(store().project, changed, 'nothing applied')
  assert.equal(past(), steps)
  assert.equal(proposalState(told.proposalId), 'pending', 'it stays to be seen as stale, until it is discarded')
  // the impact of a stale proposal is not worked out either
  assert.deepEqual(await runAssistantTool('proposal_impact', { proposal_id: told.proposalId }), { ok: false, text: de('proposal.stale') })
  // undone back to the very state it was made for, it is that state's proposal again
  assert.equal(undo(), true)
  assert.equal((await acceptProposal(told.proposalId)).ok, true)

  // made again for the model as it is: of two that wait, accepting one makes the other stale
  store().loadProject(musterregal())
  const a = await runAssistantTool('propose_changes', { title: 'A', actions: [CHANGE[0]] })
  const b = await runAssistantTool('propose_changes', { title: 'B', actions: [CHANGE[1]] })
  assert.equal(pending().length, 2)
  assert.equal((await acceptProposal(a.proposalId)).ok, true)
  assert.deepEqual(await acceptProposal(b.proposalId), { ok: false, stale: true, text: de('proposal.stale') })
})

test('the impact of a proposal before it is accepted, as the impact report says it', async () => {
  const told = await runAssistantTool('propose_changes', { title: 'Regal breiter', actions: CHANGE })
  const before = store().project
  const r = await runAssistantTool('proposal_impact', { proposal_id: told.proposalId })
  assert.equal(r.ok, true, r.text)
  assert.equal(store().project, before)
  const { impactReport, impactLines } = await app('renderer/src/utils/impactReport.ts')
  const [p] = pending()
  const lines = impactLines(impactReport(p.basis, p.after, de, 'de', { payloadKg: 20 }), de)
  assert.ok(lines.length > 5)
  for (const line of lines.slice(0, 20)) assert.ok(r.text.includes(line), line)
  assert.match((await runAssistantTool('proposal_impact', { proposal_id: 'gibtsnicht' })).text, /No proposal gibtsnicht is waiting/)
})

test('what only a person may do is refused in the sentence the script gives, and no proposal is made', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'abrichten-proposal-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const file = join(dir, 'Musterregal.abrichten.json')
  const before = store().project
  const original = projectFileContent(before)
  await writeFile(file, original)
  const accept = { action: 'setFindingNote', args: ['statics:boden', { state: 'accepted', text: 'so gewollt' }] }
  const told = await runAssistantTool('propose_changes', { title: 'Befund annehmen', actions: [CHANGE[0], accept] })
  assert.equal(told.ok, false)
  assert.equal(told.proposalId, undefined)
  assert.deepEqual(pending(), [])
  assert.equal(store().project, before)
  // releasing is a person's: the assistant has no way to it
  const release = await runAssistantTool('propose_changes', { title: 'Freigeben', actions: [{ action: 'setReleased', args: [true] }] })
  assert.equal(release.ok, false)
  assert.ok(release.text.includes(de('door.releaseByPerson')), release.text)
  assert.deepEqual(pending(), [])
  assert.equal(store().project, before)
  // a call that is no action of the list, and one that changes nothing
  const unknown = await runAssistantTool('propose_changes', { title: 'x', actions: [{ action: 'markSaved', args: [] }] })
  assert.match(unknown.text, /„markSaved“ is not on the list of actions the assistant may propose/)
  assert.match((await runAssistantTool('propose_changes', { title: 'x', actions: [{ action: 'updateBoard', args: ['r', 'boden', { width: 564 }] }] })).text, /Aktion 1 \(updateBoard\) ändert nichts\./)
  assert.deepEqual(pending(), [])
  // the script's sentence for the same call, on the same file (last: the script loads its file into the store)
  const script = await editProject(file, { expectedSha256: sha(original), actions: [CHANGE[0], accept] })
  assert.equal(script.ok, false)
  assert.equal(script.error.message, de('door.acceptIsDecision'))
  assert.ok(told.text.includes(script.error.message), 'the sentence the script gives')
  assert.ok(told.text.includes('2: setFindingNote'))
})

test('in the assembly workspace no proposal is made and none is accepted', async () => {
  const told = await runAssistantTool('propose_changes', { title: 'Regal breiter', actions: CHANGE })
  const before = store().project
  useUIStore.getState().setWorkspace('assembly')
  const lock = de('proposal.locked', { why: de('designLock.change', { key: 'Ctrl+1' }) }).replace('Ctrl+1', process.platform === 'darwin' ? '⌘1' : 'Ctrl+1')
  // made in the design workspace, it is not accepted here
  assert.deepEqual(await acceptProposal(told.proposalId), { ok: false, text: lock })
  assert.equal(store().project, before)
  assert.equal(proposalState(told.proposalId), 'pending')
  // and none is made here: not even of what the assembly workspace itself may change
  const made = await runAssistantTool('propose_changes', { title: 'Schritt', actions: [{ action: 'addAssemblyStep', args: ['Korpus stellen'] }] })
  assert.deepEqual(made, { ok: false, text: lock })
  assert.equal(pending().length, 1)
  // the reading tools go on answering
  assert.equal((await runAssistantTool('project_outline', {})).ok, true)
  // back in the design workspace the proposal is accepted
  useUIStore.getState().setWorkspace('design')
  assert.equal((await acceptProposal(told.proposalId)).ok, true)
})

test('the parts a change would add, change and remove, and whether each is shown', () => {
  const a = store().project
  const b = structuredClone(a)
  b.assemblies[0].boards[0] = { ...b.assemblies[0].boards[0], materialId: 'spanplatte' }   // changed, not moved
  b.assemblies[0].boards[1] = { ...b.assemblies[0].boards[1], rotation: { x: 0, y: 90, z: 0 } }   // turned: moved
  b.assemblies[1].boards.push(board('neu', 'Neu', 100, 18, 100, 0, 0, 0))   // in the unticked assembly
  b.assemblies[0].boards.splice(2, 1)
  assert.deepEqual(partChanges(a, b).map((c) => [c.what, c.id, !!c.moved, c.counts]), [
    ['changed', 'links', false, true], ['changed', 'rechts', true, true], ['added', 'neu', false, false], ['removed', 'boden', false, true]
  ])
  assert.deepEqual(partChanges(a, a), [])
})

test('a proposal that changes a confirmed assembly order says that it would be a suggestion again; none confirms an order', async (t) => {
  // (decision 0338) a plan whose order a person confirmed in the window
  const planned = { ...musterregal(), assemblySteps: [{ id: 's1', title: 'Seiten', boardIds: ['links', 'rechts'] }, { id: 's2', title: 'Boden', boardIds: ['boden'] }], assemblyOrderState: 'confirmed' }
  store().loadProject(planned)
  const before = store().project
  const original = projectFileContent(before)
  const actions = [{ action: 'moveAssemblyStep', args: ['s2', 0] }]
  const told = await runAssistantTool('propose_changes', { title: 'Boden zuerst', actions })
  assert.equal(told.ok, true, told.text)
  const [p] = pending()
  assert.deepEqual(p.notes, [de('door.orderAgain.assistant')])
  assert.ok(told.text.includes(de('door.orderAgain.assistant')), 'the assistant is told, so it can say it')
  assert.equal(p.after.assemblyOrderState, 'suggested')
  assert.equal(store().project, before, 'and nothing changed')
  assert.equal(store().project.assemblyOrderState, 'confirmed')
  // accepted: the order as proposed, a suggestion again, in the one undo step — and what the script writes
  const steps = past()
  assert.equal((await acceptProposal(p.id)).ok, true)
  const now = store().project
  assert.deepEqual([now.assemblySteps.map((s) => s.id), now.assemblyOrderState], [['s2', 's1'], 'suggested'])
  assert.equal(past(), steps + 1)
  const window = projectFileContent(now)
  const dir = await mkdtemp(join(tmpdir(), 'abrichten-proposal-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const file = join(dir, 'Musterregal.abrichten.json')
  await writeFile(file, original)
  const r = await editProject(file, { expectedSha256: sha(original), at: now.updatedAt, actions })
  assert.equal(r.ok, true, JSON.stringify(r.error))
  assert.deepEqual(r.assemblyOrder, { was: 'confirmed', now: 'suggested', text: de('door.orderAgain.script') })
  assert.equal(await readFile(file, 'utf8'), window)

  // no proposal confirms an order: refused in the sentence the script gives
  store().loadProject({ ...planned, assemblyOrderState: 'suggested' })
  for (const p of pending()) useProposals.getState().settle(p.id, 'discarded')
  const confirm = await runAssistantTool('propose_changes', { title: 'Reihenfolge bestätigen', actions: [{ action: 'setAssemblyOrderState', args: ['confirmed'] }] })
  assert.equal(confirm.ok, false)
  assert.ok(confirm.text.includes(de('door.confirmOrderByPerson')), confirm.text)
  assert.deepEqual(pending(), [])
  assert.equal(store().project.assemblyOrderState, 'suggested')
  await writeFile(file, projectFileContent(store().project))
  const script = await editProject(file, { expectedSha256: sha(projectFileContent(store().project)), actions: [{ action: 'setAssemblyOrderState', args: ['confirmed'] }] })
  assert.equal(script.error.message, de('door.confirmOrderByPerson'))
})
