// The room's open values on the model, calm (utils/roomLabels, decision 0295): a short label — the element's name,
// shortened, and an "open" mark — whose full sentence shows on hover and for the room list's open row; the labels
// take their places in a fixed order and give way to each other (components/layout/layoutRules placeLabels), so two
// elements at one spot never draw their labels over each other. Invented room names.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { registerHooks } from 'node:module'
import { srcPath } from './src-paths.mjs'

registerHooks({
  resolve(spec, ctx, next) {
    try { return next(spec, ctx) } catch (e) {
      if (spec.startsWith('.') && !/\.\w+$/.test(spec)) return next(spec + '.ts', ctx)
      throw e
    }
  }
})
const { roomShortName, roomLabelOrder, ROOM_LABEL_MAX_CHARS } = await import('../../src/renderer/src/utils/roomLabels.ts')
const { placeLabels } = await import('../../src/renderer/src/components/layout/layoutRules.ts')

test('a short label is the element\'s name without its remark in brackets, cut at a word that fits', () => {
  assert.equal(roomShortName('Wand hinten'), 'Wand hinten')
  assert.equal(roomShortName('  Wand   hinten '), 'Wand hinten')
  assert.equal(roomShortName('Abfluss Ø 50 (Wanddurchführung)'), 'Abfluss Ø 50')
  const cut = roomShortName('Musterwand, gefliester Bereich (Musterfliese)')
  assert.ok(cut.length <= ROOM_LABEL_MAX_CHARS, cut)
  assert.match(cut, /^Musterwand\b.*…$/)
  assert.doesNotMatch(cut, /[\s,]…$/, 'no space or comma before the ellipsis')
  // one long word is cut inside it
  const word = roomShortName('Musterregalrückwandverkleidung')
  assert.equal(word.length, ROOM_LABEL_MAX_CHARS)
  assert.ok(word.endsWith('…'))
  // a name that is only a remark keeps it
  assert.equal(roomShortName('(Musterregal)'), '(Musterregal)')
})

test('the labels take their places in a fixed order: the open row, then the connections, then walls and floor', () => {
  const entries = [
    { id: 'w1', shape: 'surface', name: 'Wand hinten' },
    { id: 'v2', shape: 'marker', name: 'Musterhahn rechts' },
    { id: 'f', shape: 'surface', name: 'Boden' },
    { id: 'v1', shape: 'marker', name: 'Musterhahn links' }
  ]
  assert.deepEqual(roomLabelOrder(entries, null).map((e) => e.id), ['v1', 'v2', 'f', 'w1'])
  assert.deepEqual(roomLabelOrder(entries, 'w1').map((e) => e.id), ['w1', 'v1', 'v2', 'f'])
  // the same entries in another order give the same order
  assert.deepEqual(roomLabelOrder([...entries].reverse(), null).map((e) => e.id), ['v1', 'v2', 'f', 'w1'])
})

test('two labels at one spot do not overlap: the second moves a row or gives way to its dot', () => {
  const area = { width: 800, height: 600 }
  const size = { width: 120, height: 16 }
  const at = placeLabels([
    { id: 'a', anchor: { x: 400, y: 300 }, size },
    { id: 'b', anchor: { x: 400, y: 300 }, size }
  ], area)
  const a = at.get('a'), b = at.get('b')
  assert.ok(a, 'the first keeps its place')
  assert.deepEqual(a, { x: 400, y: 300 })
  if (b) assert.ok(Math.abs(b.y - a.y) >= size.height, 'the second stands a row away')
  // with no row free, it gives way (null: its dot is drawn)
  const crowd = placeLabels(Array.from({ length: 7 }, (_, i) => ({ id: `e${i}`, anchor: { x: 400, y: 300 }, size })), area)
  assert.equal([...crowd.values()].filter(Boolean).length, 5)
  assert.equal(crowd.get('e5'), null)
})

test('the view draws the room\'s labels through the placement, short with an open mark, the sentence for the open row', async () => {
  const src = await readFile(srcPath('../../src/renderer/src/components/views3d/RoomGeometry3D.tsx', import.meta.url), 'utf8')
  assert.match(src, /placeLabels\(/)
  assert.match(src, /roomShortName\(/)
  assert.match(src, /roomLabelOrder\(/)
  assert.match(src, /room\.view\.openMark/)
  assert.match(src, /STATE_COLORS\.unknown/, 'the open mark is in the unknown colour of the palette')
  assert.match(src, /s\.roomFocus/, 'the room list\'s open row shows its sentence')
  const panel = await readFile(srcPath('../../src/renderer/src/components/panels/RoomPanel.tsx', import.meta.url), 'utf8')
  assert.match(panel, /setRoomFocus\(/)
  for (const lang of ['de', 'en']) {
    const w = JSON.parse(await readFile(srcPath(`../../src/renderer/src/i18n/${lang}.json`, import.meta.url), 'utf8')).room.view
    assert.equal(typeof w.openMark, 'string', lang)
  }
})
