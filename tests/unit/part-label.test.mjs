// Guards the part labels for the workshop: the assembly's short word plus the part's fixed
// number within it ("Regal 2"), stored on the board (utils/partLabel.ts, store/useProjectStore.ts,
// utils/validateProject.ts), and the same label in every list and print.
import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

registerHooks({
  resolve(spec, ctx, next) {
    try { return next(spec, ctx) } catch (e) {
      if (spec.startsWith('.') && !/\.\w+$/.test(spec)) return next(spec + '.ts', ctx)
      throw e
    }
  }
})
const mem = new Map([['abrichten-welcomed', '1']])
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) }
})
const {
  shortNameOf, defaultShortName, cleanShortName, partLabel, partLabels, partOrder, joinLabels,
  numberParts, renumberParts, doubledShortNames
} = await import('../../src/renderer/src/utils/partLabel.ts')
const { validateProject } = await import('../../src/renderer/src/utils/validateProject.ts')
const { useProjectStore } = await import('../../src/renderer/src/store/useProjectStore.ts')

const board = (id, extra = {}) => ({ id, name: id, width: 600, height: 18, depth: 560, position: { x: 0, y: 0, z: 0 }, materialId: 'spanplatte', ...extra })
const asm = (id, name, boards, extra = {}) => ({ id, name, visible: true, boards, joints: [], ...extra })

/** A small shelf unit: a parent without parts, Regalfach with a drawer inside, Anbaufach */
function shelfUnit() {
  return validateProject({
    id: 'mr', name: 'Musterregal',
    assemblies: [
      asm('k', 'Regalwand', []),
      asm('fach', 'Regalfach', [board('sw-l', { name: 'Seitenwand Regalfach links' }), board('sw-r'), board('boden')], { parentId: 'k' }),
      asm('schub', 'Schubkasten', [board('front'), board('sk-boden')], { parentId: 'fach' }),
      asm('anbau', 'Anbaufach', [board('e1'), board('e2')], { parentId: 'k' })
    ]
  })
}
const ui = () => useProjectStore.getState()
const labels = () => partLabels(ui().project.assemblies)
const boardsOf = (id) => ui().project.assemblies.find((a) => a.id === id).boards

beforeEach(() => ui().loadProject(shelfUnit()))

test('short word: set by the user, else the first word of the name', () => {
  assert.equal(defaultShortName('Regalfach'), 'Regalfach')
  assert.equal(defaultShortName('Regal 60'), 'Regal')
  assert.equal(defaultShortName('  Klappenfach mit Klappe '), 'Klappenfach')
  // the suggestion keeps the whole word: no "Unterkonstruktio 12"
  assert.equal(defaultShortName('Unterkonstruktion'), 'Unterkonstruktion')
  assert.equal(partLabel({ name: 'Unterkonstruktion' }, { partNo: 12 }), 'Unterkonstruktion 12')
  assert.equal(shortNameOf({ name: 'Regalfach', shortName: 'Regal' }), 'Regal')
  assert.equal(shortNameOf({ name: 'Regalfach', shortName: '   ' }), 'Regalfach')
  assert.equal(cleanShortName('  Unter\nbau  '), 'Unter bau')
  assert.equal(cleanShortName('Unterkonstruktionsrahmen'), 'Unterkonstruktio')   // 16 characters
  assert.equal(partLabel({ name: 'Regalfach', shortName: 'Regal' }, { partNo: 2 }), 'Regal 2')
  assert.equal(partLabel({ name: 'Regalfach' }, {}), 'Regalfach –')
})

test('an older file: every part gets 1, 2, 3 … per assembly in list order', () => {
  assert.deepEqual(boardsOf('fach').map((b) => b.partNo), [1, 2, 3])
  assert.deepEqual(boardsOf('schub').map((b) => b.partNo), [1, 2])
  assert.equal(labels().get('sw-l'), 'Regalfach 1')
  assert.equal(labels().get('sk-boden'), 'Schubkasten 2')
  assert.equal(labels().get('e2'), 'Anbaufach 2')
})

test('a saved number stays; missing and doubled ones get the next free number', () => {
  const p = validateProject({
    id: 'p', name: 'P',
    assemblies: [asm('a', 'Regalfach', [board('x', { partNo: 7 }), board('y'), board('z', { partNo: 7 }), board('w', { partNo: 2.5 })])]
  })
  assert.deepEqual(p.assemblies[0].boards.map((b) => b.partNo), [7, 8, 9, 10])
  // nothing to fix: the very same arrays come back
  assert.equal(numberParts(p.assemblies), p.assemblies)
})

