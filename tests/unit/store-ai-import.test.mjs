// Guards the AI board import (services/sketch-parser.ts + action-parser.ts): model
// output goes through the same board validation as project files, numeric strings
// with a unit are coerced, and anything else drops the board with a reason.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

// the app imports siblings without extension (Vite style); let Node try "<spec>.ts"
registerHooks({
  resolve(spec, ctx, next) {
    try { return next(spec, ctx) } catch (e) {
      if (spec.startsWith('.') && !/\.\w+$/.test(spec)) return next(spec + '.ts', ctx)
      throw e
    }
  }
})
const { parseSketchResponse } = await import('../../src/renderer/src/services/sketch-parser.ts')
const { extractBoardActions } = await import('../../src/renderer/src/services/action-parser.ts')
const { validateProject } = await import('../../src/renderer/src/utils/validateProject.ts')

const reply = (obj) => '```json\n' + JSON.stringify(obj) + '\n```'

test('numeric strings with an unambiguous unit are coerced to mm', () => {
  const { boards, skipped } = parseSketchResponse(reply({ name: 'Schrank', boards: [
    { name: 'Seite', width: '600mm', height: '72 cm', depth: '0.018 m', positionX: '100', rotationY: '90°' }
  ] }))
  assert.deepEqual(skipped, [])
  assert.equal(boards.length, 1)
  const [b] = boards
  assert.deepEqual([b.width, b.height, b.depth], [600, 720, 18])
  assert.deepEqual(b.position, { x: 100, y: 0, z: 0 })
  assert.deepEqual(b.rotation, { x: 0, y: 90, z: 0 })
  assert.equal(b.id, undefined)
})

test('boards with unusable values are dropped with a reason, the rest is kept', () => {
  // 1e999 is what JSON.parse turns into Infinity
  const text = '```json\n{"name":"X","boards":[' +
    '{"name":"ok","width":600,"height":400,"depth":18},' +
    '{"name":"links","width":600,"height":400,"depth":18,"positionX":"links"},' +
    '{"name":"huge","width":600,"height":400,"depth":18,"positionY":1e999},' +
    '{"name":"bad","width":"breit","height":400,"depth":18},' +
    '{"name":"far","width":600,"height":400,"depth":18,"positionZ":1e9},' +
    '"not a board"' +
    ']}\n```'
  const { boards, skipped } = parseSketchResponse(text)
  assert.deepEqual(boards.map((b) => b.name), ['ok'])
  assert.equal(skipped.length, 5)
  assert.match(skipped[0], /links/)
  assert.match(skipped[0], /positionX/)
  assert.match(skipped[1], /positionY/)
  assert.match(skipped[2], /width/)
  assert.match(skipped[3], /position/)
})

test('names and materials of any type are safe', () => {
  const { name, boards } = parseSketchResponse(reply({ name: { x: 1 }, type: 7, boards: [
    { name: { evil: true }, width: 600, height: 400, depth: 18, material: 42 },
    { name: 'Boden\r\n0\r\nLINE', width: 600, height: 400, depth: 18, material: 'Eiche' }
  ] }))
  assert.equal(name, 'Import')
  assert.equal(boards[0].name, 'Brett')
  assert.equal(boards[0].materialId, 'spanplatte')
  assert.equal(boards[1].name, 'Boden 0 LINE')
  assert.equal(boards[1].materialId, 'eiche')
})

test('every imported board survives a save/load round trip (autosave stays loadable)', () => {
  const { boards } = parseSketchResponse(reply({ boards: [
    { name: 'a', width: 1e6, height: 0, depth: -5 },
    { name: 'b', width: '600mm', height: 400, depth: 18, rotationX: 45 }
  ] }))
  const saved = JSON.parse(JSON.stringify({ assemblies: [{ id: 'A', boards: boards.map((b, i) => ({ ...b, id: `b${i}` })), joints: [] }] }))
  assert.doesNotThrow(() => validateProject(saved))
})

test('extractBoardActions passes the skipped boards on, also when none is usable', () => {
  const action = extractBoardActions('Hier:\n' + reply({ name: 'K', boards: [
    { name: 'ok', width: 600, height: 400, depth: 18 },
    { name: 'nope', width: 'abc', height: 400, depth: 18 }
  ] }))
  assert.equal(action.name, 'K')
  assert.equal(action.boards.length, 1)
  assert.equal(action.skipped.length, 1)
  // all boards unusable: no Apply button, but the reasons are shown instead of "no boards detected"
  const none = extractBoardActions(reply({ boards: [{ name: 'nope', width: 'abc', height: 1, depth: 1 }] }))
  assert.equal(none.boards.length, 0)
  assert.equal(none.skipped.length, 1)
})

