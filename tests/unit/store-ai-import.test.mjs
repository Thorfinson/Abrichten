// A new part a model made up, on its way into a proposal (spec 11 part 2, decision 0359). Until then a model wrote
// boards as a JSON block in its answer, which the conversation parsed and added to the project ("Apply"); now a new
// piece is a proposal like any other change, and what was the import's validation checks each new board before the
// store is asked (services/sketch-parser.ts boardOfModel, assistant/newBoards.ts withModelBoards):
//  - a size, a place or a turn given as text with an unambiguous unit becomes its number;
//  - anything else is refused with the field's name, never dropped or guessed;
//  - a material is an id the app or the project knows, or a word that names one; a word that names none, and no
//    material at all, refuses the board (before: chipboard and a note);
//  - a size outside what a model may propose is refused, never cut to fit;
//  - a board given whole and right comes out as it went in, field for field, so a proposal writes what a script
//    writes for the same action;
//  - through the tool: one refusal names every board that cannot be taken and nothing is proposed; a piece that can
//    be taken is one proposal, and accepted it is one undo step.
// And a chat kept before, whose answers held such a block, is read as the text it is.
import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { app } from '../../scripts/lib/app.mjs'

const { boardOfModel, findMaterialId, SIZE_RANGE } = await app('renderer/src/services/sketch-parser.ts')
const { withModelBoards } = await app('renderer/src/assistant/newBoards.ts')
const { validateProject } = await app('renderer/src/utils/validateProject.ts')
const { useProjectStore } = await app('renderer/src/store/useProjectStore.ts')
const { useUIStore } = await app('renderer/src/store/useUIStore.ts')
const { setDesignLockSource } = await app('renderer/src/store/designLock.ts')
const { runAssistantTool, acceptProposal, pendingProposals } = await app('renderer/src/assistant/run.ts')
const { useProposals } = await app('renderer/src/assistant/proposals.ts')
const { materials } = await app('renderer/src/data/materials.ts')