test('new parts, copies and moved parts take the next number of their assembly', () => {
  const id = ui().addBoard('fach', { ...board('neu'), partNo: 1 })
  assert.equal(labels().get(id), 'Regalfach 4')

  const [copy] = ui().duplicateBoards('fach', ['sw-l'])
  assert.equal(labels().get(copy), 'Regalfach 5')
  assert.equal(labels().get('sw-l'), 'Regalfach 1')

  ui().moveBoardsToAssembly('fach', ['sw-r'], 'anbau')
  assert.equal(labels().get('sw-r'), 'Anbaufach 3')
  // the others keep theirs: numbers are fixed, a gap stays
  assert.deepEqual(boardsOf('fach').map((b) => labels().get(b.id)), ['Regalfach 1', 'Regalfach 3', 'Regalfach 4', 'Regalfach 5'])

  // one undo step each: the number came with the change
  useProjectStore.temporal.getState().undo()
  assert.equal(labels().get('sw-r'), 'Regalfach 2')
})

test('renumbering closes the gaps in one undo step', () => {
  ui().removeBoard('fach', 'sw-r')
  assert.deepEqual(boardsOf('fach').map((b) => b.partNo), [1, 3])
  ui().renumberParts()
  assert.deepEqual(boardsOf('fach').map((b) => b.partNo), [1, 2])
  useProjectStore.temporal.getState().undo()
  assert.deepEqual(boardsOf('fach').map((b) => b.partNo), [1, 3])
  assert.equal(renumberParts(shelfUnit().assemblies).length, 4)
})

test('setting a short word; a word another assembly uses is refused', () => {
  assert.equal(ui().setAssemblyShortName('fach', ' Regal '), true)
  assert.equal(labels().get('sw-l'), 'Regal 1')
  assert.equal(ui().setAssemblyShortName('schub', 'regal'), false)
  assert.equal(labels().get('front'), 'Schubkasten 1')
  assert.equal(ui().setAssemblyShortName('k', 'Regal'), false)
  // empty goes back to the first word of the name
  assert.equal(ui().setAssemblyShortName('fach', ''), true)
  assert.equal(labels().get('sw-l'), 'Regalfach 1')
  assert.equal(ui().project.assemblies.find((a) => a.id === 'fach').shortName, undefined)
})

test('short word and numbers are kept in the project file', () => {
  ui().setAssemblyShortName('schub', 'Schub')
  const reloaded = validateProject(JSON.parse(JSON.stringify(ui().project)))
  assert.equal(partLabels(reloaded.assemblies).get('sk-boden'), 'Schub 2')
  // a broken short word is dropped
  const p = validateProject({ id: 'p', name: 'P', assemblies: [asm('a', 'Regalfach', [board('x')], { shortName: 42 })] })
  assert.equal(p.assemblies[0].shortName, undefined)
})

test('doubled short words are found (names alike by default)', () => {
  const p = validateProject({
    id: 'p', name: 'P',
    assemblies: [asm('a', 'Schubkasten oben', [board('x')]), asm('b', 'Schubkasten unten', [board('y')]), asm('c', 'Leer', [])]
  })
  assert.deepEqual([...doubledShortNames(p.assemblies)], ['schubkasten'])
})

test('order: assemblies as the parts column lists them, then the number', () => {
  const order = partOrder(ui().project.assemblies)
  const ids = ['e2', 'front', 'sw-l', 'e1', 'boden', 'sk-boden'].sort((a, b) => order.get(a) - order.get(b))
  assert.deepEqual(ids, ['sw-l', 'boden', 'front', 'sk-boden', 'e1', 'e2'])
})

test('several labels in short', () => {
  assert.equal(joinLabels(['Regal 3', 'Regal 1', 'Regal 2', 'Regal 5']), 'Regal 1–3, 5')
  assert.equal(joinLabels(['Regal 1', 'Regal 2']), 'Regal 1, 2')
  assert.equal(joinLabels(['Regal 2', 'Anbau 4', 'Regal 1']), 'Regal 1, 2 · Anbau 4')
  assert.equal(joinLabels(['Regal 60 3', 'Regal 60 4']), 'Regal 60 3, 4')
  assert.equal(joinLabels(['Regal 2']), 'Regal 2')
  assert.equal(joinLabels([]), '')
})

test('nesting sheet: the label large, the name below as far as it fits, all escaped', async () => {
  const { nestingToSvg } = await import('../../src/renderer/src/utils/nesting.ts')
  const sheet = {
    width: 2800, height: 2070,
    placed: [
      { boardId: 'big', name: 'Seitenwand Regalfach links mit sehr langem Namen', x: 0, y: 0, w: 710, h: 540, rotated: false },
      { boardId: 'strip', name: 'Leiste', x: 800, y: 0, w: 1200, h: 40, rotated: true },
      { boardId: 'xss', name: '<script>alert(1)</script>', x: 0, y: 600, w: 600, h: 600, rotated: false }
    ]
  }
  const labels = new Map([['big', 'Regal 1'], ['strip', 'Unterbau 12'], ['xss', '<b>']])
  const svg = nestingToSvg(sheet, 0.12, labels)
  assert.match(svg, /font-weight="bold"[^>]*>Regal 1<\/text>/)
  assert.match(svg, />Seitenwand Regalfach links mit sehr…<\/text>|>Seitenwand Regalfach[^<]*…<\/text>/)
  // a strip too low for two lines: only the label, turned mark included
  assert.match(svg, />Unterbau 12 ↺<\/text>/)
  assert.ok(!svg.includes('>Leiste<'))
  assert.ok(!svg.includes('<script>') && !svg.includes('<b>'))
  // without labels the sheet is drawn as before
  assert.match(nestingToSvg(sheet, 0.12), />Seitenwand Regalfa<\/text>/)
})

