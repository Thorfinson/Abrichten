// Guards the fastener counts of the step view (utils/stepFasteners, decision 0350): per kind and size of fastener a
// step drives, how many and at which joints — the step panel's own counts —, where the tag stands, and the cap: with
// more than four kinds the view shows none. And that the pointer on a count goes through the UI store, so a list of the
// step's fasteners can light the same joints. Invented parts: a shelf unit "Musterregal".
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
globalThis.performance ??= { now: () => Date.now() }
const { fastenerLines } = await import('../../src/renderer/src/utils/assemblySteps.ts')
const { FASTENER_TAGS_MAX, fastenersByKind, fastenerKey, fastenerTags } = await import('../../src/renderer/src/utils/stepFasteners.ts')

const board = (id, w, h, d, [x, y, z]) => ({
  id, name: `Musterteil ${id}`, width: w, height: h, depth: d, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'multiplex-birke', color: '#ccbb99'
})
const fastener = (type, diameter, length, quantity, headType = 'countersunk') => ({ id: `${type}-${diameter}-${length}`, type, diameter, length, quantity, headType, material: 'steel' })
const joint = (a, b, fasteners, extra = {}) => ({ id: `${a}~${b}`, type: 'screw', boardA: a, boardB: b, position: { x: 0, y: 0, z: 0 }, fasteners, ...extra })
// two sides, a bottom and a top between them, a shelf on dowels
const BOARDS = [
  board('links', 18, 720, 300, [0, 0, 0]), board('rechts', 18, 720, 300, [582, 0, 0]),
  board('boden', 564, 18, 300, [18, 0, 0]), board('deckel', 564, 18, 300, [18, 702, 0]), board('fach', 564, 18, 280, [18, 350, 0])
]
const boardOf = (id) => BOARDS.find((b) => b.id === id)
const SCREW = () => [fastener('wood_screw', 4, 40, 3)]

test('per kind and size: how many, at which joints, and the tag at the joint in the middle of them', () => {
  const joints = [
    joint('boden', 'links', SCREW()), joint('boden', 'rechts', SCREW()), joint('deckel', 'links', SCREW()),
    joint('fach', 'links', [fastener('dowel_pin', 8, 35, 2)]), joint('fach', 'rechts', [fastener('dowel_pin', 8, 35, 2)])
  ]
  const groups = fastenersByKind(joints, boardOf)
  assert.deepEqual(groups.map((g) => [g.key, g.qty, g.jointIds]), [
    ['dowel_pin|8|35|countersunk', 4, ['fach~links', 'fach~rechts']],
    ['wood_screw|4|40|countersunk', 9, ['boden~links', 'boden~rechts', 'deckel~links']]
  ])
  // the counts are the step panel's own lines, joint notes apart
  assert.deepEqual(groups.map((g) => g.qty), fastenerLines(joints, false).filter((l) => l.kind === 'fastener').map((l) => l.qty))
  // each joint's place is the middle of where its two parts touch
  assert.deepEqual(groups[0].places, [[18, 359, 140], [582, 359, 140]])
  // the tag stands at a joint, the one nearest to the middle of the group's joints: for the three screw joints the
  // middle lies towards the left side, low — the bottom's joint on the left
  assert.deepEqual(groups[1].places, [[18, 9, 150], [582, 9, 150], [18, 711, 150]])
  assert.deepEqual(groups[1].at, [18, 9, 150])
  assert.ok(groups.every((g) => g.places.some((p) => p.every((v, i) => v === g.at[i]))), 'a tag stands on one of its joints')
  assert.equal(fastenerKey(joints[0].fasteners[0]), 'wood_screw|4|40|countersunk')
})

