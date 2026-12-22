// Guards the state of the assembly order (Project.assemblyOrderState, utils/assemblyOrderState, decision 0338): a plan
// says once whether its order is a suggestion or confirmed by a person, instead of a note on every step. "Suggest an
// order" marks it as a suggestion, a person confirms it in the window, a script can suggest and cannot confirm, and a
// file without the field says nothing about it. Also the one line the window says after a suggestion (decision 0337).
// Invented data: a shelf unit "Musterregal".
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { app, translator } from '../../scripts/lib/app.mjs'

const { editProject, ACTIONS } = await import('../../scripts/edit-project.mjs')
const { useProjectStore } = await app('renderer/src/store/useProjectStore.ts')
const { useUIStore } = await app('renderer/src/store/useUIStore.ts')
const { validateProject, KNOWN_FIELDS } = await app('renderer/src/utils/validateProject.ts')
const { describeLoadChanges, formatLoadChange } = await app('renderer/src/utils/loadChanges.ts')
const { projectFileContent } = await app('shared/projectFile.ts')
const { releaseSnapshot } = await app('renderer/src/utils/release.ts')
const { refusesChange } = await app('renderer/src/store/designLock.ts')
const { assemblyOrderStateOf, assemblyOrderLine, sameAssemblyOrder, cleanAssemblyOrderState, suggestionLine, suggestionCounts, ASSEMBLY_ORDER_STATES } =
  await app('renderer/src/utils/assemblyOrderState.ts')
const de = await translator('de'), en = await translator('en')

