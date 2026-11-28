// What a cutout is for (spec 07, item 7 and its review note) is printed, not only checked: the cut list (and
// the shop drawing's list) writes it after the cutout, the DXF writes it into the cutout on the TEXT layer,
// with the room element it frees. A cutout without a purpose is written as before.
// Invented data: a back panel of a shelf unit "Musterregal" with a hole for a socket.
import { test } from 'node:test'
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
const { describeCutouts } = await import('../../src/renderer/src/utils/cutoutText.ts')
const { exportDxf } = await import('../../src/renderer/src/utils/dxf.ts')
const { cutoutPurposeText } = await import('../../src/renderer/src/utils/roomText.ts')

const t = (key, v = {}) => (key === 'room.purpose.print' ? `für ${v.what}` : key)
const room = { elements: [{ id: 'socket', kind: 'socket', name: 'Steckdose links', position: {}, width: {}, height: {}, depth: {} }] }
const back = (cutouts) => ({
  id: 'back', name: 'Rückwand', width: 600, height: 700, depth: 8, position: { x: 0, y: 0, z: 40 }, rotation: { x: 0, y: 0, z: 0 },
  materialId: 'spanplatte', color: '#d2b48c', cutouts
})
const hole = (extra) => ({ id: 'c1', x: 380, z: 290, width: 100, depth: 100, ...extra })

test('the purpose in words, with the room element it frees', () => {
  assert.equal(cutoutPurposeText({ purpose: 'Steckdose', roomElementId: 'socket' }, room, t), 'für Steckdose (Steckdose links)')
  assert.equal(cutoutPurposeText({ roomElementId: 'socket' }, room, t), 'für Steckdose links')
  assert.equal(cutoutPurposeText({ purpose: 'Kabel' }, room, t), 'für Kabel')
  assert.equal(cutoutPurposeText({ purpose: 'Steckdose links', roomElementId: 'socket' }, room, t), 'für Steckdose links', 'named once')
  assert.equal(cutoutPurposeText({ roomElementId: 'gone' }, room, t), 'für gone', 'an element the room lacks: its id')
  assert.equal(cutoutPurposeText({}, room, t), undefined)
})

test('the cut list writes what a cutout is for after it', () => {
  const board = back([hole({ purpose: 'Steckdose', roomElementId: 'socket' }), hole({ id: 'c2', x: 100 })])
  const purposeOf = (c) => cutoutPurposeText(c, room, t)
  const [first, second] = describeCutouts(board, t, purposeOf)
  assert.match(first.text, / · für Steckdose \(Steckdose links\)$/)
  assert.doesNotMatch(second.text, /für/)
  // without the purpose it is the text it always was
  assert.equal(describeCutouts(board, t)[0].text, first.text.replace(' · für Steckdose (Steckdose links)', ''))
})

test('the DXF writes it into the cutout, on the TEXT layer', () => {
  const board = back([hole({ purpose: 'Steckdose', roomElementId: 'socket' })])
  const dxf = exportDxf([board], new Map([['back', 'Regal 1']]), { edge: (n) => n, grainThickness: '', cutoutPurpose: (c) => cutoutPurposeText(c, room, t) })
  const lines = dxf.split('\n')
  const at = lines.indexOf('für Steckdose (Steckdose links)')
  assert.ok(at > 0, 'the purpose is written')
  // a TEXT entity on the TEXT layer, inside the hole (x 380–480 on the sheet as drawn)
  const layer = lines.lastIndexOf('TEXT', at)
  assert.deepEqual(lines.slice(layer - 3, layer + 1), ['0', 'TEXT', '8', 'TEXT'])
  const x = Number(lines[lines.indexOf('10', layer) + 1])
  assert.ok(x >= 380 && x <= 480, `x ${x}`)
  // without words the cutout's own purpose; without a purpose nothing more than before
  assert.ok(exportDxf([board]).split('\n').includes('Steckdose'))
  const plain = exportDxf([back([hole({})])]).split('\n').filter((l) => l === 'TEXT').length
  assert.equal(exportDxf([board]).split('\n').filter((l) => l === 'TEXT').length, plain + 2, 'one more TEXT entity (code and layer)')
})
