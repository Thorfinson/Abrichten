// Build: talk, measurements, options (spec 11 part 7; decision 0366). This file is the window without a view, with a
// bridge that stands in for the main process; the tools are run by name, as a conversation runs them. Invented data:
// a shelf unit "Musterregal" — two sides, a bottom, a rail that lies 8 mm deep in the left side (a collision), one key
// dimension between the sides, an unticked assembly — in a room with one wall.
// Known answers:
//  - a measurement the person gives becomes a proposal for the place the app has for it: a value of the room with the
//    status "measured" and the person named as its source, the value before it kept in its history; a part's size as
//    measured after machining, a record beside the design; or an entry of the kind "measurement" with the person's
//    own words. Nothing is changed before the person accepts;
//  - an option is a variant: a copy of an assembly that does not count, with the change made on the copy; the card
//    shows what the checks would say if it counted in place of the original; accepted, nothing that counts changed;
//  - two options are compared by what the checks say, and nothing is chosen;
//  - a proposal that changes parts a decision in force points at says so and names the entry (decision 0193).
import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'

const written = []
const NAME = 'Musterregal.abrichten.entwurf.json'
globalThis.document = { querySelector: () => null }
globalThis.window = {
  location: { search: '' }, document: globalThis.document, addEventListener() {}, removeEventListener() {},
  electronAPI: { designWrite: async (target, content, expected) => { written.push({ target, content, expected }); return { hash: `h${written.length}`, name: NAME } } }
}

const { translator, WORDS } = await import('../../scripts/lib/app.mjs')
const { useProjectStore } = await import('../../src/renderer/src/store/useProjectStore.ts')
const { useUIStore } = await import('../../src/renderer/src/store/useUIStore.ts')
const { setDesignLockSource } = await import('../../src/renderer/src/store/designLock.ts')
const { projectFileContent } = await import('../../src/shared/projectFile.ts')
const { useDesignStore, OFF } = await import('../../src/renderer/src/design/useDesignStore.ts')
const model = await import('../../src/renderer/src/design/designModel.ts')
const { runAssistantTool, acceptProposal, discardProposal, pendingProposals } = await import('../../src/renderer/src/assistant/run.ts')
const { useProposals } = await import('../../src/renderer/src/assistant/proposals.ts')
const { assistantTools } = await import('../../src/renderer/src/assistant/tools.ts')
const sources = await import('../../src/renderer/src/assistant/sources.ts')
const { countingIds } = await import('../../src/renderer/src/utils/variants.ts')
const { pairedByName, variantCopy, withVariantInPlace } = await import('../../src/renderer/src/utils/variantCopy.ts')
const { keyDimensionChecks } = await import('../../src/renderer/src/utils/keyDims.ts')
const { undo } = await import('../../src/renderer/src/services/history.ts')