const board = (id, name, extra = {}) => ({ id, name, width: 600, height: 720, depth: 18, position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', color: '#d2b48c', ...extra })
const STEPS = [{ id: 's1', title: 'Seiten', boardIds: ['seite-l', 'seite-r'] }, { id: 's2', title: 'Boden', boardIds: ['boden'] }]
const musterregal = (extra = {}) => ({
  id: 'mr7k2p', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  assemblies: [{ id: 'regal', name: 'Regal', visible: true, boards: [
    board('seite-l', 'Seite links', { partNo: 1 }), board('seite-r', 'Seite rechts', { partNo: 2, position: { x: 582, y: 0, z: 0 } }),
    board('boden', 'Boden', { partNo: 3, width: 564, height: 18, depth: 300, position: { x: 18, y: 0, z: 0 } })
  ], joints: [] }],
  ...extra
})
const store = () => useProjectStore.getState()
const past = () => useProjectStore.temporal.getState().pastStates.length
const load = (extra) => { useUIStore.getState().setWorkspace('design'); store().loadProject(musterregal(extra)) }

test('the field holds one of two states; anything else is dropped and said, and a file without it says nothing', () => {
  assert.deepEqual([...ASSEMBLY_ORDER_STATES], ['suggested', 'confirmed'])
  assert.ok(KNOWN_FIELDS.project.has('assemblyOrderState'))
  for (const state of ASSEMBLY_ORDER_STATES) {
    const raw = musterregal({ assemblySteps: STEPS, assemblyOrderState: state })
    const p = validateProject(structuredClone(raw))
    assert.equal(p.assemblyOrderState, state)
    assert.deepEqual(describeLoadChanges(raw, p), [], `${state} is kept as it is`)
    assert.equal(JSON.parse(projectFileContent(p)).assemblyOrderState, state, 'and saved')
  }
  // a file of before: nothing is said, nothing is added, nothing is reported
  const old = musterregal({ assemblySteps: STEPS })
  const loaded = validateProject(structuredClone(old))
  assert.equal(loaded.assemblyOrderState, undefined)
  assert.deepEqual(describeLoadChanges(old, loaded), [])
  assert.equal('assemblyOrderState' in JSON.parse(projectFileContent(loaded)), false)
  assert.equal(assemblyOrderStateOf(loaded), undefined)
  assert.equal(assemblyOrderLine(loaded, de), undefined)
  // a value the app does not know: dropped, and the load report says so in both languages
  for (const bad of ['decided', true, 1, { state: 'confirmed' }]) {
    const raw = musterregal({ assemblySteps: STEPS, assemblyOrderState: bad })
    const p = validateProject(structuredClone(raw))
    assert.equal(p.assemblyOrderState, undefined)
    assert.equal(cleanAssemblyOrderState(bad), undefined)
    const said = describeLoadChanges(raw, p)
    assert.deepEqual(said.map((c) => [c.kind, c.where, c.field]), [['removed', 'Projekt', 'assemblyOrderState']])
    assert.match(formatLoadChange(said[0], 'de'), /Stand der Montagereihenfolge entfernt/)
    assert.match(formatLoadChange(said[0], 'en'), /state of the assembly order removed/)
  }
})

test('a plan shows its state only while it has steps, in one line for the window and the print', () => {
  const p = (extra) => validateProject(musterregal(extra))
  assert.equal(assemblyOrderStateOf(p({ assemblySteps: STEPS, assemblyOrderState: 'suggested' })), 'suggested')
  assert.equal(assemblyOrderStateOf(p({ assemblyOrderState: 'suggested' })), undefined, 'without steps there is no order to say it of')
  assert.equal(assemblyOrderLine(p({ assemblySteps: STEPS, assemblyOrderState: 'suggested' }), de), 'Reihenfolge vorgeschlagen, nicht bestätigt')
  assert.equal(assemblyOrderLine(p({ assemblySteps: STEPS, assemblyOrderState: 'confirmed' }), de), 'Reihenfolge bestätigt')
  assert.equal(assemblyOrderLine(p({ assemblySteps: STEPS, assemblyOrderState: 'suggested' }), en), 'Order suggested, not confirmed')
  assert.equal(assemblyOrderLine(p({ assemblySteps: STEPS, assemblyOrderState: 'confirmed' }), en), 'Order confirmed')
  for (const t of [de, en]) for (const key of ['montage.order.confirm', 'montage.order.confirmTitle']) assert.notEqual(t(key, { shortcut: 'x' }), key)
})

test('applying a suggestion sets the steps and marks the order as a suggestion in one undo step; a person confirms it', () => {
  load()
  const n = past()
  store().applySuggestedSteps(STEPS)
  assert.deepEqual(store().project.assemblySteps.map((s) => s.id), ['s1', 's2'])
  assert.equal(store().project.assemblyOrderState, 'suggested')
  assert.equal(past(), n + 1, 'one undo step for both')
  store().setAssemblyOrderState('confirmed')
  assert.equal(store().project.assemblyOrderState, 'confirmed')
  assert.equal(past(), n + 2)
  // a person who goes on working on the steps keeps what they confirmed
  store().moveAssemblyStep('s2', 0)
  store().updateAssemblyStep('s1', { title: 'Seiten zuerst' })
  assert.equal(store().project.assemblyOrderState, 'confirmed')
  // a new suggestion is a suggestion again
  store().applySuggestedSteps([{ id: 'n1', title: 'Alles', boardIds: ['seite-l', 'seite-r', 'boden'] }])
  assert.equal(store().project.assemblyOrderState, 'suggested')
  // and undo takes it back to the confirmed plan
  useProjectStore.temporal.getState().undo()
  assert.equal(store().project.assemblyOrderState, 'confirmed')
  assert.deepEqual(store().project.assemblySteps.map((s) => s.id), ['s2', 's1'])
  // nothing said again: null takes the statement away; a value that is none changes nothing
  const before = store().project
  store().setAssemblyOrderState('decided')
  assert.equal(store().project, before)
  store().setAssemblyOrderState('confirmed')
  assert.equal(store().project, before, 'the same state again is no change')
  store().setAssemblyOrderState(null)
  assert.equal('assemblyOrderState' in store().project, false)
})

test('without steps there is no order: the state is not set, and it goes with the last step', () => {
  load()
  const before = store().project
  store().setAssemblyOrderState('suggested')
  assert.equal(store().project, before, 'nothing to say it of')
  store().applySuggestedSteps([])
  assert.equal(store().project.assemblyOrderState, undefined, 'an empty suggestion marks nothing')
  store().applySuggestedSteps(STEPS)
  store().removeAssemblyStep('s1')
  assert.equal(store().project.assemblyOrderState, 'suggested')
  store().removeAssemblyStep('s2')
  assert.equal('assemblyOrderState' in store().project, false, 'gone with the last step')
  store().addAssemblyStep('Von Hand')
  assert.equal(store().project.assemblyOrderState, undefined, 'steps made by hand say nothing about their order')
})

test('the state belongs to the plan: the assembly workspace sets it, and a release does not hold it', () => {
  load({ assemblySteps: STEPS })
  useUIStore.getState().setWorkspace('assembly')
  const before = store().project
  store().setAssemblyOrderState('suggested')
  assert.equal(store().project.assemblyOrderState, 'suggested', 'allowed in the assembly workspace')
  assert.ok(!refusesChange(before, store().project, 'assembly'))
  assert.ok(!refusesChange(before, store().project, 'manufacturing'))
  store().setAssemblyOrderState('confirmed')
  assert.equal(store().project.assemblyOrderState, 'confirmed')
  useUIStore.getState().setWorkspace('design')
  // what a release keeps of the project is the same with any state of the order
  const snap = (extra) => releaseSnapshot(validateProject(musterregal({ assemblySteps: STEPS, ...extra }))).fingerprint
  assert.equal(snap({ assemblyOrderState: 'suggested' }), snap({}))
  assert.equal(snap({ assemblyOrderState: 'confirmed' }), snap({}))
})

test('the same order is the same steps in the same sequence with the same parts, whatever they are called', () => {
  assert.ok(sameAssemblyOrder(STEPS, STEPS.map((s) => ({ ...s, title: 'Anders', note: 'Notiz' }))))
  assert.ok(sameAssemblyOrder(undefined, []))
  assert.ok(!sameAssemblyOrder(STEPS, [...STEPS].reverse()))
  assert.ok(!sameAssemblyOrder(STEPS, [STEPS[0], { ...STEPS[1], boardIds: [] }]))
  assert.ok(!sameAssemblyOrder(STEPS, [STEPS[0]]))
  assert.ok(!sameAssemblyOrder(STEPS, [{ ...STEPS[0], boardIds: ['seite-r', 'seite-l'] }, STEPS[1]]))
})

// ── A script can suggest and cannot confirm ─────────────────────────────────────

const sha = (b) => createHash('sha256').update(b).digest('hex')
async function setup(t, project) {
  const dir = await mkdtemp(join(tmpdir(), 'abrichten-order-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const file = join(dir, 'Musterregal.abrichten.json')
  await writeFile(file, projectFileContent(validateProject(project)))
  return { file, hash: sha(await readFile(file)) }
}
const written = async (file) => JSON.parse(await readFile(file, 'utf8'))
const run = (file, hash, actions, options) => editProject(file, { expectedSha256: hash, actions }, options)

test('a script can apply a suggestion and mark an order as one', async (t) => {
  assert.deepEqual(ACTIONS.applySuggestedSteps, ['objs'])
  assert.deepEqual(ACTIONS.setAssemblyOrderState, [['suggested', 'confirmed', null]])
  const { file, hash } = await setup(t, musterregal())
  const r = await run(file, hash, [{ action: 'applySuggestedSteps', args: [STEPS] }])
  assert.equal(r.ok, true, JSON.stringify(r.error))
  const after = await written(file)
  assert.equal(after.assemblyOrderState, 'suggested')
  assert.deepEqual(after.assemblySteps.map((s) => s.id), ['s1', 's2'])
  // steps made by hand, marked as a suggestion afterwards, and the statement taken away again
  const hand = await setup(t, musterregal({ assemblySteps: STEPS }))
  const marked = await run(hand.file, hand.hash, [{ action: 'setAssemblyOrderState', args: ['suggested'] }])
  assert.equal(marked.ok, true, JSON.stringify(marked.error))
  assert.equal((await written(hand.file)).assemblyOrderState, 'suggested')
  const cleared = await run(hand.file, marked.sha256After, [{ action: 'setAssemblyOrderState', args: [null] }])
  assert.equal(cleared.ok, true, JSON.stringify(cleared.error))
  assert.equal('assemblyOrderState' in (await written(hand.file)), false)
})

test('a script cannot confirm an order: refused with the reason, in both languages, and the file is byte-identical', async (t) => {
  const { file, hash } = await setup(t, musterregal({ assemblySteps: STEPS, assemblyOrderState: 'suggested' }))
  const before = await readFile(file)
  for (const [lang, words] of [['de', /Ein Skript kann die Montagereihenfolge nicht bestätigen.*im Fenster/], ['en', /A script cannot confirm the assembly order.*in the window/]]) {
    const r = await run(file, hash, [{ action: 'setAssemblyOrderState', args: ['confirmed'] }], { lang })
    assert.equal(r.ok, false)
    assert.equal(r.error.code, 'rule')
    assert.match(r.error.message, words)
    assert.deepEqual(await readFile(file), before)
  }
  // nor by a value of its own
  const odd = await run(file, hash, [{ action: 'setAssemblyOrderState', args: ['decided'] }])
  assert.equal(odd.error.code, 'invalid-request')
})

test('an order a person confirmed that a script changes is a suggestion again, and the result says so', async (t) => {
  const { file, hash } = await setup(t, musterregal({ assemblySteps: STEPS, assemblyOrderState: 'confirmed' }))
  // a new title changes no order: the confirmation stays
  const renamed = await run(file, hash, [{ action: 'updateAssemblyStep', args: ['s1', { title: 'Seiten zuerst' }] }])
  assert.equal(renamed.ok, true, JSON.stringify(renamed.error))
  assert.equal(renamed.assemblyOrder, undefined)
  assert.equal((await written(file)).assemblyOrderState, 'confirmed')
  // a step moved: the order is no longer what the person confirmed
  for (const [lang, words] of [['de', /wieder als Vorschlag, bis eine Person sie im Fenster bestätigt/], ['en', /a suggestion again until a person confirms it in the window/]]) {
    const moved = await run(file, renamed.sha256After, [{ action: 'moveAssemblyStep', args: ['s2', 0] }], { lang, dryRun: true })
    assert.equal(moved.ok, true, JSON.stringify(moved.error))
    assert.deepEqual([moved.assemblyOrder.was, moved.assemblyOrder.now], ['confirmed', 'suggested'])
    assert.match(moved.assemblyOrder.text, words)
    assert.ok(moved.changes.some((c) => c.field === 'assemblyOrderState'), 'and it is among the changes')
  }
  const moved = await run(file, renamed.sha256After, [{ action: 'assignBoardsToStep', args: [['boden'], 's1'] }])
  assert.equal(moved.ok, true, JSON.stringify(moved.error))
  assert.equal((await written(file)).assemblyOrderState, 'suggested')
})

// ── The one line after a suggestion ─────────────────────────────────────────────

test('the result of a suggestion is one line: the new plan, and the plan it replaced where there was one', () => {
  assert.equal(suggestionLine(de, { steps: 24, withSupport: 2 }, { steps: 31, withSupport: 5 }), 'Vorschlag: 24 Schritte · 2 mit Stütze · vorher 31 Schritte · 5 mit Stütze')
  assert.equal(suggestionLine(en, { steps: 24, withSupport: 2 }, { steps: 31, withSupport: 5 }), 'Suggestion: 24 steps · 2 with a support · before 31 steps · 5 with a support')
  // the first plan: nothing before; one step is one step
  assert.equal(suggestionLine(de, { steps: 1, withSupport: 0 }), 'Vorschlag: 1 Schritt · 0 mit Stütze')
  assert.equal(suggestionLine(en, { steps: 1, withSupport: 0 }, { steps: 0 }), 'Suggestion: 1 step · 0 with a support')
  // a number that is not known is left out, never said as 0
  assert.equal(suggestionLine(de, { steps: 12 }, { steps: 9 }), 'Vorschlag: 12 Schritte · vorher 9 Schritte')
  // parts that cannot be put in are said for both sides as soon as one side has any
  assert.equal(suggestionLine(de, { steps: 12, withSupport: 0, partsShutOut: 0 }, { steps: 9, withSupport: 1, partsShutOut: 2 }),
    'Vorschlag: 12 Schritte · 0 mit Stütze · 0 Teile ohne geraden Weg hinein · vorher 9 Schritte · 1 mit Stütze · 2 Teile ohne geraden Weg hinein')
  assert.equal(suggestionLine(en, { steps: 12, withSupport: 0, partsShutOut: 1 }, { steps: 9, withSupport: 1, partsShutOut: 0 }),
    'Suggestion: 12 steps · 0 with a support · 1 part without a straight way in · before 9 steps · 1 with a support · 0 parts without a straight way in')
  assert.equal(suggestionLine(de, { steps: 12, withSupport: 0, partsShutOut: 0 }, { steps: 9, withSupport: 1, partsShutOut: 0 }), 'Vorschlag: 12 Schritte · 0 mit Stütze · vorher 9 Schritte · 1 mit Stütze')
})

test('its numbers: the chosen order\'s own, the kept steps and the plan before from the checks at hand', () => {
  const suggested = { order: Array.from({ length: 5 }), withSupport: 1, shutOut: 0 }
  const states = [true, false, true, false].map((temporarySupport) => ({ temporarySupport }))
  const insertion = [{ step: 0, state: 'free' }, { step: 1, state: 'blocked' }, { step: 3, state: 'blocked' }, { step: 3, state: 'unknown' }]
  // a whole new plan for one of four steps
  assert.deepEqual(suggestionCounts(4, 0, suggested, { states, insertion }), { now: { steps: 5, withSupport: 1, partsShutOut: 0 }, before: { steps: 4, withSupport: 2, partsShutOut: 2 } })
  // suggested from the third step: the two kept steps count as they were checked
  assert.deepEqual(suggestionCounts(4, 2, suggested, { states, insertion }), { now: { steps: 7, withSupport: 2, partsShutOut: 1 }, before: { steps: 4, withSupport: 2, partsShutOut: 2 } })
  // the build states still being worked out: no number of supports is said for what they would have counted
  assert.deepEqual(suggestionCounts(4, 0, suggested, { insertion }), { now: { steps: 5, withSupport: 1, partsShutOut: 0 }, before: { steps: 4, partsShutOut: 2 } })
  assert.deepEqual(suggestionCounts(4, 2, suggested, { insertion }), { now: { steps: 7, partsShutOut: 1 }, before: { steps: 4, partsShutOut: 2 } })
  // no plan before: nothing to compare with; the suggestion without the statics: no supports said
  assert.deepEqual(suggestionCounts(0, 0, { order: [1, 2], shutOut: 0 }, { insertion: [] }), { now: { steps: 2, partsShutOut: 0 } })
})

// ── Where the state shows: the print, and the one place that confirms ───────────

const { assemblyInstructionDocument } = await app('renderer/src/utils/instructionDocument.ts')
const { orderStateHtml } = await app('renderer/src/utils/assemblyInstructions.ts')
const { binderHtml } = await app('renderer/src/utils/binder.ts')
const { workshopOutput } = await app('renderer/src/utils/machiningOutput.ts')
const { planSetSpecs } = await app('renderer/src/utils/planSet.ts')
const { releaseMarkOf } = await app('renderer/src/utils/releaseText.ts')
const { DEFAULT_BAR_SETTINGS } = await app('renderer/src/utils/barCutting.ts')
const { personOnly, PROJECT_ACTIONS } = await app('renderer/src/store/projectActions.ts')
const { readdir } = await import('node:fs/promises')

test('the printed instruction and the binder say the state once, in the window\'s words, and nothing for a plan that says nothing', () => {
  const occurrences = (html, words) => html.split(words).length - 1
  for (const [t, lang, words] of [[de, 'de', { suggested: 'Reihenfolge vorgeschlagen, nicht bestätigt', confirmed: 'Reihenfolge bestätigt' }], [en, 'en', { suggested: 'Order suggested, not confirmed', confirmed: 'Order confirmed' }]]) {
    for (const state of ['suggested', 'confirmed']) {
      const p = validateProject(musterregal({ assemblySteps: STEPS, assemblyOrderState: state }))
      assert.equal(assemblyOrderLine(p, t), words[state])
      assert.equal(orderStateHtml(p, t), `<p data-order-state="${state}">${words[state]}</p>`)
      const instruction = assemblyInstructionDocument(p, { t, lang, release: releaseMarkOf(p, t, lang) })
      // on the cover, before the first step's page, and nowhere else: not on every step
      assert.equal(occurrences(instruction, `data-order-state="${state}"`), 1, `${lang} ${state}`)
      assert.ok(instruction.indexOf(`data-order-state="${state}"`) < instruction.indexOf('<section class="step"'), 'on the cover')
      const binder = binderHtml(p, {
        sections: ['assembly'], date: new Date('2026-11-30T12:00:00Z'), sheet: { widthMm: 2800, heightMm: 2070, kerfMm: 3 }, bars: DEFAULT_BAR_SETTINGS,
        workshop: workshopOutput(p, t, lang), planSheets: planSetSpecs([]), planRevision: 'Rev. 1'
      }, { t, lang, release: releaseMarkOf(p, t, lang) })
      assert.equal(occurrences(binder, orderStateHtml(p, t)), 1, `the binder's assembly pages, ${lang} ${state}`)
    }
    // steps made by hand, a file of before: no line, in neither document
    const plain = validateProject(musterregal({ assemblySteps: STEPS }))
    assert.equal(orderStateHtml(plain, t), '')
    assert.ok(!assemblyInstructionDocument(plain, { t, lang, release: releaseMarkOf(plain, t, lang) }).includes('data-order-state'))
    // a state without steps is no state of an order
    assert.equal(orderStateHtml(validateProject(musterregal({ assemblyOrderState: 'suggested' })), t), '')
  }
  // the band says it in two words
  assert.deepEqual([de('montage.order.suggestedShort'), en('montage.order.suggestedShort')], ['Reihenfolge vorgeschlagen', 'Order suggested'])
})

test('only a person confirms: a script and the assistant are refused, and the window confirms in one place', async () => {
  // the two doors that are not a person get the sentence, whatever else they may do
  for (const door of ['script', 'assistant']) {
    assert.equal(personOnly('setAssemblyOrderState', ['confirmed'], de, door), de('door.confirmOrderByPerson'))
    assert.equal(personOnly('setAssemblyOrderState', ['suggested'], de, door), null)
  }
  assert.ok('setAssemblyOrderState' in PROJECT_ACTIONS)
  // in the window the order is confirmed by the overview's button and by nothing else: no other component, no hook,
  // no service calls the action with 'confirmed'
  const root = new URL('../../src/renderer/src/', import.meta.url)
  const callers = []
  const walk = async (dir) => {
    for (const entry of await readdir(new URL(dir, root), { withFileTypes: true })) {
      if (entry.isDirectory()) await walk(`${dir}${entry.name}/`)
      else if (/\.(ts|tsx)$/.test(entry.name) && /setAssemblyOrderState\(\s*'confirmed'\s*\)/.test(await readFile(new URL(`${dir}${entry.name}`, root), 'utf8'))) callers.push(`${dir}${entry.name}`)
    }
  }
  await walk('')
  assert.deepEqual(callers, ['components/panels/AssemblyLevels.tsx'])
  const overview = await readFile(new URL('components/panels/AssemblyLevels.tsx', root), 'utf8')
  // the button asks the design lock for the plan's own field, and shows the plan's line
  assert.match(overview, /useDesignLocked\('assemblyOrderState'\)/)
  assert.match(overview, /assemblyOrderLine\(project, /)
  // the assistant's tools name no way to confirm
  const tools = await readFile(new URL('assistant/reference.ts', root), 'utf8')
  assert.match(tools, /Only a person:/)
  assert.doesNotMatch(tools, /confirm_order|confirmOrder\b/)
})
