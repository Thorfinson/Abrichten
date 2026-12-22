// Guards the numbers on the parts of the shown step in the step view (utils/stepCallouts, decision 0350): which parts
// carry a callout and in which order they take their places, the cap, where a callout points and where its leader
// leaves it; and that the layer is the view's alone and writes nothing per frame but the places. Invented parts.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'
import { registerHooks } from 'node:module'
import { srcPath, relative } from './src-paths.mjs'

registerHooks({
  resolve(spec, ctx, next) {
    try { return next(spec, ctx) } catch (e) {
      if (spec.startsWith('.') && !/\.\w+$/.test(spec)) return next(spec + '.ts', ctx)
      throw e
    }
  }
})
const { CALLOUTS_MAX, calloutIds, partMiddle, leaderStart } = await import('../../src/renderer/src/utils/stepCallouts.ts')

const ids = (n) => Array.from({ length: n }, (_, i) => `t${i + 1}`)

test('up to twelve parts all carry their number; the part under the pointer and the selected ones take their places first', () => {
  assert.equal(CALLOUTS_MAX, 12)
  assert.deepEqual(calloutIds([], new Set(), null), [])
  assert.deepEqual(calloutIds(ids(3), new Set(), null), ['t1', 't2', 't3'])
  // every part carries one, whatever is selected: the order is the right of way, not a choice
  assert.deepEqual(calloutIds(ids(4), new Set(['t3']), null), ['t3', 't1', 't2', 't4'])
  assert.deepEqual(calloutIds(ids(4), new Set(['t3', 't4']), 't2'), ['t2', 't3', 't4', 't1'])
  // a part that is both under the pointer and selected is named once
  assert.deepEqual(calloutIds(ids(3), new Set(['t2']), 't2'), ['t2', 't1', 't3'])
  // twelve is still "all"
  assert.equal(calloutIds(ids(12), new Set(), null).length, 12)
  // what is selected or pointed at but is no part of the step carries nothing here
  assert.deepEqual(calloutIds(ids(2), new Set(['other']), 'elsewhere'), ['t1', 't2'])
})

test('a step of more than twelve parts shows a number only where it is asked for, and never more than twelve', () => {
  const many = ids(13)
  assert.deepEqual(calloutIds(many, new Set(), null), [])
  assert.deepEqual(calloutIds(many, new Set(), 't7'), ['t7'])
  assert.deepEqual(calloutIds(many, new Set(['t9', 't2']), 't7'), ['t7', 't2', 't9'])
  // everything selected: the cap holds, and the part under the pointer is among them
  const all = calloutIds(ids(40), new Set(ids(40)), 't33')
  assert.equal(all.length, CALLOUTS_MAX)
  assert.equal(all[0], 't33')
  assert.deepEqual(all.slice(1), ids(11))
})

const board = (size, position, rotation = { x: 0, y: 0, z: 0 }) => ({
  id: 'a', name: 'Musterteil', width: size[0], height: size[1], depth: size[2],
  position: { x: position[0], y: position[1], z: position[2] }, rotation, materialId: 'fichte', color: '#eeddcc'
})

test('a callout points at the middle of its part as the part stands in the room', () => {
  assert.deepEqual(partMiddle(board([600, 18, 300], [100, 720, 50])), [400, 729, 200])
  // turned a quarter about the vertical: its middle stays where it is
  assert.deepEqual(partMiddle(board([600, 18, 300], [100, 720, 50], { x: 0, y: 90, z: 0 })).map((v) => Math.round(v)), [400, 729, 200])
})

test('a leader leaves its label at the point nearest to the part, and a label on its part has none', () => {
  const size = { width: 40, height: 16 }
  // the part lies below left of the label: the leader leaves at the label's bottom left corner
  assert.deepEqual(leaderStart({ x: 100, y: 50 }, size, { x: 60, y: 80 }), { x: 80, y: 58 })
  // straight below: from the bottom edge, above the part
  assert.deepEqual(leaderStart({ x: 100, y: 50 }, size, { x: 95, y: 90 }), { x: 95, y: 58 })
  // to the right, level with the label: from its right edge
  assert.deepEqual(leaderStart({ x: 100, y: 50 }, size, { x: 200, y: 52 }), { x: 120, y: 52 })
  assert.equal(leaderStart({ x: 100, y: 50 }, size, { x: 110, y: 55 }), null)
})

