// Decision 0468: the drilling list asks whether the fasteners of two joints meet in the wood (utils/fastenerCrossing).
// Every joint places its own; at a corner where three parts meet they can lie in each other's way.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { app, translator } from '../../scripts/lib/app.mjs'

const { collectDrillings, DEFAULT_ROWS } = await app('renderer/src/utils/drillings.ts')
const { fastenerCrossings, WOOD_BETWEEN_MM } = await app('renderer/src/utils/fastenerCrossing.ts')
const { drillingNoteText } = await app('renderer/src/utils/drillingText.ts')
const { partHoleNotes, segmentsText } = await app('renderer/src/utils/drillingTree.ts')
const { drillingSeverity } = await app('renderer/src/utils/findings.ts')
const { findingsOfProject, DEFAULT_FINDINGS_SETTINGS } = await app('renderer/src/utils/findingsDocument.ts')
const { validateProject } = await app('renderer/src/utils/validateProject.ts')
const de = await translator('de')

const rows = { ...DEFAULT_ROWS, mode: 'off' }
const board = (id, x, y, z, width, height, depth) => ({
  id, name: id, width, height, depth, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'fichte-tanne', color: '#fff'
})
const screw = (extra = {}) => ({ id: 'f', type: 'wood_screw', diameter: 5, length: 100, quantity: 2, headType: 'countersunk', material: 'steel', ...extra })
const joint = (id, a, b, f) => ({ id, type: 'screw', boardA: a, boardB: b, position: { x: 0, y: 0, z: 0 }, fastenFrom: 'a', fasteners: [f] })
// an invented corner: a post, a beam that lies on it, and a cross beam that meets the beam's side with its end. The beam
// is screwed down into the post (up and down) and through its side into the cross beam (front to back)
const post = board('post', 0, 0, 0, 40, 700, 60)
const beam = board('beam', 0, 700, 0, 600, 40, 60)
const cross = board('cross', 0, 700, 60, 40, 40, 500)
const project = (down, back) => ({ assemblies: [{ id: 'a', name: 'Rahmen', visible: true, boards: [post, beam, cross], joints: [joint('down', 'beam', 'post', down), joint('back', 'beam', 'cross', back)] }] })
const crossingsOf = (down, back) => {
  const plan = collectDrillings(project(down, back), rows)
  return { plan, notes: plan.notes.filter((n) => n.reason === 'fastenersMeet' || n.reason === 'fastenersClose') }
}

test('two joints through one corner of a part: their screws meet, and the list says it once, critical, under the shared part', () => {
  // both rows on the middle of the 40 mm: the screws down at x 20, the screws to the back at x 20 too, 20 above the seam
  const { plan, notes } = crossingsOf(screw({ positions: [15, 45] }), screw({ quantity: 1, positions: [20] }))
  assert.equal(fastenerCrossings(plan.places).length, 2, 'the one screw to the back runs into both')
  assert.deepEqual(notes.map((n) => [n.reason, n.boardId, n.count, n.mm]), [['fastenersMeet', 'beam', 2, 0]])
  assert.deepEqual([notes[0].jointId, notes[0].partnerId, notes[0].other], ['back', 'cross', { jointId: 'down', boardA: 'beam', boardB: 'post', fastenerType: 'wood_screw' }])
  assert.equal(drillingSeverity(notes[0]), 'critical')
  assert.equal(drillingNoteText(notes[0], de, 'de', (id) => id),
    'Schraubenverbindung mit cross · Holzschraube: trifft im Holz auf ein anderes Verbindungsmittel (2 ×): Holzschraube der Verbindung beam – post – so nicht einzudrehen, eine der beiden Verbindungen braucht eine andere Lage')
  // the list of parts names the parts by their mark, the other joint's too
  const line = partHoleNotes(plan, 'beam', de, 'de').find((n) => n.note.reason === 'fastenersMeet')
  assert.equal(line.state, 'critical')
  assert.match(segmentsText(line.body, (id) => `<${id}>`), /mit <cross> · .*der Verbindung <beam> – <post> –/)
  // and the list of findings holds it, with a key of its own for the pair of joints
  const found = findingsOfProject(validateProject(project(screw({ positions: [15, 45] }), screw({ quantity: 1, positions: [20] }))), de, 'de', DEFAULT_FINDINGS_SETTINGS, null)
  assert.deepEqual((found.findings ?? found).filter((f) => /fastenersMeet/.test(f.key)).map((f) => [f.key, f.severity]), [['drilling:beam:back:fastenersMeet:down', 'critical']])
})

test('moved across the joint they pass each other: too close is a warning, with enough wood nothing is said', () => {
  // the screws down stand at x 10 (across their contact), the one to the back beside them along its own; 5 mm of screws
  const beside = (mm) => crossingsOf(screw({ positions: [15, 45], positionsAcross: [10] }), screw({ quantity: 1, positions: [10 + mm] })).notes
  assert.deepEqual(beside(7).map((n) => [n.reason, n.mm, drillingSeverity(n)]), [['fastenersClose', 2, 'warning']], '7 between the middles, 2 of wood')
  assert.deepEqual(beside(5 + WOOD_BETWEEN_MM), [], 'the guide value is enough')
})

test('what is not in each other\'s way is not said: heads back to back, one screw behind another\'s head, screws side by side', () => {
  const place = (extra) => ({ jointId: 'j', fastenerId: 'f', type: 'wood_screw', firstId: 'a', secondId: 'b', point: { x: 0, y: 0, z: 0 }, normal: 'x', firstSide: 1, firstAlong: 18, line: 'z', length: 40, placed: true, ...extra })
  const span = (axis, from, to, diameter = 4) => ({ span: { axis, from, to, diameter } })
  const one = place(span('x', 0, -40))
  const count = (b) => fastenerCrossings([one, place({ jointId: 'k', ...b })]).length
  assert.equal(count(span('x', 0, 40)), 0, 'two sides back to back, screwed from the seam away from each other')
  assert.equal(count({ point: { x: 3, y: 0, z: 0 }, ...span('y', -20, 20) }), 0, 'behind the head')
  assert.equal(count({ point: { x: -20, y: 0, z: 0 }, ...span('y', -20, 20) }), 1, 'through its body')
  assert.equal(count({ point: { x: -43, y: 0, z: 0 }, ...span('y', -20, 20) }), 1, 'just before its tip: 1 mm')
  assert.equal(count({ point: { x: -46, y: 0, z: 0 }, ...span('y', -20, 20) }), 0)
  assert.equal(count({ point: { x: 0, y: 6, z: 0 }, ...span('x', -10, -50) }), 1, 'side by side with 2 mm of wood')
  assert.equal(count({ point: { x: 0, y: 8, z: 0 }, ...span('x', -10, -50) }), 0)
  assert.equal(count({ point: { x: 0, y: 1, z: 0 }, ...span('x', -80, -40) }), 0, 'from the other side, tip to tip')
  assert.equal(count({ point: { x: 0, y: 1, z: 0 }, ...span('x', -80, -30) }), 1, 'the tips past each other')
  assert.equal(count({ type: 'nail', point: { x: -20, y: 0, z: 0 }, ...span('y', -20, 20) }), 0, 'a nail is not asked')
  assert.equal(count({ placed: false, point: { x: -20, y: 0, z: 0 }, ...span('y', -20, 20) }), 0, 'a piece that is not placed')
})