// E32: the material word that says most wins, a size outside the import's range drops the board with a
// reason instead of being cut to fit, and one import is one undo step.
test('the longest matching material word wins: plywood of birch is plywood, veneered oak is veneered', () => {
  const material = (word) => parseSketchResponse(reply({ boards: [{ name: 'Teil', width: 600, height: 400, depth: 18, material: word }] })).boards[0].materialId
  assert.equal(material('Multiplex Birke'), 'multiplex-birke')
  assert.equal(material('birch plywood'), 'multiplex-birke')
  assert.equal(material('Birke massiv'), 'birke')
  assert.equal(material('OSB'), 'osb')
  assert.equal(material('Glas'), 'floatglas')
  assert.equal(material('Stahlblech'), 'stahl')
  assert.equal(material('irgendwas'), 'spanplatte')
})

test('a size outside the import range is a reason to leave the board out, not cut to fit', () => {
  const { boards, skipped } = parseSketchResponse(reply({ boards: [
    { name: 'lang', width: 12000, height: 400, depth: 18 },
    { name: 'dünn', width: 600, height: 400, depth: 2 },
    { name: 'gut', width: 600, height: 400, depth: 18 }
  ] }))
  assert.deepEqual(boards.map((b) => b.name), ['gut'])
  assert.equal(skipped.length, 2)
  assert.match(skipped[0], /"lang": width 12000 mm is outside 10–10000 mm/)
  assert.match(skipped[1], /"dünn": depth 2 mm is outside 3–10000 mm/)
})

test('one import, one undo step: the assembly and its boards together', async () => {
  const mem = new Map([['abrichten-welcomed', '1']])
  globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) }
  try {
    const { useProjectStore } = await import('../../src/renderer/src/store/useProjectStore.ts')
    useProjectStore.getState().loadProject({ id: 'p', name: 'Regal', assemblies: [] })
    const { boards } = parseSketchResponse(reply({ boards: [{ name: 'Boden', width: 600, height: 18, depth: 300 }, { name: 'Seite', width: 18, height: 700, depth: 300 }] }))
    const id = useProjectStore.getState().addAssemblyWithBoards('Import', boards)
    assert.ok(id)
    assert.equal(useProjectStore.getState().project.assemblies[0].boards.length, 2)
    assert.equal(useProjectStore.temporal.getState().pastStates.length, 1)
    useProjectStore.temporal.getState().undo()
    assert.deepEqual(useProjectStore.getState().project.assemblies, [])
  } finally { delete globalThis.localStorage }
})

// E32: the project's own materials were unknown to the import, a word that named no material became chipboard without
// a note, and after a restart every earlier proposal showed as not applied again
test('the import knows the project\'s own materials, and says where a word names none', async () => {
  const { materials } = await import('../../src/renderer/src/data/materials.ts')
  const own = [{ ...materials[0], id: 'm-kirsche', name: 'Kirsche massiv', nameEn: 'Solid cherry' }]
  const { boards, materialNotes } = parseSketchResponse(reply({ name: 'Regal', boards: [
    { name: 'Seite', width: 18, height: 700, depth: 300, material: 'Kirsche massiv' },
    { name: 'Boden', width: 564, height: 18, depth: 300, material: 'Zirbe' },
    { name: 'Rücken', width: 564, height: 700, depth: 8 },
    { name: 'Fach', width: 564, height: 18, depth: 280, material: 'birch plywood' }
  ] }), own)
  assert.deepEqual(boards.map((b) => b.materialId), ['m-kirsche', 'spanplatte', 'spanplatte', 'multiplex-birke'])
  assert.deepEqual(materialNotes, [{ board: 'Boden', word: 'Zirbe' }, { board: 'Rücken', word: null }])
  // without the project's materials the word is unknown, and said so
  assert.deepEqual(parseSketchResponse(reply({ boards: [{ name: 'Seite', width: 18, height: 700, depth: 300, material: 'Kirsche massiv' }] })).materialNotes,
    [{ board: 'Seite', word: 'Kirsche massiv' }])
  const action = extractBoardActions(reply({ name: 'R', boards: [{ name: 'Seite', width: 18, height: 700, depth: 300, material: 'Kirsche massiv' }] }), own)
  assert.equal(action.boards[0].materialId, 'm-kirsche')
  assert.deepEqual(action.materialNotes, [])
})

test('after a restart an applied proposal still shows as applied; the others as not applied', async () => {
  const { restoreChat } = await import('../../src/renderer/src/components/ai/chatHistory.ts')
  const text = reply({ name: 'R', boards: [{ name: 'Seite', width: 18, height: 700, depth: 300, material: 'eiche' }] })
  const kept = JSON.parse(JSON.stringify({ messages: [
    { role: 'user', content: 'ein Regal' },
    { role: 'assistant', content: text, actionsApplied: true },
    { role: 'assistant', content: text },
    { role: 'system', content: '1 Boards übernommen' },
    { role: 'nobody', content: 'x' }
  ], history: [{ role: 'user', content: 'ein Regal' }] }))
  const { messages, history } = restoreChat(kept)
  assert.equal(messages.length, 4, 'a message of no known role is left out')
  assert.equal(messages[1].actionsApplied, true)
  assert.equal(messages[2].actionsApplied, false)
  assert.equal(messages[1].actions.boards[0].materialId, 'eiche', 'the proposal is read again')
  assert.equal(history.length, 1)
  assert.deepEqual(restoreChat(null), { messages: [], history: [] })
})