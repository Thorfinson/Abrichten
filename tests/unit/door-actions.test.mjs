// One list of actions for the window and the script (spec 11 part 2, decision 0340): the actions a script may call,
// the kinds of their arguments, the window's checks, what only a person may do, the ids a request names and the run
// itself are the app's (src/renderer/src/store/projectActions.ts). scripts/edit-project.mjs keeps its command and its
// contract and imports them; the assistant's proposals run the same list on a store beside the window's.
// Known answers on an invented shelf unit "Musterregal":
//  - the script's ACTIONS is the app's list, the very object, and the script holds no rule of its own;
//  - a run on a store beside the window's leaves the window's project untouched, the very object;
//  - the ids a run took are handed back, and the same actions run again with them make the same parts;
//  - what only a person may do is one rule with one sentence per case: a script and the assistant are refused a note
//    "accepted" on a finding in the same words; the assistant besides releases nothing and records no printed plan
//    set, which a script may (decision 0081);
//  - a refusal names its rule, and the store the run was on holds what the actions before it made;
//  - the assembly order (decision 0338): its two actions are on the list, neither door confirms an order, and an order
//    a person confirmed that a run changed is a suggestion again, said in the door's words.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { translator } from '../../scripts/lib/app.mjs'

const { ACTIONS } = await import('../../scripts/edit-project.mjs')
const { PROJECT_ACTIONS, ActionRefusal, checkActionCalls, runActions, orderAfterRun, editOutcome, personOnly } = await import('../../src/renderer/src/store/projectActions.ts')
const { useProjectStore, scratchProjectStore } = await import('../../src/renderer/src/store/useProjectStore.ts')
const { setDesignLockSource } = await import('../../src/renderer/src/store/designLock.ts')

const ROOT = new URL('../../', import.meta.url)
const de = JSON.parse(await readFile(new URL('src/renderer/src/i18n/de.json', ROOT), 'utf8'))
const en = JSON.parse(await readFile(new URL('src/renderer/src/i18n/en.json', ROOT), 'utf8'))
const t = await translator('de')
const tEn = await translator('en')