test('DXF: the label in front of the name', async () => {
  const { exportDxf } = await import('../../src/renderer/src/utils/dxf.ts')
  const b = board('sw-l', { name: 'Seitenwand', width: 19, height: 710, depth: 540 })
  assert.match(exportDxf([b], new Map([['sw-l', 'Regal 1']])), /Regal 1 {2}Seitenwand {2}710x540x19mm/)
  assert.match(exportDxf([b]), /\nSeitenwand {2}710x540x19mm/)
})

test('the AI assistant sees the part labels too', async () => {
  const { serializeProjectContext } = await import('../../src/renderer/src/services/chat.ts')
  ui().setAssemblyShortName('fach', 'Regal')
  const ctx = serializeProjectContext(ui().project, 'de', 20)
  assert.match(ctx, /Teilenummer \(Kurzwort der Baugruppe und Nummer/)
  // the label first, then the id a tool finds it by (E33)
  assert.match(ctx, /\n- Regal 1 Seitenwand Regalfach links \[id sw-l\]: 600x18x560mm/)
  assert.match(ctx, /\n- Schubkasten 2 sk-boden: /)
})

test('a part without a number has no label (no "Regal –")', () => {
  const raw = [asm('a', 'Regalfach', [board('x'), board('y', { partNo: 3 })])]
  assert.deepEqual([...partLabels(raw)], [['y', 'Regalfach 3']])
})

test('renaming an assembly keeps its part labels', () => {
  ui().renameAssembly('fach', 'Bücherfach links')
  assert.equal(labels().get('sw-l'), 'Regalfach 1')
  assert.equal(ui().project.assemblies.find((a) => a.id === 'fach').shortName, 'Regalfach')
  // a word of its own stays as it is; an assembly without parts needs none
  ui().setAssemblyShortName('schub', 'Schub')
  ui().renameAssembly('schub', 'Auszug')
  assert.equal(labels().get('front'), 'Schub 1')
  ui().renameAssembly('k', 'Musterregal')
  assert.equal(ui().project.assemblies.find((a) => a.id === 'k').shortName, undefined)
  // one undo step each (four changes): the first brings back name and word together
  for (let i = 0; i < 4; i++) useProjectStore.temporal.getState().undo()
  const fach = ui().project.assemblies.find((a) => a.id === 'fach')
  assert.equal(fach.name, 'Regalfach')
  assert.equal(fach.shortName, undefined)
})

test('a deleted part\'s number is not given again until renumbering', () => {
  // Regalfach has 1, 2, 3; the highest is deleted and a new part comes
  ui().removeBoard('fach', 'boden')
  const id = ui().addBoard('fach', board('neu'))
  // it used to get 3 again, while a label "Regalfach 3" may already be written on the deleted part
  assert.equal(labels().get(id), 'Regalfach 4')
  assert.equal(ui().project.assemblies.find((a) => a.id === 'fach').lastPartNo, 4)
  // renumbering closes the gaps and starts the count again after the last part
  ui().renumberParts()
  assert.deepEqual(boardsOf('fach').map((b) => b.partNo), [1, 2, 3])
  const again = ui().addBoard('fach', board('noch'))
  assert.equal(labels().get(again), 'Regalfach 4')
  // a file keeps a valid mark and drops a bad one
  const p = validateProject({ id: 'p', name: 'P', assemblies: [asm('a', 'Regal', [board('x', { partNo: 2 })], { lastPartNo: 9 }), asm('b', 'Anbau', [board('y')], { lastPartNo: 'viel' })] })
  assert.deepEqual(p.assemblies.map((a) => a.lastPartNo), [9, 1])
})

test('two assemblies with one short word: grouping shows the doubled label, and the lists can name the word', async () => {
  const { doubledWords } = await import('../../src/renderer/src/utils/partLabel.ts')
  // two different parts are both "Regal 1": the group of two used to show a single "Regal 1"
  assert.equal(joinLabels(['Regal 1', 'Regal 1']), 'Regal 1 ×2')
  assert.equal(joinLabels(['Regal 1', 'Regal 2', 'Regal 1', 'Regal 3']), 'Regal 1 ×2, 2, 3')
  assert.equal(joinLabels(['Regal 1', 'Regal 2', 'Regal 3']), 'Regal 1–3', 'unchanged without doubles')
  const two = [asm('a', 'Regal links', [board('x')]), asm('b', 'Regal rechts', [board('y')]), asm('c', 'Anbau', [board('z')])]
  assert.deepEqual(doubledWords(two), ['Regal'])
  assert.deepEqual(doubledWords([two[0], two[2]]), [])
})