const de = await translator('de')
const TARGET = '/Werkstatt/Projekte/Musterregal.abrichten.json'
const TODAY = (() => { const n = new Date(); return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}` })()
const board = (id, name, w, h, d, x, y, z, extra = {}) => ({ id, name, width: w, height: h, depth: d, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex-birke', color: '#d2b48c', ...extra })
const v = (value, status = 'measured') => ({ value, status })
const musterregal = () => ({
  id: 'mr', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  assemblies: [
    { id: 'r', name: 'Regal', visible: true, boards: [
      board('links', 'Seite links', 18, 720, 300, 0, 0, 0, { grainDirection: 'height' }), board('rechts', 'Seite rechts', 18, 720, 300, 582, 0, 0, { grainDirection: 'height' }),
      board('boden', 'Boden', 564, 18, 300, 18, 0, 0, { grainDirection: 'width', cutouts: [{ id: 'kabel', shape: 'circle', x: 100, z: 100, width: 40, depth: 40 }] }),
      // lies 8 mm deep in the left side: a collision
      board('leiste', 'Leiste', 200, 40, 20, 10, 100, 280)
    ], joints: [{ id: 'j1', type: 'screw', boardA: 'boden', boardB: 'links', position: { x: 18, y: 9, z: 150 }, fasteners: [{ id: 'f1', type: 'wood_screw', diameter: 4, length: 40, quantity: 2, headType: 'countersunk', material: 'steel' }] }] },
    { id: 'z', name: 'Zusatz', visible: false, joints: [], boards: [board('extra', 'Brett', 400, 18, 300, 1200, 500, 0)] }
  ],
  keyDimensions: [{ id: 'kd-licht', name: 'Lichte Breite', a: { boardId: 'links', face: '+x' }, b: { boardId: 'rechts', face: '-x' }, target: 564, minus: 1, plus: 1 }],
  room: { elements: [{ id: 'wand', kind: 'wall', name: 'Rückwand', position: { x: v(0), y: v(0), z: v(-100) }, width: { value: 3000, status: 'estimated', source: 'Skizze' }, height: v(2500), depth: v(100), facing: '+z' }] }
})
const store = () => useProjectStore.getState()
const pending = () => pendingProposals()
const past = () => useProjectStore.temporal.getState().pastStates.length
const design = () => useDesignStore.getState().design
const part = (id, p = store().project) => p.assemblies.flatMap((a) => a.boards).find((b) => b.id === id)

beforeEach(() => {
  written.length = 0
  setDesignLockSource(() => useUIStore.getState().workspace)
  useUIStore.getState().setWorkspace('design')
  for (const p of pending()) useProposals.getState().settle(p.id, 'discarded')
  store().loadProject(musterregal())
  useUIStore.setState({ projectFile: { path: TARGET, target: TARGET, hash: 'p' }, exportStatus: '', selectedBoardIds: [] })
  useDesignStore.setState({ ...OFF, status: 'loaded', name: NAME, hash: 'e', projectTarget: TARGET, design: model.emptyDesign('mr'), findings: null })
  sources.beginRun([])
})

test('a measured value of the room: proposed with the status "measured" and the person as its source; the value before it stays in its history', async () => {
  const before = store().project
  const wording = 'Die Rückwand ist 2412 mm breit, eben nachgemessen.'
  const told = await runAssistantTool('propose_measurement', { wording, mm: 2412, room: { element_id: 'wand', value: 'width' } })
  assert.equal(told.ok, true, told.text)
  assert.equal(store().project, before, 'a proposal changes nothing')
  const [p] = pending()
  assert.deepEqual([p.kind, p.title, p.actions.map((a) => a.action)], ['design', de('measurement.roomTitle', { element: 'Rückwand' }), ['setRoomElement']])
  assert.ok(p.notes.includes(de('measurement.roomNote', { wording })), p.notes.join('\n'))
  assert.deepEqual(await acceptProposal(p.id), { ok: true, text: de('proposal.accepted') })
  const width = store().project.room.elements[0].width
  assert.deepEqual([width.value, width.status], [2412, 'measured'])
  assert.equal(width.source, de('measurement.source', { date: TODAY, wording }), 'the person is named as the source, with their words')
  assert.deepEqual(width.history, [{ value: 3000, status: 'estimated', source: 'Skizze' }], 'the value it replaces is kept, never used')
  assert.deepEqual(store().project.room.elements[0].height, v(2500), 'every other value is as it was')
  // one undo step, like any other proposal
  undo()
  assert.equal(store().project, before)

  // a position can say which side of the element the number gives
  const at = await runAssistantTool('propose_measurement', { wording: 'Mitte Wand bei 1500', mm: 1500, room: { element_id: 'wand', value: 'position.x', at: 'middle' } })
  assert.deepEqual(pending().at(-1).after.room.elements[0].position.x, { value: 1500, status: 'measured', source: de('measurement.source', { date: TODAY, wording: 'Mitte Wand bei 1500' }), at: 'middle', history: [v(0)] })
  await discardProposal(at.proposalId)

  // what is no place of the room is refused, in words the assistant can act on; nothing is proposed
  for (const [input, why] of [
    [{ wording, mm: 5, room: { element_id: 'tuer', value: 'width' } }, /no room element tuer/],
    [{ wording, mm: 5, room: { element_id: 'wand', value: 'keepFree.depth' } }, /Rückwand has no value "keepFree\.depth"\. Its values: position\.x, position\.y, position\.z, width, height, depth\./],
    [{ wording, room: { element_id: 'wand', value: 'width' } }, /"mm" is needed/],
    [{ wording, mm: 5, room: { element_id: 'wand', value: 'width' }, part: { part_id: 'boden', size: 'width' } }, /one place/],
    [{ mm: 5, room: { element_id: 'wand', value: 'width' } }, /person's own words are needed/]
  ]) {
    const refused = await runAssistantTool('propose_measurement', input)
    assert.equal(refused.ok, false, JSON.stringify(input))
    assert.match(refused.text, why)
  }
  assert.deepEqual(pending(), [])
})

test('a part\'s size as measured after machining: a record beside the design, the part keeps its size in the model', async () => {
  const wording = 'Der Boden ist nach dem Zuschnitt 563,5 mm breit.'
  const told = await runAssistantTool('propose_measurement', { wording, mm: 563.5, part: { part_id: 'boden', size: 'width' } })
  assert.equal(told.ok, true, told.text)
  const [p] = pending()
  assert.deepEqual(p.actions, [{ action: 'setMeasured', args: ['boden', { width: 563.5 }] }])
  assert.equal(p.title, de('measurement.partTitle', { part: 'Regal 3 Boden' }))
  assert.ok(p.notes.includes(de('measurement.partNote', { wording })))
  assert.equal(store().project.measured, undefined)
  await acceptProposal(p.id)
  assert.deepEqual(store().project.measured, { boden: { width: 563.5 } })
  assert.equal(part('boden').width, 564, 'the model keeps its size: the record is of the workpiece')
  // a second size of the same part is added to its record
  const more = await runAssistantTool('propose_measurement', { wording: 'und 18,2 dick', mm: 18.2, part: { part_id: 'boden', size: 'height' } })
  await acceptProposal(more.proposalId)
  assert.deepEqual(store().project.measured, { boden: { width: 563.5, height: 18.2 } })
  assert.equal((await runAssistantTool('propose_measurement', { wording, mm: 5, part: { part_id: 'nicht-da', size: 'width' } })).ok, false)
  assert.equal((await runAssistantTool('propose_measurement', { wording, mm: 5, part: { part_id: 'boden', size: 'thickness' } })).ok, false)
})

test('a measurement the model has no place for is an entry with the person\'s own words, proposed like any other', async () => {
  const wording = 'Die Fuge an der Wand ist 9 mm.'
  const told = await runAssistantTool('propose_measurement', { wording, part_ids: ['links'] })
  assert.equal(told.ok, true, told.text)
  assert.match(told.text, /The model has no place for this value/)
  assert.deepEqual(written, [])
  const [p] = pending()
  assert.deepEqual([p.kind, p.title], ['entries', de('measurement.entryTitle')])
  assert.deepEqual(p.entries, [{ what: 'added', id: 'E1', kind: 'Messung', status: 'vorgeschlagen', statement: wording, points: ['Regal 1 Seite links'] }])
  await acceptProposal(p.id)
  const e1 = design().entries[0]
  assert.deepEqual([e1.kind, e1.status, e1.statement, e1.wording, e1.known, e1.date], ['measurement', 'proposed', wording, wording, 'measured', TODAY])
  assert.deepEqual([e1.provenance.source, e1.provenance.sourceKind], [de('measurement.entrySource'), 'site'], 'the person is named as the source')
  assert.equal(model.entryDoor(e1), 'assistant', 'entered by the assistant, not confirmed in the window, until the person confirms it')
})

test('an option is a variant: a copy that does not count, changed; the card compares it with the original by the checks', async () => {
  const before = store().project
  const bytes = projectFileContent(before)
  const told = await runAssistantTool('propose_variant', {
    title: 'Leiste neben die Seite', assembly_id: 'r',
    changes: [{ action: 'updateBoard', args: ['r', 'leiste', { position: { x: 18, y: 100, z: 280 } }] }, { action: 'removeJoint', args: ['r', 'j1'] }]
  })
  assert.equal(told.ok, true, told.text)
  assert.equal(store().project, before)
  const [p] = pending()
  const variantId = p.after.assemblies.at(-1).id
  const mark = variantId.slice(0, -'-r'.length)
  assert.match(variantId, /^v[A-Za-z0-9]{1,4}-r$/)
  // every part of the copy is new, in an assembly that does not count; no part of the original is touched
  assert.deepEqual(p.parts.map((c) => [c.what, c.id, c.counts]), ['links', 'rechts', 'boden', 'leiste'].map((id) => ['added', `${mark}-${id}`, false]))
  const variant = p.after.assemblies.at(-1)
  assert.deepEqual([variant.name, variant.visible], ['Regal (Variante)', false])
  assert.deepEqual(part(`${mark}-leiste`, p.after).position, { x: 18, y: 100, z: 280 }, 'the change, written for the original, is made on the copy')
  assert.deepEqual(part('leiste', p.after), part('leiste'), 'the original is the very part it was')
  assert.deepEqual(variant.boards[2].cutouts.map((c) => c.id), [`${mark}-kabel`], 'a cut-out of a copy has an id of its own')
  assert.deepEqual(variant.joints, [], 'the joint was copied and then removed in the copy, by its original\'s id')
  assert.deepEqual(p.after.assemblies[0].joints.map((j) => j.id), ['j1'])
  assert.deepEqual(countingIds(p.after), countingIds(before), 'exactly the assemblies that counted still do')
  // the effect is the comparison: what the checks would say if the variant stood in place of the original, each copy
  // read as the part it copies — so only what differs is said
  assert.ok(p.notes.includes(de('variant.note', { variant: 'Regal (Variante)', original: 'Regal' })), p.notes.join('\n'))
  assert.ok(p.effect.gone.some((f) => f.key === 'collision:leiste:links'), 'the collision the option avoids')
  assert.ok([...p.effect.gone, ...p.effect.come, ...p.effect.changed.map((c) => c.after)].every((f) => !f.key.includes(mark)), 'no finding is told by a copy\'s id: the parts are compared one by one')
  assert.ok(p.effect.come.every((f) => !/^collision:/.test(f.key)), JSON.stringify(p.effect.come))
  assert.deepEqual(p.effect.keyDimensions, [], 'the key dimension is read on the copies and holds as before')
  assert.match(told.text, /The effect below is the comparison, not what accepting does/)
  assert.match(told.text, /\{collision:leiste:links\}/)

  // accepted: the variant is in the model, one undo step, and nothing that counts changed
  const steps = past()
  assert.deepEqual(await acceptProposal(p.id), { ok: true, text: de('proposal.accepted') })
  assert.equal(past(), steps + 1)
  assert.deepEqual(store().project.assemblies.map((a) => [a.id, a.visible]), [['r', true], ['z', false], [variantId, false]])
  assert.deepEqual(store().project.assemblies[0], before.assemblies[0])
  assert.deepEqual(keyDimensionChecks(store().project).map((c) => [c.dim.id, c.state]), keyDimensionChecks(before).map((c) => [c.dim.id, c.state]))
  undo()
  assert.equal(projectFileContent(store().project), bytes)
})

test('what is no variant is refused, and nothing is proposed', async () => {
  const change = [{ action: 'updateBoard', args: ['r', 'leiste', { position: { x: 18, y: 100, z: 280 } }] }]
  for (const [input, why] of [
    [{ assembly_id: 'nicht-da', changes: change }, /Not an assembly of the project/],
    [{ assembly_id: 'z', changes: change }, /Zusatz does not count/],
    [{ assembly_id: 'r', changes: [] }, /needs its changes/],
    [{ assembly_id: 'r', name: 'Zusatz', changes: change }, /is called "Zusatz" already/],
    // a change that the store refuses refuses the whole proposal, in the store's words
    [{ assembly_id: 'r', changes: [{ action: 'setReleased', args: [true] }] }, new RegExp(WORDS.de.door.releaseByPerson.slice(0, 40))]
  ]) {
    const refused = await runAssistantTool('propose_variant', input)
    assert.equal(refused.ok, false, JSON.stringify(input))
    assert.match(refused.text, why)
  }
  // an assembly with sub-assemblies is not copied
  store().addAssembly('Fach', 'r')
  const nested = await runAssistantTool('propose_variant', { assembly_id: 'r', changes: change })
  assert.match(nested.text, /has sub-assemblies, which a variant does not copy/)
  assert.deepEqual(pending(), [])
  // where the design is read only, no variant is proposed
  useUIStore.getState().setWorkspace('assembly')
  const locked = await runAssistantTool('propose_variant', { assembly_id: 'r', changes: change })
  assert.equal(locked.ok, false)
  assert.deepEqual(pending(), [])
})

test('two options are compared by what the checks say; nothing is chosen', async () => {
  const made = await runAssistantTool('propose_variant', { assembly_id: 'r', name: 'Regal B', changes: [{ action: 'updateBoard', args: ['r', 'leiste', { position: { x: 18, y: 100, z: 280 } }] }] })
  await acceptProposal(made.proposalId)
  const variantId = store().project.assemblies.at(-1).id
  const before = store().project
  const told = await runAssistantTool('compare_options', { counting: [variantId] })
  assert.equal(told.ok, true, told.text)
  assert.equal(store().project, before, 'read only')
  assert.deepEqual(pending(), [])
  assert.match(told.text, /^option A: Regal \(the model as it is\)\noption B: Regal B\n/)
  assert.match(told.text, /Regal B is read in place of Regal: a part of Regal B is compared with the part of the same name in Regal, .* \(4 of 4 parts have one; a part without one is new or gone\)\./)
  assert.match(told.text, /- findings that would go \(1\):\n\s+- \[critical\] .*\{collision:leiste:links\}/)
  assert.match(told.text, /- findings that would come \(0\):/)
  assert.match(told.text, /- key dimensions that would move \(0\):/)
  // the other way round, the collision is what the first option has and the second has not
  const back = await runAssistantTool('compare_options', { counting_a: [variantId], counting: ['r'] })
  assert.match(back.text, /- findings that would come \(1\):\n\s+- \[critical\] .*\{collision:/)
  // with "full", every output compared as well
  const full = await runAssistantTool('compare_options', { counting: [variantId], full: true })
  assert.match(full.text, /every output and check, A against B:/)
  for (const bad of [{}, { counting: [] }, { counting: ['nicht-da'] }]) assert.equal((await runAssistantTool('compare_options', bad)).ok, false, JSON.stringify(bad))
})

test('the copy of an assembly, and the model with a variant counting in its place', () => {
  const p = store().project
  let n = 0
  const copy = variantCopy(p.assemblies[0], 'v1', () => `neu${++n}`)
  assert.equal(copy.id, 'v1-r')
  assert.deepEqual(copy.boards.map((b) => b.id), ['v1-links', 'v1-rechts', 'v1-boden', 'v1-leiste'])
  assert.ok(copy.boards.every((b) => !('partNo' in b)), 'a copy takes its own part number')
  assert.deepEqual(copy.joints.map((j) => [j.id, j.boardA, j.boardB, j.fasteners.map((f) => f.id)]), [['v1-j1', 'v1-boden', 'v1-links', ['neu1']]])
  assert.deepEqual([...copy.ids].filter(([from]) => ['r', 'kabel', 'j1'].includes(from)), [['r', 'v1-r'], ['kabel', 'v1-kabel'], ['j1', 'v1-j1']])
  // an id that would be no id a request may name gets a fresh one
  const long = variantCopy({ ...p.assemblies[0], id: 'x'.repeat(62) }, 'v1', () => 'frisch')
  assert.equal(long.id, 'frisch')
  // by name: the parts of two assemblies that stand for each other, where a name is once in both
  assert.deepEqual([...pairedByName(p.assemblies[0], { boards: copy.boards })], [['links', 'v1-links'], ['rechts', 'v1-rechts'], ['boden', 'v1-boden'], ['leiste', 'v1-leiste']])
  assert.deepEqual([...pairedByName({ boards: [board('a', 'Boden', 1, 1, 1, 0, 0, 0), board('b', 'Boden', 1, 1, 1, 0, 0, 0)] }, p.assemblies[0])], [], 'a name that is there twice pairs nothing')
  // in place of the original: the variant's parts under the ids and numbers of what they copy, the variant left out;
  // a part of the variant that copies none keeps its id, and the model given is not touched
  const moved = copy.boards.map((b) => (b.id === 'v1-leiste' ? { ...b, position: { x: 18, y: 100, z: 280 } } : b))
  const withCopy = { ...p, assemblies: [...p.assemblies, { id: copy.id, name: 'Kopie', visible: false, boards: [...moved, board('v1-neu', 'Fachboden', 564, 18, 280, 18, 400, 0)], joints: copy.joints }] }
  const swapped = withVariantInPlace(withCopy, 'r', copy.id, copy.ids)
  assert.deepEqual(swapped.assemblies.map((a) => a.id), ['r', 'z'])
  assert.deepEqual(swapped.assemblies[0].boards.map((b) => [b.id, b.partNo]), [['links', 1], ['rechts', 2], ['boden', 3], ['leiste', 4], ['v1-neu', undefined]])
  assert.deepEqual(swapped.assemblies[0].boards[3].position, { x: 18, y: 100, z: 280 })
  assert.deepEqual(swapped.assemblies[0].boards[2].cutouts.map((c) => c.id), ['kabel'])
  assert.deepEqual(swapped.assemblies[0].joints.map((j) => [j.id, j.boardA, j.boardB]), [['j1', 'boden', 'links']])
  assert.deepEqual(countingIds(swapped), ['r'])
  assert.equal(swapped.keyDimensions, p.keyDimensions, 'a key dimension names the parts it always did')
  assert.equal(withCopy.assemblies[0], p.assemblies[0])
  assert.equal(withVariantInPlace(p, 'r', 'nicht-da', copy.ids), p)
})

test('a proposal that changes parts a decision in force points at says so and names the entry; only the person supersedes it', async () => {
  const ctx = { project: store().project, at: '2026-03-01', agent: 'person', by: 'Planerin', via: 'window' }
  let d = model.applyDesignAction(model.emptyDesign('mr'), 'addEntry', [{ kind: 'decision', statement: 'Der Boden ist 18 mm dick', reason: 'Wie die Seiten.', status: 'decided', links: [{ kind: 'part', id: 'boden' }] }], ctx).design
  d = model.applyDesignAction(d, 'addEntry', [{ kind: 'decision', statement: 'Die Leiste ist aus Buche', links: [{ kind: 'part', id: 'leiste' }] }], ctx).design
  useDesignStore.setState({ design: d })
  const told = await runAssistantTool('propose_changes', { title: 'Boden dünner', actions: [{ action: 'updateBoard', args: ['r', 'boden', { height: 12 }] }, { action: 'updateBoard', args: ['r', 'leiste', { height: 30 }] }] })
  assert.equal(told.ok, true, told.text)
  const note = de('proposal.touchesInForce', { entries: 'E1 („Der Boden ist 18 mm dick“)' })
  assert.deepEqual(pending().at(-1).notes, [note], 'the proposed entry E2 is no decision in force and is not named')
  assert.ok(told.text.includes(note), told.text)
  // no tool supersedes or decides: the person does, in the entries panel
  const supersede = await runAssistantTool('propose_entries', { title: 'x', actions: [{ action: 'supersede', args: ['E2', 'E1'] }] })
  assert.equal(supersede.ok, false)
  assert.match(supersede.text, /Den Status eines Eintrags setzt eine Person/)
  // a change elsewhere says nothing
  await discardProposal(told.proposalId)
  const other = await runAssistantTool('propose_changes', { title: 'Seite', actions: [{ action: 'updateBoard', args: ['r', 'rechts', { position: { x: 592, y: 0, z: 0 } }] }] })
  assert.deepEqual(pending().at(-1).notes, [])
  await discardProposal(other.proposalId)
})

test('the tools say which to use when, and the words exist in both languages', () => {
  const tool = (name) => assistantTools().find((t) => t.name === name).description
  assert.match(tool('propose_measurement'), /Use this, not propose_changes, for what the person measured; never for a value from the web \(propose_values\)/)
  assert.match(tool('propose_values'), /For a value the person gives themselves use propose_changes or propose_measurement/)
  assert.match(tool('propose_variant'), /To change the design itself use propose_changes/)
  assert.match(tool('propose_variant'), /A suggestion that goes against a decision in force must say so and name the entry/)
  for (const lang of ['de', 'en']) {
    const w = WORDS[lang]
    for (const key of ['source', 'entrySource', 'roomTitle', 'partTitle', 'entryTitle', 'roomNote', 'partNote']) assert.equal(typeof w.measurement[key], 'string', `${lang} measurement.${key}`)
    for (const key of ['name', 'title', 'note']) assert.equal(typeof w.variant[key], 'string', `${lang} variant.${key}`)
    for (const key of ['readTheWeb_one', 'readTheWeb_other', 'touchesInForce', 'sourceTitle', 'sourceFileTitle', 'valuesTitle', 'estimatedValues', 'addFile']) assert.equal(typeof w.proposal[key], 'string', `${lang} proposal.${key}`)
    for (const key of ['ownWords', 'rule_one', 'rule_other', 'readAt', 'readAtUnknown', 'takeOver', 'takeOverTitle', 'proposed', 'notAnAddress']) assert.equal(typeof w.ai.source[key], 'string', `${lang} ai.source.${key}`)
  }
})