const board = (id, name, extra = {}) => ({ id, name, width: 600, height: 720, depth: 18, position: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', ...extra })
const musterregal = () => ({
  id: 'mr7k2p', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  assemblies: [{ id: 'regal', name: 'Regal', visible: true, joints: [], boards: [
    board('seite-l', 'Seite links', { partNo: 1 }), board('seite-r', 'Seite rechts', { partNo: 2, position: { x: 582, y: 0, z: 0 } }),
    board('boden', 'Boden', { partNo: 3, width: 564, height: 18, depth: 300, position: { x: 18, y: 0, z: 0 } })
  ] }]
})
const fachboden = { name: 'Fachboden', width: 564, height: 18, depth: 280, position: { x: 18, y: 360, z: 0 }, materialId: 'spanplatte' }
const ctx = (door, more = {}) => ({ t, lang: 'de', door, mac: false, ...more })

test('the script\'s list is the app\'s, the very object, and the script holds no rule of its own', async () => {
  assert.equal(ACTIONS, PROJECT_ACTIONS)
  assert.ok(Object.isFrozen(PROJECT_ACTIONS))
  for (const name of Object.keys(PROJECT_ACTIONS)) assert.equal(typeof useProjectStore.getState()[name], 'function', `${name} is a store action`)
  const script = await readFile(new URL('scripts/edit-project.mjs', ROOT), 'utf8')
  assert.match(script, /export const ACTIONS = PROJECT_ACTIONS/)
  for (const rule of ['function checkArg', 'function personOnly', 'function uiCheck', 'function namedIds', 'function roomRepairs', 'Object.freeze(']) {
    assert.ok(!script.includes(rule), `the script still has ${rule}`)
  }
  // nor does any other module of the window: the list is in one place
  const door = await readFile(new URL('src/renderer/src/store/projectActions.ts', ROOT), 'utf8')
  assert.match(door, /export const PROJECT_ACTIONS = Object\.freeze\(\{/)
})

test('a run on a store beside the window\'s leaves the window\'s project the very object it was', () => {
  useProjectStore.getState().loadProject(musterregal())
  const mine = useProjectStore.getState().project
  const past = useProjectStore.temporal.getState().pastStates.length
  const scratch = scratchProjectStore(mine)
  const runs = runActions(scratch, [{ action: 'updateBoard', args: ['regal', 'boden', { width: 580 }] }, { action: 'addBoard', args: ['regal', fachboden] }], ctx('assistant'))
  assert.equal(useProjectStore.getState().project, mine)
  assert.equal(useProjectStore.temporal.getState().pastStates.length, past, 'no undo step in the window')
  const after = scratch.getState().project
  assert.equal(after.assemblies[0].boards.find((b) => b.id === 'boden').width, 580)
  assert.equal(after.assemblies[0].boards.length, 4)
  // the rules of the store hold there too: the new part has its number
  assert.equal(after.assemblies[0].boards[3].partNo, 4)
  assert.deepEqual(runs.map((r) => r.action), ['updateBoard', 'addBoard'])
  assert.equal(runs[1].returned, after.assemblies[0].boards[3].id)
  assert.deepEqual(runs[1].ids, [runs[1].returned], 'the id the store took is handed back')
})

test('the same actions run again with the ids of the first run make the same parts', () => {
  const actions = [{ action: 'addAssemblyWithBoards', args: ['Aufsatz', [{ ...fachboden, name: 'Deckel' }, { ...fachboden, name: 'Rückwand' }]] }, { action: 'duplicateBoard', args: ['regal', 'boden'] }]
  const first = scratchProjectStore(useProjectStore.getState().loadProject(musterregal()) && useProjectStore.getState().project)
  const runs = runActions(first, actions, ctx('assistant'))
  assert.equal(runs[0].ids.length, 3, 'the assembly and its two parts')
  const again = scratchProjectStore(useProjectStore.getState().project)
  runActions(again, actions, ctx('assistant', { ids: runs.map((r) => r.ids) }))
  const ids = (p) => p.assemblies.flatMap((a) => [a.id, ...a.boards.map((b) => b.id)])
  assert.deepEqual(ids(again.getState().project), ids(first.getState().project))
  // without them the ids are random: another run makes other parts
  const other = scratchProjectStore(useProjectStore.getState().project)
  runActions(other, actions, ctx('assistant'))
  assert.notDeepEqual(ids(other.getState().project), ids(first.getState().project))
})

test('what only a person may do is one rule: the same sentence for a script and the assistant, and more for the assistant', () => {
  const accepted = ['statics:boden', { state: 'accepted', text: 'so gewollt' }]
  for (const [words, lang] of [[t, de], [tEn, en]]) {
    assert.equal(personOnly('setFindingNote', accepted, words, 'script'), lang.door.acceptIsDecision)
    assert.equal(personOnly('setFindingNote', accepted, words, 'assistant'), lang.door.acceptIsDecision, 'the sentence the script gives')
    assert.equal(personOnly('setFindingNote', ['statics:boden', { state: 'seen' }], words, 'assistant'), lang.door.noNote)
    assert.equal(personOnly('setFindingNote', ['statics:boden', null], words, 'assistant'), null, 'a note of an earlier version may go')
    // releasing is a person's: the assistant has no way to it; a script may, as before (decision 0081)
    assert.equal(personOnly('setReleased', [true], words, 'assistant'), lang.door.releaseByPerson)
    assert.equal(personOnly('setReleased', [false], words, 'assistant'), lang.door.releaseByPerson)
    assert.equal(personOnly('setReleased', [true], words, 'script'), null)
    assert.equal(personOnly('recordPlanSet', [], words, 'assistant'), lang.door.planSetByPerson)
    assert.equal(personOnly('recordPlanSet', [], words, 'script'), null)
  }
  assert.match(de.door.acceptIsDecision, /eine Person entscheidet/)
  // through the run: refused as a rule, with the sentence, and nothing changed
  const scratch = scratchProjectStore(useProjectStore.getState().project)
  const before = scratch.getState().project
  assert.throws(() => runActions(scratch, [{ action: 'setReleased', args: [true] }], ctx('assistant')),
    (err) => err instanceof ActionRefusal && err.code === 'rule' && err.message === de.door.releaseByPerson)
  assert.equal(scratch.getState().project, before)
  assert.doesNotThrow(() => runActions(scratchProjectStore(before), [{ action: 'setReleased', args: [true] }], ctx('script')))
})

test('a refusal names its rule; the actions before it stand in the store the run was on, which is dropped', () => {
  useProjectStore.getState().loadProject(musterregal())
  const mine = useProjectStore.getState().project
  const refused = (actions, door = 'assistant') => {
    const scratch = scratchProjectStore(mine)
    try { runActions(scratch, actions, ctx(door)) } catch (err) { assert.ok(err instanceof ActionRefusal, String(err)); return { err, scratch } }
    assert.fail('not refused')
  }
  assert.throws(() => checkActionCalls([{ action: 'loadProject', args: [] }], 'assistant'), (err) => err.code === 'unknown-action' && /the assistant may propose/.test(err.message))
  assert.throws(() => checkActionCalls([{ action: 'loadProject', args: [] }]), (err) => err.code === 'unknown-action' && /a script may call/.test(err.message))
  assert.throws(() => checkActionCalls([]), (err) => err.code === 'invalid-request')
  assert.equal(refused([{ action: 'updateBoard', args: ['regal', 'fehlt', { width: 1 }] }]).err.code, 'invalid-request')
  assert.equal(refused([{ action: 'updateBoard', args: ['regal', 'boden', { width: 564 }] }]).err.message, 'Aktion 1 (updateBoard) ändert nichts.')
  assert.equal(refused([{ action: 'addBoard', args: ['regal', { ...fachboden, id: 'boden' }] }]).err.message, 'Aktion 1 (addBoard), part: die Kennung „boden“ ist schon vergeben.')
  assert.equal(refused([{ action: 'updateBoard', args: ['regal', 'boden', { width: -5 }] }]).err.message, de.designLock.outOfRange)
  const second = refused([{ action: 'updateBoard', args: ['regal', 'boden', { width: 580 }] }, { action: 'setParameter', args: ['Höhe', 700] }])
  assert.equal(second.err.message, de.store.paramInvalidName)
  assert.deepEqual(second.err.details, ['2: setParameter'])
  assert.equal(second.scratch.getState().project.assemblies[0].boards[2].width, 580)
  assert.equal(useProjectStore.getState().project, mine, 'the window\'s project is the very object still')
  // the design lock is the store's own rule: in the assembly workspace the run is refused in the window's sentence
  setDesignLockSource(() => 'assembly')
  try {
    assert.equal(refused([{ action: 'updateBoard', args: ['regal', 'boden', { width: 580 }] }]).err.message, de.designLock.change.replace('{{key}}', 'Ctrl+1'))
  } finally {
    setDesignLockSource(() => 'design')
  }
})

test('what a run made is said by id, and a run that changes nothing together is refused', () => {
  useProjectStore.getState().loadProject(musterregal())
  const loaded = useProjectStore.getState().project
  const scratch = scratchProjectStore(loaded)
  runActions(scratch, [{ action: 'updateBoard', args: ['regal', 'boden', { width: 580 }] }], ctx('assistant'))
  const out = editOutcome(loaded, scratch.getState().project, t, 'de')
  assert.deepEqual(out.changes.map((c) => c.text), ['Boden: Breite 564 → 580'])
  assert.equal(JSON.parse(out.content).assemblies[0].boards[2].width, 580)
  const back = scratchProjectStore(loaded)
  runActions(back, [{ action: 'updateBoard', args: ['regal', 'boden', { width: 580 }] }, { action: 'updateBoard', args: ['regal', 'boden', { width: 564 }] }], ctx('assistant'))
  assert.throws(() => editOutcome(loaded, back.getState().project, t, 'de'), (err) => err.code === 'no-op' && err.message === de.door.togetherNoOp)
})

test('the assembly order: neither a script nor the assistant confirms it, and an order a run changed is a suggestion again', () => {
  // (decision 0338) both actions are on the one list, with the kinds the script had
  assert.deepEqual(PROJECT_ACTIONS.applySuggestedSteps, ['objs'])
  assert.deepEqual(PROJECT_ACTIONS.setAssemblyOrderState, [['suggested', 'confirmed', null]])
  for (const [words, lang] of [[t, de], [tEn, en]]) {
    for (const door of ['script', 'assistant']) {
      assert.equal(personOnly('setAssemblyOrderState', ['confirmed'], words, door), lang.door.confirmOrderByPerson, `${door}: the sentence the script gives`)
      assert.equal(personOnly('setAssemblyOrderState', ['suggested'], words, door), null)
      assert.equal(personOnly('setAssemblyOrderState', [null], words, door), null)
      assert.equal(personOnly('applySuggestedSteps', [[]], words, door), null)
    }
  }
  assert.match(de.door.confirmOrderByPerson, /Bestätigen heißt, dass eine Person die Reihenfolge geprüft hat/)
  // a plan a person confirmed
  const planned = { ...musterregal(), assemblySteps: [{ id: 's1', title: 'Seiten', boardIds: ['seite-l', 'seite-r'] }, { id: 's2', title: 'Boden', boardIds: ['boden'] }], assemblyOrderState: 'confirmed' }
  useProjectStore.getState().loadProject(planned)
  const loaded = useProjectStore.getState().project
  assert.equal(loaded.assemblyOrderState, 'confirmed')
  // refused through the run, for both doors, and nothing changed
  for (const door of ['script', 'assistant']) {
    const scratch = scratchProjectStore({ ...loaded, assemblyOrderState: 'suggested' })
    assert.throws(() => runActions(scratch, [{ action: 'setAssemblyOrderState', args: ['confirmed'] }], ctx(door)),
      (err) => err instanceof ActionRefusal && err.code === 'rule' && err.message === de.door.confirmOrderByPerson)
    assert.equal(scratch.getState().project.assemblyOrderState, 'suggested')
  }
  // a run that changes the order: a suggestion again, said in the door's words; the window's project is untouched
  for (const door of ['script', 'assistant']) {
    const scratch = scratchProjectStore(loaded)
    runActions(scratch, [{ action: 'moveAssemblyStep', args: ['s2', 0] }], ctx(door))
    assert.equal(scratch.getState().project.assemblyOrderState, 'confirmed', 'the store keeps it: a person at the window may go on working')
    assert.deepEqual(orderAfterRun(scratch, loaded, t, door), { was: 'confirmed', now: 'suggested', text: de.door.orderAgain[door] })
    assert.equal(scratch.getState().project.assemblyOrderState, 'suggested')
    assert.deepEqual(scratch.getState().project.assemblySteps.map((s) => s.id), ['s2', 's1'])
  }
  assert.equal(useProjectStore.getState().project, loaded)
  // a title is no part of the order: the confirmation stays
  const titled = scratchProjectStore(loaded)
  runActions(titled, [{ action: 'updateAssemblyStep', args: ['s1', { title: 'Beide Seiten' }] }], ctx('assistant'))
  assert.equal(orderAfterRun(titled, loaded, t, 'assistant'), null)
  assert.equal(titled.getState().project.assemblyOrderState, 'confirmed')
})