const whole = () => ({ id: 'fach', name: 'Fachboden', width: 574, height: 18, depth: 280, position: { x: 18, y: 500, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex-birke', color: '#ffffff', role: 'carcass' })
const reason = (raw, own) => { try { boardOfModel(raw, 'boards[0]', own); return null } catch (err) { return err.message } }

beforeEach(() => {
  setDesignLockSource(() => useUIStore.getState().workspace)
  useUIStore.getState().setWorkspace('design')
  for (const p of pendingProposals()) useProposals.getState().settle(p.id, 'discarded')
  useProjectStore.getState().loadProject({ id: 'p', name: 'Musterregal', assemblies: [{ id: 'r', name: 'Regal', visible: true, joints: [], boards: [] }] })
})

test('a board given whole and right comes out as it went in, field for field and in its order', () => {
  const given = whole()
  const out = boardOfModel(given, 'board')
  assert.deepEqual(out, given)
  assert.equal(JSON.stringify(out), JSON.stringify(given), 'the same fields in the same order: the file content is the script\'s')
  assert.notEqual(out, given, 'a copy: what was handed in is not changed')
  assert.equal(out.position, given.position)
})

test('numeric strings with an unambiguous unit are coerced to mm, a flat place and turn become position and rotation', () => {
  const b = boardOfModel({ name: 'Seite', width: '600mm', height: '72 cm', depth: '0.018 m', positionX: '100', rotationY: '90°', material: 'Eiche' }, 'board')
  assert.deepEqual([b.width, b.height, b.depth], [600, 720, 18])
  assert.deepEqual(b.position, { x: 100, y: 0, z: 0 })
  assert.deepEqual(b.rotation, { x: 0, y: 90, z: 0 })
  assert.equal(b.materialId, 'eiche')
  assert.equal(b.color, materials.find((m) => m.id === 'eiche').color, 'a board without a colour gets its material\'s')
  for (const flat of ['positionX', 'positionY', 'positionZ', 'rotationX', 'rotationY', 'rotationZ', 'material']) assert.ok(!(flat in b), flat)
  assert.equal(b.id, undefined, 'no id is made up: the store gives one, or the proposal names it')
  // a place as an object with text in it; a turn that is missing is none
  const c = boardOfModel({ name: 'Boden', width: 564, height: 18, depth: 300, position: { x: '18', y: '35 cm' }, materialId: 'eiche' }, 'board')
  assert.deepEqual(c.position, { x: 18, y: 350, z: 0 })
  assert.deepEqual(c.rotation, { x: 0, y: 0, z: 0 })
})

test('a value that is no number, a size or a place that is missing, and what is no board are refused with the field', () => {
  const ok = { name: 'ok', width: 600, height: 400, depth: 18, position: { x: 0, y: 0, z: 0 }, materialId: 'eiche' }
  assert.equal(reason(ok), null)
  assert.match(reason({ ...ok, name: 'links', position: undefined, positionX: 'links' }), /^boards\[0\] "links": positionX "links" is not a number$/)
  assert.match(reason({ ...ok, name: 'huge', position: { x: 0, y: Infinity, z: 0 } }), /position\.y Infinity is not a number/)
  assert.match(reason({ ...ok, name: 'bad', width: 'breit' }), /^boards\[0\] "bad": width "breit" is not a number$/)
  assert.match(reason({ ...ok, name: 'far', position: { x: 0, y: 0, z: 1e9 } }), /position must be finite and within/)
  assert.match(reason({ ...ok, width: undefined }), /width is missing/)
  assert.match(reason({ ...ok, position: undefined }), /position is missing/, 'a place is never assumed')
  assert.match(reason({ ...ok, position: 'vorne' }), /position "vorne" is not \{ x, y, z \}/)
  assert.match(reason('not a board'), /^boards\[0\] is not an object$/)
})

test('names of any type are safe, as a file is read', () => {
  const base = { width: 600, height: 400, depth: 18, position: { x: 0, y: 0, z: 0 }, materialId: 'eiche' }
  // a name that is none is left empty: the store names the part by the app's word, in both languages (E90)
  assert.equal(boardOfModel({ ...base, name: { evil: true } }, 'b').name, '')
  assert.equal(boardOfModel({ ...base, name: 'Boden\r\n0\r\nLINE' }, 'b').name, 'Boden 0 LINE')
  // every board that is taken survives a save and a load
  const saved = JSON.parse(JSON.stringify({ assemblies: [{ id: 'A', boards: [{ ...boardOfModel({ ...base, name: 'b', rotationX: 45 }, 'b'), id: 'b0' }], joints: [] }] }))
  assert.doesNotThrow(() => validateProject(saved))
})

// E32: the material word that says most wins; the project's own materials are words it knows
test('the longest matching material word wins; a word that names no material, and no material, refuse the board', () => {
  const material = (word, own) => boardOfModel({ name: 'Teil', width: 600, height: 400, depth: 18, position: { x: 0, y: 0, z: 0 }, material: word }, 'b', own).materialId
  assert.equal(material('Multiplex Birke'), 'multiplex-birke')
  assert.equal(material('birch plywood'), 'multiplex-birke')
  assert.equal(material('Birke massiv'), 'birke')
  assert.equal(material('OSB'), 'osb')
  assert.equal(material('Glas'), 'floatglas')
  assert.equal(material('Stahlblech'), 'stahl')
  assert.equal(findMaterialId('irgendwas'), null)
  const own = [{ ...materials[0], id: 'm-kirsche', name: 'Kirsche massiv', nameEn: 'Solid cherry' }]
  assert.equal(material('Kirsche massiv', own), 'm-kirsche')
  assert.equal(material('m-kirsche', own), 'm-kirsche', 'an id the project knows is taken as it is')
  const base = { name: 'Boden', width: 564, height: 18, depth: 300, position: { x: 0, y: 0, z: 0 } }
  // before spec 11 such a board was given chipboard and a note; a proposal is refused instead, so the assistant asks
  assert.match(reason({ ...base, materialId: 'Zirbe' }), /^boards\[0\] "Boden": material "Zirbe" names no material the app or the project knows$/)
  assert.match(reason({ ...base, material: 'Kirsche massiv' }), /material "Kirsche massiv" names no material/, 'without the project\'s materials the word is unknown')
  assert.match(reason(base), /materialId is missing/)
  assert.match(reason({ ...base, materialId: 42 }), /materialId is missing/)
})

test('a size outside what a model may propose refuses the board; it is never cut to fit', () => {
  const base = { position: { x: 0, y: 0, z: 0 }, materialId: 'eiche' }
  assert.match(reason({ ...base, name: 'lang', width: 12000, height: 400, depth: 18 }), /"lang": width 12000 mm is outside 10–10000 mm/)
  assert.match(reason({ ...base, name: 'dünn', width: 600, height: 400, depth: 2 }), /"dünn": depth 2 mm is outside 3–10000 mm/)
  assert.equal(reason({ ...base, name: 'gut', width: 600, height: 400, depth: 18 }), null)
  assert.deepEqual(SIZE_RANGE, { width: [10, 10000], height: [10, 10000], depth: [3, 10000] })
})

test('the actions that add parts have their boards read; every board that cannot be taken is named at once', () => {
  const project = { customMaterials: [] }
  const good = { name: 'Seite', width: 18, height: 700, depth: 300, position: { x: 0, y: 0, z: 0 }, material: 'Multiplex' }
  const out = withModelBoards([
    { action: 'addBoard', args: ['r', good] },
    { action: 'addBoardsBatch', args: ['r', [good, { ...good, name: 'Seite rechts', positionX: 582, position: undefined }]] },
    { action: 'addAssemblyWithBoards', args: ['Aufsatz', [good]], id: 'aufsatz' },
    { action: 'updateBoard', args: ['r', 'x', { width: 'breit' }] }
  ], project)
  assert.equal(out[0].args[1].materialId, 'multiplex-birke')
  assert.deepEqual(out[1].args[1].map((b) => b.position.x), [0, 582])
  assert.equal(out[2].id, 'aufsatz', 'what the action names besides stays')
  assert.deepEqual(out[3], { action: 'updateBoard', args: ['r', 'x', { width: 'breit' }] }, 'an action that adds no part is handed on as it is')
  assert.throws(() => withModelBoards([
    { action: 'addBoardsBatch', args: ['r', [good, { ...good, name: 'lang', width: 12000 }, { ...good, name: 'ohne', material: 'Zirbe' }]] },
    { action: 'addBoard', args: ['r', { ...good, name: 'schief', height: 'hoch' }] }
  ], project), (err) => {
    assert.equal(err.name, 'ActionRefusal')
    assert.match(err.message, /^3 new parts cannot be proposed as given; nothing was proposed\./)
    assert.deepEqual(err.details, [
      'action 1 (addBoardsBatch), boards[1] "lang": width 12000 mm is outside 10–10000 mm',
      'action 1 (addBoardsBatch), boards[2] "ohne": material "Zirbe" names no material the app or the project knows',
      'action 2 (addBoard), board "schief": height "hoch" is not a number'
    ])
    return true
  })
  // an argument of another kind is left for the door to refuse in its own words
  assert.deepEqual(withModelBoards([{ action: 'addBoardsBatch', args: ['r', 'viele'] }], project), [{ action: 'addBoardsBatch', args: ['r', 'viele'] }])
})

test('a new piece is a proposal: refused whole with its reasons, or made, and accepted in one undo step', async () => {
  const store = () => useProjectStore.getState()
  const boards = [
    { name: 'Seite links', width: 18, height: 700, depth: 300, positionX: 0, positionY: 0, positionZ: 0, material: 'multiplex' },
    { name: 'Seite rechts', width: '18 mm', height: '70 cm', depth: 300, position: { x: 582, y: 0, z: 0 }, materialId: 'multiplex-birke' }
  ]
  // one board that cannot be taken refuses the proposal: nothing waits, nothing changed
  const before = store().project
  const refused = await runAssistantTool('propose_changes', { title: 'Regal', actions: [{ action: 'addAssemblyWithBoards', args: ['Musterregal neu', [...boards, { name: 'Boden', width: 564, height: 18, depth: 300, position: { x: 18, y: 0, z: 0 }, material: 'Zirbe' }]] }] })
  assert.equal(refused.ok, false)
  assert.match(refused.text, /A new part cannot be proposed as given; nothing was proposed\./)
  assert.match(refused.text, /boards\[2\] "Boden": material "Zirbe" names no material the app or the project knows/)
  assert.equal(pendingProposals().length, 0)
  assert.equal(store().project, before)

  // the piece that can be taken is one proposal; the model is untouched until the person accepts
  const told = await runAssistantTool('propose_changes', { title: 'Regal', actions: [{ action: 'addAssemblyWithBoards', args: ['Musterregal neu', boards] }] })
  assert.equal(told.ok, true, told.text)
  assert.match(told.text, /is made and NOT applied/)
  const [p] = pendingProposals()
  assert.deepEqual(p.parts.map((c) => [c.what, c.after.name, c.after.width, c.after.height, c.after.materialId, c.after.position.x]),
    [['added', 'Seite links', 18, 700, 'multiplex-birke', 0], ['added', 'Seite rechts', 18, 700, 'multiplex-birke', 582]])
  assert.equal(store().project, before, 'a proposal changes nothing')
  assert.equal(useProjectStore.temporal.getState().pastStates.length, 0)
  const accepted = await acceptProposal(p.id)
  assert.equal(accepted.ok, true, accepted.text)
  assert.deepEqual(store().project.assemblies.map((a) => [a.name, a.boards.length]), [['Regal', 0], ['Musterregal neu', 2]])
  assert.equal(useProjectStore.temporal.getState().pastStates.length, 1, 'one import, one undo step: the assembly and its boards together')
  useProjectStore.temporal.getState().undo()
  assert.equal(store().project, before)
})

test('a chat kept before, whose answer held boards as a JSON block, is read as the text it is', async () => {
  const { restoreChat, storedChat } = await app('renderer/src/components/ai/chatHistory.ts')
  const text = '```json\n' + JSON.stringify({ name: 'R', boards: [{ name: 'Seite', width: 18, height: 700, depth: 300, material: 'eiche' }] }) + '\n```'
  const kept = JSON.parse(JSON.stringify({ messages: [
    { role: 'user', content: 'ein Regal' },
    { role: 'assistant', content: text, actionsApplied: true, actions: { name: 'R', boards: [{}], skipped: [], materialNotes: [] } },
    { role: 'assistant', content: text },
    { role: 'system', content: '1 Boards übernommen' },
    { role: 'nobody', content: 'x' }
  ], history: [{ role: 'user', content: 'ein Regal' }] }))
  const { messages, history } = restoreChat(kept)
  assert.equal(messages.length, 4, 'a message of no known role is left out')
  assert.equal(messages[1].content, text, 'the answer is the text it was')
  for (const m of messages) { assert.ok(!('actions' in m)); assert.ok(!('actionsApplied' in m)) }
  assert.equal(history.length, 1)
  assert.deepEqual(restoreChat(null), { messages: [], history: [] })
  // a picture of the model keeps its line between starts, not its bytes
  const stored = JSON.parse(JSON.stringify(storedChat([{ role: 'assistant', content: 'a', pictures: [{ caption: 'Vorderansicht', src: 'data:image/png;base64,AAAA' }] }, { role: 'user', content: 'b', image: 'data:image/png;base64,BBBB', imageCaption: '3D-Ansicht' }], [], { inputTokens: 0, outputTokens: 0, cachedInputTokens: 0, cacheWriteTokens: 0, webSearches: 0, costUsd: 0, costFrom: null })))
  assert.deepEqual(stored.messages[0].pictures, [{ caption: 'Vorderansicht' }])
  assert.equal(stored.messages[1].image, undefined)
  assert.equal(stored.messages[1].imageCaption, '3D-Ansicht')
  assert.deepEqual(restoreChat(stored).messages[0].pictures, [{ caption: 'Vorderansicht' }])
  assert.ok(!JSON.stringify(stored).includes('base64'))
})