test('the numbers are the step view\'s alone, they are the cutting list\'s labels, and nothing is written per frame but places', async () => {
  const root = srcPath('../../src/renderer/src/', import.meta.url)
  const files = (await readdir(root, { recursive: true })).filter((f) => /\.(ts|tsx)$/.test(f)).map((f) => relative(root, `${root}/${f}`))
  const readers = []
  for (const f of files) {
    const src = await readFile(`${root}/${f}`, 'utf8')
    // who reads the switch or imports the view's files (a comment that names one of them is no reader)
    if (/showStepNumbers|from '[^']*\/(StepPicture3D|StepLabels3D|stepCallouts)'/.test(src)) readers.push(f)
  }
  // no printed or drawn picture, nothing that selects and no camera code reads them
  assert.deepEqual(readers.sort(), [
    'components/UnifiedCanvas.tsx',
    'components/panels/AssemblyWorkspace.tsx',
    'components/views3d/StepLabels3D.tsx',
    'components/views3d/StepPicture3D.tsx',
    'store/useUIStore.ts',
    'utils/stepFasteners.ts',
    'utils/stepMotion.ts',
    'utils/stepWays.ts'
  ])
  const picture = await readFile(`${root}/components/views3d/StepPicture3D.tsx`, 'utf8')
  // the number is the one the cutting list and the print call the part by, with the part's name on hover: taken from
  // the one place a reference to a part takes it from (utils/partRef), so it is the number of the step panel's chip, in
  // the window's language (spec 13)
  assert.match(picture, /const refs = partRefs\(assemblies, tx\)/)
  assert.match(picture, /text: partOnModel\(ref\), hint: ref\.mark \? /)
  assert.doesNotMatch(picture, /\bpartLabel\(|\bpartTitle\(/, 'no label made beside utils/partRef')
  // a click selects, as a click on the part does (with Ctrl it adds to the selection)
  assert.match(picture, /ui\.selectBoard\(ref\.assemblyId, id\)/)
  assert.match(picture, /ui\.toggleBoardSelection\(ref\.assemblyId, id\)/)
  // only the shown step: the parts come from the plan's step, not from every part the view shows
  assert.match(picture, /const parts = useMemo\(\(\) => \(plan\.steps\[index\] \? partsAtStep\(plan\.steps\[index\]\) : \[\]\)/)
  // the part under the pointer keeps its number while the pointer is on the number: the view's labels lie in the box
  // the view's events are connected to (where drei's Html goes), and only leaving that box is leaving the view
  assert.match(picture, /const connected = useThree\(\(s\) => s\.events\.connected\)/)
  assert.match(picture, /const box = connected \?\? el\.parentElement/)
  // the step first, its picture a moment later: mounted in a task of its own, so entering the workspace does not wait
  assert.match(picture, /const id = setTimeout\(\(\) => setMounted\(true\), 0\)/)
  assert.match(picture, /return on && mounted \? <ShownStep index=\{current\} \/> : null/)
  // the canvas mounts it with one line
  const canvas = await readFile(`${root}/components/UnifiedCanvas.tsx`, 'utf8')
  assert.equal((canvas.match(/<StepPicture3D \/>/g) ?? []).length, 1)

  const layer = (await readFile(`${root}/components/views3d/StepLabels3D.tsx`, 'utf8')).replace(/\r\n/g, '\n')
  // the labels give way through the one placement rule, inside what the overlays leave free
  assert.match(layer, /placeLabels\(/)
  assert.match(layer, /fitInsets\(/)
  // per frame: no React state, only the elements' own places — and nothing at all while the view stands still
  const frame = layer.slice(layer.indexOf('useFrame('), layer.indexOf('const keep = '))
  assert.ok(frame.length > 200, 'the frame callback is found')
  assert.doesNotMatch(frame, /(?<![.\w])set[A-Z]\w*\(/, 'no state is set in the frame callback')
  assert.match(frame, /if \(same\) return/)
  // the layer's elements come a moment after the labels are set (the layer has a root of its own): a frame that could
  // not place every label — one is not rendered yet, or does not say its text yet — does not count as done
  assert.match(frame, /const rendered = !!el && el\.textContent === l\.text/)
  assert.match(frame, /if \(box\.width === 0\) waiting = true/)
  assert.match(frame, /if \(waiting\) s\.labels = null/)
  // not to be picked through: a label hands no pointer event to the view underneath
  assert.match(layer, /onPointerDown=\{stop\}/)
})