test('a head, a diameter or a length of its own is a kind of its own; a note is not', () => {
  const joints = [
    joint('boden', 'links', [fastener('wood_screw', 4, 40, 2)], { note: 'vorgebohrt' }),
    joint('boden', 'rechts', [fastener('wood_screw', 4, 40, 2)]),
    joint('deckel', 'links', [fastener('wood_screw', 4, 40, 2, 'pan')]),
    joint('deckel', 'rechts', [fastener('wood_screw', 4, 50, 2), fastener('wood_screw', 5, 50, 1)])
  ]
  assert.deepEqual(fastenersByKind(joints, boardOf).map((g) => [g.key, g.qty, g.jointIds.length]), [
    ['wood_screw|4|40|countersunk', 4, 2], ['wood_screw|4|40|pan', 2, 1], ['wood_screw|4|50|countersunk', 2, 1], ['wood_screw|5|50|countersunk', 1, 1]
  ])
})

test('what has no fastener has no count: a glued joint, a quantity of none, a joint whose part is not there', () => {
  const glued = { ...joint('boden', 'links', []), type: 'glue' }
  assert.deepEqual(fastenersByKind([glued], boardOf), [])
  assert.deepEqual(fastenersByKind([joint('boden', 'links', [fastener('wood_screw', 4, 40, 0)])], boardOf), [])
  assert.deepEqual(fastenersByKind([], boardOf), [])
  // one of the two joints has a part that is not there: counted as the list counts it, placed by the other joint
  const half = fastenersByKind([joint('boden', 'links', SCREW()), joint('boden', 'fehlt', SCREW())], boardOf)
  assert.deepEqual(half.map((g) => [g.qty, g.jointIds, g.places.length, g.at]), [[6, ['boden~links', 'boden~fehlt'], 1, [18, 9, 150]]])
  // none of its joints has a place: nowhere to stand, no tag
  assert.deepEqual(fastenersByKind([joint('boden', 'fehlt', SCREW())], boardOf), [])
})

test('up to four kinds are tagged; with more the view shows none', () => {
  assert.equal(FASTENER_TAGS_MAX, 4)
  const kinds = (n) => fastenersByKind(Array.from({ length: n }, (_, i) => joint(i % 2 ? 'boden' : 'deckel', i % 3 ? 'links' : 'rechts', [fastener('wood_screw', 4, 30 + 5 * i, 2)], { id: `j${i}` })), boardOf)
  assert.equal(kinds(4).length, 4)
  assert.equal(fastenerTags(kinds(4)).length, 4)
  assert.equal(kinds(5).length, 5)
  assert.deepEqual(fastenerTags(kinds(5)), [], 'five kinds: the step panel lists them, the view shows none')
  assert.deepEqual(fastenerTags([]), [])
})

test('the pointer on a count goes through the UI store, and the view lights whatever group the store names', async () => {
  const read = async (rel) => (await readFile(srcPath(`../../src/renderer/src/${rel}`, import.meta.url), 'utf8')).replace(/\r\n/g, '\n')
  const store = await read('store/useUIStore.ts')
  assert.match(store, /export interface HoveredFasteners \{ key: string; jointIds: string\[\] \}/)
  assert.match(store, /hoveredFasteners: HoveredFasteners \| null/)
  assert.match(store, /hoveredFasteners: null,/)
  const picture = await read('components/views3d/StepPicture3D.tsx')
  // set on entering, taken back on leaving (only its own), and gone with the step
  assert.match(picture, /if \(over\) ui\.setHoveredFasteners\(\{ key: g\.key, jointIds: g\.jointIds \}\)/)
  assert.match(picture, /else if \(ui\.hoveredFasteners\?\.key === g\.key\) ui\.setHoveredFasteners\(null\)/)
  assert.match(picture, /useEffect\(\(\) => \(\) => useUIStore\.getState\(\)\.setHoveredFasteners\(null\), \[index\]\)/)
  // lit from the store, not from the tag: a list that sets the field lights the same joints
  assert.match(picture, /const hovered = useUIStore\(\(s\) => s\.hoveredFasteners\)/)
  assert.match(picture, /const wanted = new Set\(hovered\.jointIds\)/)
  // the numbers switch is the counts' switch too, and the numbers are written through the one formatter
  assert.match(picture, /if \(!numbers \|\| !joints\?\.length\) return \[\]/)
  assert.match(picture, /formatPlain\(v, lang, \{ grouping: false \}\)/)
  assert.doesNotMatch(picture, /toFixed|toLocaleString/)
})
